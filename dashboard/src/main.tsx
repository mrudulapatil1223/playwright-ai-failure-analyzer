import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { categories } from "../../analyzer/schemas/analysis";
import type { analytics } from "../../storage/analytics";
import type { Filters } from "../../storage/history";
import "./styles.css";

type Data = ReturnType<typeof analytics>;
const defaultFilters: Filters = { demo: "0" };
const percent = (value: number | null) =>
  value === null
    ? "—"
    : new Intl.NumberFormat("en", {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(value);
const duration = (value: number | null) =>
  value === null ? "—" : (value / 1000).toFixed(2) + " s";
function isoDate(date: string, followingDay = false) {
  const value = new Date(date);
  if (followingDay) value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString();
}
function Distribution({
  items,
  empty,
}: {
  items: Data["categories"];
  empty: string;
}) {
  const largest = items[0]?.count ?? 1;
  return items.length ? (
    <ul className="bars">
      {items.map(({ name, count }) => (
        <li key={name}>
          <span>{name}</span>
          <strong>{count}</strong>
          <div className="track" aria-hidden="true">
            <i style={{ width: (count / largest) * 100 + "%" }} />
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <p className="empty">{empty}</p>
  );
}
function App() {
  const [form, setForm] = useState<Filters>(defaultFilters);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value?.trim())
        params.set(
          key,
          key === "from" || key === "to"
            ? isoDate(value, key === "to")
            : value.trim(),
        );
    }
    fetch("/api/analytics?" + params, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Analytics request failed");
        return response.json() as Promise<Data>;
      })
      .then((value) => {
        setData(value);
        setLoading(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(
            "Could not load execution history. Check that the demo app is running and retry.",
          );
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [filters]);
  function apply(value: Filters) {
    setLoading(true);
    setError("");
    setFilters({ ...value });
  }
  function field(
    key: keyof Filters,
    label: string,
    options?: readonly string[],
    type = "text",
  ) {
    const setValue = (value: string) =>
      setForm((current) => ({ ...current, [key]: value }));
    const labelId = "filter-label-" + key;
    return (
      <label>
        <span id={labelId}>{label}</span>
        {options ? (
          <select
            aria-labelledby={labelId}
            value={form[key] ?? ""}
            onChange={(event) => setValue(event.target.value)}
          >
            {key === "demo" ? (
              <>
                <option value="0">Normal suite</option>
                <option value="1">Intentional demos</option>
                <option value="">All executions</option>
              </>
            ) : (
              <>
                <option value="">All</option>
                {options.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </>
            )}
          </select>
        ) : (
          <input
            aria-labelledby={labelId}
            type={type}
            value={form[key] ?? ""}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
      </label>
    );
  }
  return (
    <>
      <header>
        <div className="brand">
          <span aria-hidden="true" className="logo">
            TI
          </span>
          TestInsight <b>AI</b>
        </div>
        <span className="header-note">Playwright execution analytics</span>
      </header>
      <main>
        <h1>Execution analytics</h1>
        <p className="intro">
          Review Playwright outcomes, recurring failures and suggested debugging
          steps.
        </p>
        <form
          className="panel filters"
          onSubmit={(event) => {
            event.preventDefault();
            apply(form);
          }}
        >
          {field("demo", "Suite", [])}
          {field("from", "From (UTC)", undefined, "date")}
          {field("to", "Through (UTC)", undefined, "date")}
          {field("runId", "Run ID")}
          {field("testId", "Test ID")}
          {field("category", "Failure category", categories)}
          {field("status", "Status", [
            "passed",
            "failed",
            "timedOut",
            "skipped",
            "interrupted",
          ])}
          {field("provider", "Analysis provider", [
            "offline",
            "openai",
            "ollama",
          ])}
          <div className="actions">
            <button>Apply filters</button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setForm(defaultFilters);
                apply(defaultFilters);
              }}
            >
              Reset
            </button>
          </div>
        </form>
        {loading && <p role="status">Loading execution history…</p>}
        {error && (
          <p role="alert">
            {error} <button onClick={() => apply(filters)}>Retry</button>
          </p>
        )}
        {data && !error && (
          <>
            <section className="metrics" aria-label="Execution metrics">
              {Object.entries({
                "Total executions": data.summary.total,
                "Pass rate": percent(data.summary.passRate),
                "Failure rate": percent(data.summary.failureRate),
                "Average duration": duration(data.summary.averageDuration),
              }).map(([name, value]) => (
                <article className="panel metric" key={name}>
                  <span>{name}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </section>
            <div className="grid">
              <section className="panel">
                <h2>Failure categories</h2>
                <Distribution
                  items={data.categories}
                  empty="No failed attempts in this selection."
                />
              </section>
              <section className="panel">
                <h2>Historical trends</h2>
                {data.trends.length ? (
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Date (UTC)</th>
                          <th>Tests</th>
                          <th>Pass rate</th>
                          <th>Failure rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.trends.map((day) => (
                          <tr key={day.date}>
                            <td>{day.date}</td>
                            <td>{day.total}</td>
                            <td>{percent(day.passRate)}</td>
                            <td>{percent(day.failureRate)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="empty">
                    Run the Playwright suite to start building history.
                  </p>
                )}
              </section>
              <section className="panel">
                <h2>Frequently failing tests</h2>
                <Distribution
                  items={data.frequent}
                  empty="No failures to rank."
                />
              </section>
              <section className="panel">
                <h2>Potential flaky tests</h2>
                {data.flakes.length ? (
                  <ul className="flakes">
                    {data.flakes.map((e) => (
                      <li key={e.testId}>
                        <strong>{e.testId}</strong>
                        <span>
                          {e.runs} runs · {e.passingRuns} with passes ·{" "}
                          {e.failingRuns} with failures
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty">
                    No tests meet the historical criteria in this selection.
                  </p>
                )}
              </section>
            </div>
            <section className="panel history">
              <h2>Recent execution attempts</h2>
              {data.executions.length ? (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Test</th>
                        <th>Status</th>
                        <th>Duration</th>
                        <th>Run ID</th>
                        <th>Diagnosis</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.executions.map((e) => (
                        <tr key={e.runId + e.testId + e.retry}>
                          <td>
                            <strong>{e.testId}</strong>
                            <div>{e.name.replace(e.testId + " ", "")}</div>
                            <small>
                              {e.demo ? "Intentional demo · " : ""}Attempt{" "}
                              {e.retry + 1}
                            </small>
                          </td>
                          <td>
                            <span className={"status " + e.status}>
                              {e.status}
                            </span>
                          </td>
                          <td>{duration(e.duration)}</td>
                          <td className="run">{e.runId}</td>
                          <td>
                            {e.diagnosis ? (
                              <details>
                                <summary>
                                  {e.category} · {e.diagnosis.provider}
                                </summary>
                                <p>
                                  <strong>Diagnosis category</strong>{" "}
                                  {e.diagnosis.analysis.category}
                                </p>
                                <p>{e.diagnosis.analysis.rootCause}</p>
                                <p>
                                  Estimated confidence{" "}
                                  {percent(e.diagnosis.analysis.confidence)} ·
                                  Seen in {e.recurrence}{" "}
                                  {e.recurrence === 1 ? "run" : "runs"}
                                </p>
                                {e.diagnosis.fallback && (
                                  <p>
                                    Offline fallback · {e.diagnosis.fallback}
                                  </p>
                                )}
                                {e.diagnosis.analysis.supportingEvidence
                                  .length > 0 && (
                                  <>
                                    <strong>Supporting evidence</strong>
                                    <ul>
                                      {e.diagnosis.analysis.supportingEvidence.map(
                                        (line, index) => (
                                          <li key={index}>{line}</li>
                                        ),
                                      )}
                                    </ul>
                                  </>
                                )}
                                <strong>Suggested debugging steps</strong>
                                <ol>
                                  {e.diagnosis.analysis.steps.map(
                                    (step, index) => (
                                      <li key={index}>{step}</li>
                                    ),
                                  )}
                                </ol>
                                {e.diagnosis.analysis.codeChange && (
                                  <p>
                                    <strong>Suggested code change</strong>{" "}
                                    {e.diagnosis.analysis.codeChange}
                                  </p>
                                )}
                                {e.diagnosis.analysis.missingEvidence.length >
                                  0 && (
                                  <p>
                                    <strong>Missing evidence</strong>{" "}
                                    {e.diagnosis.analysis.missingEvidence.join(
                                      " · ",
                                    )}
                                  </p>
                                )}
                                {e.diagnosis.analysis.manualInvestigation && (
                                  <p>Manual investigation required.</p>
                                )}
                              </details>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="empty">No executions match these filters.</p>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
