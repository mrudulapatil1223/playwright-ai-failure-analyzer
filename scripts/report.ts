import { History } from "../storage/history";
import { reports } from "../reporters/reports";
async function main() {
  const history = new History();
  try {
    const run = history.run(process.argv[2]);
    if (!run)
      throw new Error("Run not found. Execute the Playwright suite first.");
    console.log(await reports(run, history.list({ runId: run.id })));
  } finally {
    history.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
