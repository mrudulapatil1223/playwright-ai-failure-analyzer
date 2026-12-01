import { test, expect } from "@playwright/test";
import { offline, fingerprint } from "../../analyzer/classifiers/rules";
import { analysisSchema, type Evidence } from "../../analyzer/schemas/analysis";
import { diagnose } from "../../analyzer/providers/resolve";
import { sanitize, networkTarget } from "../../analyzer/redaction/sanitize";
import { History, type Execution, type Run } from "../../storage/history";
import { analytics } from "../../storage/analytics";

function evidence(error = "", overrides: Partial<Evidence> = {}): Evidence {
  return {
    error,
    stack: "",
    console: [],
    network: [],
    artifacts: [],
    ...overrides,
  };
}
const signatures = [
  ["A01", 'waiting for locator("catalog")', "Locator failure"],
  ["A02", "expect(received).toEqual(expected)", "Assertion failure"],
  ["A03", "page.goto: Timeout 700ms exceeded", "Navigation failure"],
  ["A04", "HTTP 403", "Authentication failure"],
  ["A05", "HTTP 500", "API failure"],
  ["A06", "SQLITE_BUSY", "Database failure"],
  ["A07", "ECONNREFUSED 127.0.0.1", "Environment failure"],
  ["A08", "net::ERR_CONNECTION_RESET", "Network failure"],
  ["A09", "deadline exceeded", "Timeout"],
  ["A10", "Uncaught TypeError", "Possible application defect"],
  ["A11", "unrecognized message", "Unknown failure"],
];
for (const [id, message, category] of signatures) {
  test(id + " classifies " + category, () =>
    expect(offline(evidence(message)).category).toBe(category),
  );
}
test("A12 supports historical flaky indicator with weak evidence", () => {
  expect(offline(evidence("unexpected"), true).category).toBe(
    "Potential flaky test",
  );
});
test("A13 uses captured HTTP status when error is vague", () => {
  expect(
    offline(
      evidence("unexpected", {
        network: [{ method: "GET", target: "http://127.0.0.1", status: 429 }],
      }),
    ).category,
  ).toBe("API failure");
});
test("A14 redacts credentials, headers and sensitive fields", () => {
  const value = sanitize(
    "Authorization: bearer-secret\nCookie: session=cookie-secret; other=second-secret\n" +
      '{"password":"with spaces","api_key":"abc123","refresh_token":"abc456"}\nhttps://example.test/private?email=hidden',
  );
  for (const secret of [
    "bearer-secret",
    "cookie-secret",
    "second-secret",
    "with spaces",
    "abc123",
    "abc456",
    "hidden",
    "private",
  ]) {
    expect(value).not.toContain(secret);
  }
  expect(
    networkTarget("https://abc:pass@example.test/sensitive?token=123"),
  ).toBe("https://example.test");
});
test("A15 validates confidence bounds and excludes execution status", () => {
  const base = offline(evidence("HTTP 500"));
  expect(analysisSchema.safeParse(base).success).toBe(true);
  expect(analysisSchema.safeParse({ ...base, confidence: 2 }).success).toBe(
    false,
  );
  expect(analysisSchema.safeParse({ ...base, status: "passed" }).success).toBe(
    false,
  );
});
test("A16 analyzes entirely offline without transport @smoke", async () => {
  const result = await diagnose(
    evidence("HTTP 500"),
    { provider: "offline" },
    async () => {
      throw new Error("Network called");
    },
  );
  expect(result.provider).toBe("offline");
  expect(result.analysis.category).toBe("API failure");
});
test("A17 falls back for missing API key", async () => {
  const result = await diagnose(
    evidence("HTTP 500"),
    { provider: "openai", openaiModel: "test" },
    async () => {
      throw new Error("Network called");
    },
  );
  expect(result).toMatchObject({
    provider: "offline",
    fallback: "Missing OpenAI API key",
  });
});
test("A18 falls back for malformed AI response", async () => {
  const result = await diagnose(
    evidence("HTTP 500"),
    { provider: "ollama", ollamaModel: "test" },
    async () => Response.json({ message: { content: "malformed" } }),
  );
  expect(result).toMatchObject({
    provider: "offline",
    fallback: "Malformed provider response",
  });
});
test("A19 bounds retries when AI provider is unavailable", async () => {
  let calls = 0;
  const result = await diagnose(
    evidence("HTTP 500"),
    { provider: "ollama", ollamaModel: "test" },
    async () => {
      calls++;
      throw new TypeError("offline");
    },
  );
  expect(calls).toBe(3);
  expect(result).toMatchObject({
    provider: "offline",
    fallback: "Provider unavailable",
  });
});
test("A20 handles AI timeout and falls back", async () => {
  const result = await diagnose(
    evidence("HTTP 500"),
    { provider: "ollama", ollamaModel: "test", timeoutMs: 10 },
    async (_input, options) =>
      new Promise((_resolve, reject) =>
        options?.signal?.addEventListener(
          "abort",
          () => reject(options.signal!.reason),
          { once: true },
        ),
      ),
  );
  expect(result).toMatchObject({
    provider: "offline",
    fallback: "Provider request timed out",
  });
});
test("A21 handles rate limit and accepts a valid mock response", async () => {
  let calls = 0;
  const output = offline(evidence("HTTP 500"));
  const result = await diagnose(
    evidence("HTTP 500"),
    { provider: "openai", openaiModel: "test", apiKey: "dummy" },
    async () => {
      if (++calls === 1)
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": "0" },
        });
      return Response.json({
        choices: [{ message: { content: JSON.stringify(output) } }],
      });
    },
  );
  expect(calls).toBe(2);
  expect(result).toEqual({ provider: "openai", analysis: output });
});
test("A22 AI payload excludes artifacts and redacts untrusted evidence", async () => {
  const input = evidence("password=secret-password", {
    artifacts: [{ name: "trace", path: "private.zip" }],
    console: ["apiKey=private-key"],
  });
  let body = "";
  const result = await diagnose(
    input,
    { provider: "ollama", ollamaModel: "test" },
    async (_url, options) => {
      body = String(options?.body);
      return Response.json({
        message: { content: JSON.stringify(offline(evidence("HTTP 500"))) },
      });
    },
  );
  expect(result.provider).toBe("ollama");
  expect(body).toContain("untrusted data");
  for (const secret of ["secret-password", "private-key", "private.zip"])
    expect(body).not.toContain(secret);
});
test("A23 compares normalized fingerprints across executions", () => {
  const stack = "at tests/example.spec.ts:10:27";
  expect(fingerprint("A", evidence("Timeout 300ms", { stack }))).toBe(
    fingerprint("A", evidence("Timeout 900ms", { stack })),
  );
  expect(fingerprint("A", evidence("HTTP 500"))).not.toBe(
    fingerprint("A", evidence("HTTP 404")),
  );
});
function write(
  history: History,
  id: string,
  status: Execution["status"],
  retry = 0,
) {
  const timestamp = "2026-01-01T00:00:00.000Z";
  const run: Run = { id, status, timestamp, duration: 20, demo: false };
  const input = evidence("HTTP 500");
  const entry: Execution = {
    runId: id,
    testId: "sample",
    name: "Sample test",
    timestamp,
    status,
    duration: 20,
    retry,
    demo: false,
    evidence: input,
    fingerprint: status === "failed" ? fingerprint("sample", input) : undefined,
    category: status === "failed" ? "API failure" : undefined,
  };
  history.save(run, [entry]);
  return entry;
}
test("A24 deduplicates diagnoses and preserves the failed status", () => {
  const history = new History(":memory:");
  try {
    const entry = write(history, "run", "failed");
    const analysis = offline(entry.evidence);
    history.saveDiagnosis(entry, "mock-provider", {
      provider: "openai",
      analysis,
    });
    history.saveDiagnosis(entry, "mock-provider", {
      provider: "ollama",
      analysis,
    });
    const rows = history.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: "failed",
      diagnosis: { provider: "openai" },
    });
    expect(history.diagnosis(entry, "mock-provider")?.provider).toBe("openai");
  } finally {
    history.close();
  }
});
test("A25 compares recurring failure history and requires three distinct runs for flakes", () => {
  const history = new History(":memory:");
  try {
    const entry = write(history, "first", "failed");
    write(history, "first", "passed", 1);
    write(history, "second", "failed");
    expect(history.flakes()).toEqual([]);
    write(history, "third", "passed");
    expect(history.recurrences(entry.fingerprint!)).toBe(2);
    expect(history.flakes()).toEqual([
      { testId: "sample", runs: 3, passingRuns: 2, failingRuns: 2 },
    ]);
    expect(analytics(history, {}).summary).toMatchObject({
      total: 3,
      passes: 2,
      failures: 1,
    });
    expect(analytics(history, { status: "failed" }).summary).toMatchObject({
      total: 1,
      failures: 1,
    });
  } finally {
    history.close();
  }
});
