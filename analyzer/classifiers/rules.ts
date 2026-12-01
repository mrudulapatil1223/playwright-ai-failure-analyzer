import { createHash } from "node:crypto";
import type { Analysis, Category, Evidence } from "../schemas/analysis";

const rules: [Category, RegExp, string][] = [
  [
    "Locator failure",
    /locator.*(?:timeout|waiting)|waiting for (?:locator|getby)|element\(s\) not found|strict mode violation/is,
    "Inspect the DOM and verify the locator and element readiness.",
  ],
  [
    "Database failure",
    /SQLITE_|database (?:connection|locked|error)|relation .* does not exist/i,
    "Inspect database availability, migrations and connection logs.",
  ],
  [
    "Environment failure",
    /ECONNREFUSED|ENOENT|executable doesn't exist|missing environment variable/i,
    "Check service health, environment configuration and browser installation.",
  ],
  [
    "Navigation failure",
    /page\.goto|navigation.*timeout|ERR_TOO_MANY_REDIRECTS/i,
    "Inspect the navigation target and redirect or load timing.",
  ],
  [
    "Network failure",
    /ERR_(?:FAILED|ABORTED|CONNECTION_RESET|INTERNET_DISCONNECTED)|network interruption|ECONNRESET/i,
    "Check request failures, proxy connectivity and service health.",
  ],
  [
    "API failure",
    /HTTP [45]\d\d|invalid API response schema/i,
    "Compare the endpoint response and schema with its contract.",
  ],
  [
    "Timeout",
    /timed?\s*out|timeout|deadline/i,
    "Measure the slow operation and check its timing budget.",
  ],
  [
    "Assertion failure",
    /expect\(|assertion|expected.*received/is,
    "Compare the assertion with the observed application state.",
  ],
  [
    "Possible application defect",
    /uncaught|unhandled|TypeError|ReferenceError/i,
    "Reproduce the exception and inspect the relevant application code.",
  ],
];
export function offline(evidence: Evidence, potentialFlake = false): Analysis {
  const signal = evidence.error;
  const statuses = evidence.network.flatMap(({ status }) =>
    status ? [status] : [],
  );
  const matched = rules.find(([, signature]) => signature.test(signal));
  let category: Category = matched?.[0] ?? "Unknown failure";
  let step =
    matched?.[2] ??
    "Reproduce the failed test and collect the first relevant error.";
  if (
    /HTTP (401|403)|unauthorized|authentication failed/i.test(signal) ||
    statuses.some((s) => s === 401 || s === 403)
  ) {
    category = "Authentication failure";
    step = "Verify the session, identity and endpoint permissions.";
  } else if (!matched && statuses.some((s) => s >= 400)) {
    category = "API failure";
    step = "Check the HTTP response and correlate it with service logs.";
  } else if (!matched && evidence.network.some((event) => event.failed)) {
    category = "Network failure";
    step = "Inspect connection failures for the affected service.";
  } else if (!matched && potentialFlake) {
    category = "Potential flaky test";
    step = "Compare passing and failing runs under the same configuration.";
  }
  const supportingEvidence = [
    signal.split("\n").find(Boolean)?.slice(0, 500),
    ...statuses.map((status) => "Observed HTTP " + status),
  ]
    .filter((entry): entry is string => Boolean(entry))
    .slice(0, 8);
  return {
    category,
    rootCause:
      category === "Unknown failure"
        ? "The collected evidence does not identify a specific cause."
        : "The evidence matches the " + category.toLowerCase() + " signature.",
    supportingEvidence,
    steps: [step],
    confidence: category === "Unknown failure" ? 0.25 : 0.75,
    codeChange: null,
    missingEvidence: [
      "Application-side logs correlated with the failing action",
    ],
    manualInvestigation: true,
  };
}
export function fingerprint(testId: string, evidence: Evidence): string {
  const normalized = [
    evidence.error.split("\n").filter(Boolean).slice(0, 4).join("\n"),
    evidence.stack
      .split("\n")
      .find((line) => line.includes("tests/") || line.includes("tests\\")) ??
      "",
  ]
    .join("\n")
    .toLowerCase()
    .replace(/\b(?:http )?(401|403|404|429|500)\b/g, " status-$1 ")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, "#")
    .replace(/:\d+:\d+|\b\d+(?:\.\d+)?\s*ms\b|\b\d{5,}\b/g, "#")
    .replace(/\s+/g, " ");
  return createHash("sha256")
    .update(
      JSON.stringify([
        testId,
        normalized,
        evidence.network
          .map((n) => n.status ?? (n.failed ? "failed" : ""))
          .filter(Boolean)
          .sort(),
      ]),
    )
    .digest("hex");
}
