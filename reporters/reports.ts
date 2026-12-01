import ExcelJS from "exceljs";
import { mkdir, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { failed, type Execution, type Run } from "../storage/history";
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const table = (headers: string[], rows: unknown[][]) =>
  '<div class="scroll"><table><thead><tr>' +
  headers.map((h) => '<th scope="col">' + escape(h) + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (row) =>
        "<tr>" +
        row.map((value) => "<td>" + escape(value) + "</td>").join("") +
        "</tr>",
    )
    .join("") +
  "</tbody></table></div>";
const note =
  "AI-generated diagnoses and confidence estimates require engineering verification. Confidence is an estimate.";
function document(title: string, run: Run, body: string) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escape(title)}</title><style>body{font:16px system-ui;background:#f3f6fc;color:#12213c;margin:0}main{max-width:1100px;margin:auto;padding:2rem}
  h1{letter-spacing:-.04em}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:1rem}
  article,table,details{background:white;border:1px solid #d7e0ee;border-radius:.6rem;padding:1rem}article strong{display:block;margin-top:.5rem}
  .scroll{overflow:auto}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:.8rem;border-bottom:1px solid #d7e0ee;white-space:pre-wrap}
  pre{white-space:pre-wrap;overflow-wrap:anywhere}details{margin:.6rem 0}a{color:#1846a6}</style><main>
  <h1>${escape(title)}</h1><p>Run ${escape(run.id)} · ${run.demo ? "Intentional failure demonstration" : "Normal suite"}</p>${body}</main></html>`;
}
function addSheet(
  book: ExcelJS.Workbook,
  title: string,
  headers: string[],
  rows: unknown[][],
) {
  const sheet = book.addWorksheet(title);
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF18376B" },
  };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.columns.forEach((column) => {
    column.width = 26;
    column.alignment = { vertical: "top", wrapText: true };
  });
  rows.forEach((row) => sheet.addRow(row));
}
export async function reports(
  run: Run,
  executions: Execution[],
  dir = resolve("artifacts/reports", run.id),
) {
  await mkdir(dir, { recursive: true });
  const time = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date(run.timestamp));
  const cards = [
    ["Execution Result", run.status],
    ["Duration", (run.duration / 1000).toFixed(2) + " s"],
    ["Execution Time in IST", time],
  ];
  const testHeaders = [
    "Test ID",
    "Test name",
    "Status",
    "Duration (ms)",
    "Retry",
    "Intentional demo",
  ];
  const rows = executions.map((e) => [
    e.testId,
    e.name,
    e.status,
    e.duration,
    e.retry,
    e.demo ? "Yes" : "No",
  ]);
  const failures = executions.filter((e) => failed(e.status));
  const localEvidence = failures
    .map((e) => {
      const artifacts = e.evidence.artifacts
        .map((artifact) => {
          const link = relative(dir, resolve(artifact.path))
            .split(/[\\/]/)
            .map(encodeURIComponent)
            .join("/");
          return (
            '<li><a href="' +
            escape(link) +
            '">' +
            escape(artifact.name) +
            "</a></li>"
          );
        })
        .join("");
      return (
        "<details><summary>" +
        escape(e.testId + " · " + e.name + " · attempt " + (e.retry + 1)) +
        "</summary><pre>" +
        escape(
          [
            e.evidence.error,
            e.evidence.stack,
            ...e.evidence.console,
            JSON.stringify(e.evidence.network, null, 2),
          ].join("\n"),
        ) +
        "</pre><ul>" +
        artifacts +
        "</ul></details>"
      );
    })
    .join("");
  const evidenceRows = failures.map((e) => [
    e.testId,
    e.retry,
    e.evidence.error,
    e.evidence.stack,
    e.evidence.console.join("\n"),
    JSON.stringify(e.evidence.network),
    e.evidence.artifacts.map((a) => relative(dir, resolve(a.path))).join("\n"),
  ]);
  const analysisHeaders = [
    "Test ID",
    "Test name",
    "Original execution status",
    "Rule-based category",
    "Diagnosis category",
    "Probable root cause",
    "Supporting evidence",
    "Suggested resolution",
    "Suggested code change",
    "Estimated confidence",
    "Missing evidence",
    "Manual investigation",
    "Analysis provider",
    "Fallback",
  ];
  const analysisRows = failures.map((e) => {
    const diagnosis = e.diagnosis;
    const a = diagnosis?.analysis;
    return [
      e.testId,
      e.name,
      e.status,
      e.category,
      a?.category,
      a?.rootCause,
      a?.supportingEvidence.join("\n"),
      a?.steps.join("\n"),
      a?.codeChange,
      a ? Math.round(a.confidence * 100) + "%" : "",
      a?.missingEvidence.join("\n"),
      a ? (a.manualInvestigation ? "Yes" : "No") : "",
      diagnosis?.provider,
      diagnosis?.fallback,
    ];
  });
  const standard = new ExcelJS.Workbook();
  addSheet(
    standard,
    "Summary",
    ["Metric", "Value"],
    [
      ...cards,
      ["Run ID", run.id],
      ["Intentional demo", run.demo ? "Yes" : "No"],
    ],
  );
  addSheet(standard, "Test Results", testHeaders, rows);
  addSheet(
    standard,
    "Failed Test Evidence",
    [
      "Test ID",
      "Retry",
      "Error",
      "Stack",
      "Console",
      "Network",
      "Local artifacts",
    ],
    evidenceRows,
  );
  const intelligent = new ExcelJS.Workbook();
  addSheet(
    intelligent,
    "Run information",
    ["Metric", "Value"],
    [
      ["Run ID", run.id],
      ["Intentional demo", run.demo ? "Yes" : "No"],
      ["Verification", note],
    ],
  );
  intelligent.getWorksheet("Run information")!.getColumn(2).width = 64;
  intelligent.getWorksheet("Run information")!.getRow(4).height = 45;
  addSheet(intelligent, "Failure Analysis", analysisHeaders, analysisRows);
  await Promise.all([
    writeFile(
      resolve(dir, "execution.html"),
      document(
        "Standard Automation Execution Report",
        run,
        '<section class="cards">' +
          cards
            .map(
              ([label, value]) =>
                "<article>" +
                escape(label) +
                "<strong>" +
                escape(value) +
                "</strong></article>",
            )
            .join("") +
          "</section><h2>Test Results</h2>" +
          table(testHeaders, rows) +
          "<h2>Failed Test Evidence</h2>" +
          (localEvidence || "<p>No failed attempts.</p>"),
      ),
    ),
    writeFile(
      resolve(dir, "analysis.html"),
      document(
        "Intelligent Failure Analysis Report",
        run,
        "<p>" +
          escape(note) +
          "</p>" +
          (analysisRows.length
            ? table(analysisHeaders, analysisRows)
            : "<p>No failed attempts to analyze.</p>"),
      ),
    ),
    standard.xlsx.writeFile(resolve(dir, "execution.xlsx")),
    intelligent.xlsx.writeFile(resolve(dir, "analysis.xlsx")),
  ]);
  return dir;
}
