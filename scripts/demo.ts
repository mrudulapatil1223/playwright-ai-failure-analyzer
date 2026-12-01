import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { faultCases } from "../services/demo-cases";
import { History } from "../storage/history";
const requireModule = createRequire(resolve("package.json"));
const id = randomUUID();
const run = spawnSync(
  process.execPath,
  [requireModule.resolve("@playwright/test/cli"), "test"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      AI_PROVIDER: "offline",
      INSIGHT_DEMO_RUN: "1",
      INSIGHT_RUN_ID: id,
      INSIGHT_OUTPUT_DIR: "artifacts/evidence/" + id,
    },
  },
);
if (run.error) throw run.error;
const history = new History();
try {
  const rows = history.list({ runId: id });
  const mismatches = faultCases.filter(
    ([testId, , category]) =>
      !rows.some(
        (e) =>
          e.testId === testId &&
          e.status === "failed" &&
          e.category === category &&
          e.demo,
      ),
  );
  const missingReports = [
    "execution.html",
    "execution.xlsx",
    "analysis.html",
    "analysis.xlsx",
  ].filter((name) => !existsSync(resolve("artifacts/reports", id, name)));
  if (
    run.status !== 1 ||
    history.run(id)?.status !== "failed" ||
    rows.length !== faultCases.length ||
    mismatches.length ||
    missingReports.length
  ) {
    console.error("Unexpected demonstration outcomes", {
      exit: run.status,
      rows: rows.map((e) => [e.testId, e.status, e.category]),
      mismatches,
      missingReports,
    });
    process.exitCode = 1;
  } else
    console.log(
      "Verified all " +
        faultCases.length +
        " intentional failures for run " +
        id,
    );
} finally {
  history.close();
}
