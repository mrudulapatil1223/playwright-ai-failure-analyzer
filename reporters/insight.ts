import { randomUUID } from "node:crypto";
import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";
import { z } from "zod";
import { resolve, relative, basename } from "node:path";
import { fingerprint, offline } from "../analyzer/classifiers/rules";
import { sanitize } from "../analyzer/redaction/sanitize";
import { diagnose, settings } from "../analyzer/providers/resolve";
import { failed, History, type Execution } from "../storage/history";
import { reports } from "./reports";

const browserEvidence = z.object({
  console: z.array(z.string()),
  network: z.array(
    z.object({
      method: z.string(),
      target: z.string(),
      status: z.number().optional(),
      failed: z.boolean().optional(),
    }),
  ),
});
export default class InsightReporter implements Reporter {
  private id = process.env.INSIGHT_RUN_ID || randomUUID();
  private demo = process.env.INSIGHT_DEMO_RUN === "1";
  private executions: Execution[] = [];
  onTestEnd(test: TestCase, result: TestResult) {
    const error = sanitize(
      result.errors.map((e) => e.message ?? e.value ?? "").join("\n"),
    );
    const stack = sanitize(result.errors.map((e) => e.stack ?? "").join("\n"));
    const testId = /^([A-Z]+\d+)\b/.exec(test.title)?.[1] ?? test.id;
    const artifacts: Execution["evidence"]["artifacts"] = [];
    let captured: Pick<Execution["evidence"], "console" | "network"> = {
      console: [],
      network: [],
    };
    for (const attachment of result.attachments) {
      if (attachment.name === "sanitized-browser-evidence" && attachment.body) {
        try {
          const parsed = browserEvidence.safeParse(
            JSON.parse(attachment.body.toString("utf8")),
          );
          if (parsed.success) captured = parsed.data;
        } catch {
          console.warn("TestInsight could not read browser evidence.");
        }
      }
      if (
        attachment.path &&
        ["screenshot", "trace"].includes(attachment.name)
      ) {
        const path = relative(process.cwd(), resolve(attachment.path));
        if (
          !path.startsWith("..") &&
          [".zip", ".png"].some((extension) =>
            basename(path).endsWith(extension),
          )
        ) {
          artifacts.push({
            name: attachment.name as "screenshot" | "trace",
            path,
          });
        }
      }
    }
    const evidence = { error, stack, ...captured, artifacts };
    const entry: Execution = {
      runId: this.id,
      testId,
      name: sanitize(test.title, 300),
      timestamp: result.startTime.toISOString(),
      status: result.status,
      duration: result.duration,
      retry: result.retry,
      demo: this.demo,
      evidence,
    };
    if (failed(result.status)) {
      entry.fingerprint = fingerprint(testId, evidence);
      entry.category = offline(evidence).category;
      entry.diagnosis = { provider: "offline", analysis: offline(evidence) };
    }
    this.executions.push(entry);
  }
  async onEnd(result: FullResult) {
    let history: History | undefined;
    try {
      history = new History();
      const run = {
        id: this.id,
        timestamp: result.startTime.toISOString(),
        duration: result.duration,
        status: result.status,
        demo: this.demo,
      };
      history.save(run, this.executions);
      const config = settings();
      const flakes = new Set(history.flakes().map((row) => row.testId));
      for (const execution of this.executions.filter((e) => failed(e.status))) {
        const profile = JSON.stringify([
          config.provider,
          config.openaiModel,
          config.ollamaModel,
        ]);
        const cached = history.diagnosis(execution, profile);
        const diagnosis =
          cached ??
          (await diagnose(
            execution.evidence,
            config,
            fetch,
            flakes.has(execution.testId),
          ));
        history.saveDiagnosis(execution, profile, diagnosis);
      }
      const dir = await reports(run, history.list({ runId: this.id }));
      console.log("TestInsight reports in " + dir);
    } catch (error) {
      console.error("TestInsight could not finish recording this run:", error);
      if (result.status === "passed") return { status: "failed" as const };
    } finally {
      history?.close();
    }
  }
}
