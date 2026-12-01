import { test, expect } from "@playwright/test";
test("DB01 renders analytics home @smoke", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Execution analytics" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Execution metrics" }),
  ).toBeVisible();
});
test("DB02 filters by run ID and renders an empty state", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Run ID").fill("missing-run");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByText("No executions match these filters."),
  ).toBeVisible();
});
test("DB03 displays counts backed by the SQLite API", async ({
  page,
  request,
}) => {
  const expected = await (await request.get("/api/analytics?demo=0")).json();
  await page.goto("/");
  const metric = page
    .getByRole("article")
    .filter({ hasText: "Total executions" });
  await expect(metric.locator("strong")).toHaveText(
    String(expected.summary.total),
  );
});
test("DB04 scopes provider, status, and intentional demo filters", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Suite").selectOption("1");
  await page.getByLabel("Status", { exact: true }).selectOption("failed");
  await page.getByLabel("Analysis provider").selectOption("offline");
  const pending = page.waitForResponse((response) =>
    response.url().includes("provider=offline"),
  );
  await page.getByRole("button", { name: "Apply filters" }).click();
  const response = await pending;
  expect(new URL(response.url()).searchParams.get("demo")).toBe("1");
  expect(new URL(response.url()).searchParams.get("status")).toBe("failed");
  expect(response.ok()).toBe(true);
});
test("DB05 resets filters", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Test ID").fill("missing-test");
  await page.getByLabel("Failure category").selectOption("API failure");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByLabel("Test ID")).toHaveValue("");
  await expect(page.getByLabel("Failure category")).toHaveValue("");
});
test("DB06 remains responsive on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Apply filters" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
