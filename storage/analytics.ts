import { failed, type Execution, type Filters, type History } from "./history";
function counts(values: string[]) {
  const map = new Map<string, number>();
  for (const name of values) map.set(name, (map.get(name) ?? 0) + 1);
  return Array.from(map, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}
function summarize(rows: Execution[]) {
  const total = rows.length;
  const passes = rows.filter((e) => e.status === "passed").length;
  const failures = rows.filter((e) => failed(e.status)).length;
  const completed = passes + failures;
  return {
    total,
    passes,
    failures,
    passRate: completed ? passes / completed : null,
    failureRate: completed ? failures / completed : null,
    averageDuration: total
      ? rows.reduce((sum, e) => sum + e.duration, 0) / total
      : null,
  };
}
export function analytics(history: History, filters: Filters) {
  const rows = history.list(filters, true);
  const attempts = history.list(filters);
  const evidenceRows = attempts.filter((e) => failed(e.status));
  const days = [...new Set(rows.map((e) => e.timestamp.slice(0, 10)))].sort();
  const scoped = new Set(attempts.map((e) => e.testId));
  return {
    summary: summarize(rows),
    categories: counts(
      evidenceRows.map((e) => e.category ?? "Unknown failure"),
    ),
    trends: days.map((date) => ({
      date,
      ...summarize(rows.filter((e) => e.timestamp.startsWith(date))),
    })),
    frequent: counts(evidenceRows.map((e) => e.testId)).slice(0, 10),
    flakes: history.flakes().filter((e) => scoped.has(e.testId)),
    executions: attempts.slice(0, 100).map((e) => ({
      ...e,
      recurrence: e.fingerprint ? history.recurrences(e.fingerprint) : 0,
    })),
  };
}
