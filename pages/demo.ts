import type { Page } from "@playwright/test";
export class DemoPage {
  constructor(readonly page: Page) {}
  async signIn(email = "demo@example.test", password = "playwright-demo") {
    await this.page.goto("/");
    await this.page.getByLabel("Email").fill(email);
    await this.page.getByLabel("Password").fill(password);
    await this.page.getByTestId("sign-in").click();
  }
  async addUser(user: { name: string; email: string }) {
    const form = this.page.getByTestId("user-form");
    await form.getByLabel("Name").fill(user.name);
    await form.getByLabel("Email").fill(user.email);
    await form.getByRole("button", { name: "Add user" }).click();
  }
}
