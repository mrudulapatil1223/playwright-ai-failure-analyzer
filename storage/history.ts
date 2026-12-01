import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { dbPath } from "../utils/config";
import type { Evidence, Category } from "../analyzer/schemas/analysis";
import type { Diagnosis } from "../analyzer/providers/resolve";

export type Status =
  "passed" | "failed" | "timedOut" | "skipped" | "interrupted";
export type Run = {
  id: string;
  timestamp: string;
  duration: number;
  status: string;
  demo: boolean;
};
export type Execution = {
  runId: string;
  testId: string;
  name: string;
  timestamp: string;
  status: Status;
  duration: number;
  retry: number;
  demo: boolean;
  evidence: Evidence;
  fingerprint?: string;
  category?: Category;
  diagnosis?: Diagnosis;
};
export type Filters = Partial<
  Record<
    | "from"
    | "to"
    | "runId"
    | "testId"
    | "category"
    | "status"
    | "provider"
    | "demo",
    string
  >
>;
export const failed = (status: Status) =>
  status === "failed" || status === "timedOut";
export class History {
  private db: DatabaseSync;
  constructor(path = dbPath) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, timestamp TEXT, payload TEXT);
      CREATE TABLE IF NOT EXISTS executions (
        run_id TEXT REFERENCES runs(id), test_id TEXT, retry INTEGER, timestamp TEXT, status TEXT,
        demo INTEGER, category TEXT, provider TEXT, fingerprint TEXT, payload TEXT,
        PRIMARY KEY(run_id,test_id,retry));
      CREATE INDEX IF NOT EXISTS executions_fingerprint ON executions(fingerprint);
      CREATE INDEX IF NOT EXISTS executions_tests ON executions(test_id,demo,status);
      CREATE TABLE IF NOT EXISTS diagnoses (
        run_id TEXT, test_id TEXT, retry INTEGER, profile TEXT, payload TEXT,
        PRIMARY KEY(run_id,test_id,retry,profile),
        FOREIGN KEY(run_id,test_id,retry) REFERENCES executions(run_id,test_id,retry));`);
  }
  close() {
    this.db.close();
  }
  save(run: Run, executions: Execution[]) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare("INSERT OR IGNORE INTO runs VALUES(?,?,?)")
        .run(run.id, run.timestamp, JSON.stringify(run));
      const insert = this.db.prepare(
        "INSERT OR IGNORE INTO executions VALUES(?,?,?,?,?,?,?,?,?,?)",
      );
      for (const e of executions)
        insert.run(
          e.runId,
          e.testId,
          e.retry,
          e.timestamp,
          e.status,
          Number(e.demo),
          e.category ?? null,
          e.diagnosis?.provider ?? null,
          e.fingerprint ?? null,
          JSON.stringify(e),
        );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  run(id?: string): Run | undefined {
    const result = id
      ? this.db.prepare("SELECT payload FROM runs WHERE id=?").get(id)
      : this.db
          .prepare("SELECT payload FROM runs ORDER BY timestamp DESC LIMIT 1")
          .get();
    return result ? JSON.parse(String(result.payload)) : undefined;
  }
  diagnosis(e: Execution, profile: string): Diagnosis | undefined {
    const row = this.db
      .prepare(
        "SELECT payload FROM diagnoses WHERE run_id=? AND test_id=? AND retry=? AND profile=?",
      )
      .get(e.runId, e.testId, e.retry, profile);
    return row ? JSON.parse(String(row.payload)) : undefined;
  }
  saveDiagnosis(e: Execution, profile: string, diagnosis: Diagnosis) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `INSERT INTO diagnoses VALUES(?,?,?,?,?)
        ON CONFLICT(run_id,test_id,retry,profile) DO UPDATE SET payload=excluded.payload
        WHERE json_extract(diagnoses.payload,'$.fallback') IS NOT NULL
        AND json_extract(excluded.payload,'$.fallback') IS NULL`,
        )
        .run(e.runId, e.testId, e.retry, profile, JSON.stringify(diagnosis));
      const saved = this.diagnosis(e, profile)!;
      this.db
        .prepare(
          "UPDATE executions SET provider=?, payload=? WHERE run_id=? AND test_id=? AND retry=?",
        )
        .run(
          saved.provider,
          JSON.stringify({ ...e, diagnosis: saved }),
          e.runId,
          e.testId,
          e.retry,
        );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  list(filters: Filters = {}, final = false): Execution[] {
    const where: string[] = [];
    const values: string[] = [];
    const columns = {
      from: "e.timestamp >=",
      to: "e.timestamp <",
      runId: "e.run_id =",
      testId: "e.test_id =",
      category: "e.category =",
      status: "e.status =",
      provider: "e.provider =",
      demo: "e.demo =",
    };
    for (const key of Object.keys(columns) as (keyof Filters)[]) {
      if (filters[key]) {
        where.push(columns[key] + " ?");
        values.push(filters[key]);
      }
    }
    if (final)
      where.push(
        "e.retry = (SELECT MAX(r.retry) FROM executions r WHERE e.run_id=r.run_id AND e.test_id=r.test_id)",
      );
    return this.db
      .prepare(
        "SELECT payload FROM executions e " +
          (where.length ? "WHERE " + where.join(" AND ") : "") +
          " ORDER BY e.timestamp DESC,e.test_id,e.retry DESC",
      )
      .all(...values)
      .map((row) => JSON.parse(String(row.payload)));
  }
  recurrences(signature: string) {
    return Number(
      this.db
        .prepare(
          "SELECT COUNT(DISTINCT run_id) AS count FROM executions WHERE fingerprint=?",
        )
        .get(signature)?.count,
    );
  }
  flakes() {
    return this.db
      .prepare(
        `SELECT test_id AS testId, COUNT(DISTINCT run_id) AS runs,
      COUNT(DISTINCT CASE WHEN status='passed' THEN run_id END) AS passingRuns,
      COUNT(DISTINCT CASE WHEN status IN ('failed','timedOut') THEN run_id END) AS failingRuns
      FROM executions WHERE demo=0 AND status IN ('passed','failed','timedOut') GROUP BY test_id
      HAVING runs>=3 AND passingRuns>=1 AND failingRuns>=2 ORDER BY failingRuns DESC,test_id`,
      )
      .all()
      .map((row) => ({
        testId: String(row.testId),
        runs: Number(row.runs),
        passingRuns: Number(row.passingRuns),
        failingRuns: Number(row.failingRuns),
      }));
  }
}
