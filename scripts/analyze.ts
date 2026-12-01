import { History, failed } from "../storage/history";
import { diagnose, settings } from "../analyzer/providers/resolve";
import { reports } from "../reporters/reports";
async function main() {
  const config = settings();
  if (process.argv[2] === "offline") config.provider = "offline";
  else if (config.provider !== "openai" && config.provider !== "ollama")
    throw new Error("Set AI_PROVIDER to openai or ollama for this command.");
  const history = new History();
  try {
    const run = history.run(process.argv[3]);
    if (!run)
      throw new Error("Run not found. Execute the Playwright suite first.");
    const flakes = new Set(history.flakes().map((row) => row.testId));
    const profile = JSON.stringify([
      config.provider,
      config.openaiModel,
      config.ollamaModel,
    ]);
    for (const entry of history
      .list({ runId: run.id })
      .filter((e) => failed(e.status))) {
      const cached = history.diagnosis(entry, profile);
      const result =
        cached && !cached.fallback
          ? cached
          : await diagnose(
              entry.evidence,
              config,
              fetch,
              flakes.has(entry.testId),
            );
      history.saveDiagnosis(entry, profile, result);
      console.log(
        entry.testId +
          " · " +
          result.provider +
          (result.fallback ? " · " + result.fallback : ""),
      );
    }
    console.log(await reports(run, history.list({ runId: run.id })));
  } finally {
    history.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
