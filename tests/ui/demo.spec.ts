import { test, expect } from "../../fixtures/test";
test("UI01 shows login form @smoke", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("login-form")).toBeVisible();
});
test("UI02 signs in with demo credentials @smoke", async ({
  demoPage,
  page,
}) => {
  await demoPage.signIn();
  await expect(page.getByTestId("welcome")).toBeVisible();
});
test("UI03 rejects invalid credentials", async ({ demoPage, page }) => {
  await demoPage.signIn("invalid@example.test", "invalid");
  await expect(page.getByRole("alert")).toHaveText("Invalid email or password");
});
test("UI04 lists all three products", async ({ demoPage, page }) => {
  await demoPage.signIn();
  await page.getByRole("link", { name: "Products" }).click();
  await expect(page.getByTestId("catalog").getByRole("listitem")).toHaveCount(
    3,
  );
});
test("UI05 shows product prices", async ({ demoPage, page }) => {
  await demoPage.signIn();
  await page.getByRole("link", { name: "Products" }).click();
  await expect(page.getByText("Desk Lamp — $48")).toBeVisible();
});
test("UI06 adds a user", async ({ demoPage, page, user }) => {
  await demoPage.signIn();
  await page.getByRole("link", { name: "Users" }).click();
  await demoPage.addUser(user);
  await expect(page.getByRole("status")).toHaveText("User added");
  await expect(
    page.getByTestId("users-list").getByText(user.email, { exact: false }),
  ).toBeVisible();
});
test("UI07 removes the selected user", async ({ demoPage, page, user }) => {
  await demoPage.signIn();
  await page.getByRole("link", { name: "Users" }).click();
  await demoPage.addUser(user);
  const row = page
    .getByTestId("users-list")
    .getByRole("listitem")
    .filter({ hasText: user.email });
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(row).toHaveCount(0);
});
test("UI08 signs out and protects the dashboard", async ({
  demoPage,
  page,
}) => {
  await demoPage.signIn();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByTestId("login-form")).toBeVisible();
  await page.goto("/home");
  await expect(page.getByTestId("login-form")).toBeVisible();
});
