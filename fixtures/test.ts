import { test as base, expect } from "@playwright/test";
import { DemoPage } from "../pages/demo";
import { DemoApi, demoUser } from "../services/api";
import { collect } from "../collectors/browser";

export const apiTest = base.extend<{
  demoPage: DemoPage;
  api: DemoApi;
  user: { email: string; name: string };
}>({
  demoPage: async ({ page }, use) => {
    const demo = new DemoPage(page);
    await use(demo);
    await page.request.post("/logout");
  },
  api: async ({ request }, use) => {
    await use(new DemoApi(request));
    await request.post("/logout");
  },
  user: async ({ api }, use) => {
    const user = demoUser();
    await use(user);
    await api.login();
    const response = await api.request.get("/api/users");
    if (response.ok()) {
      const users: { id: string; email: string }[] = await response.json();
      const item = users.find((item) => item.email === user.email);
      if (item) await api.removeUser(item.id);
    }
  },
});
export const test = apiTest.extend<{ browserEvidence: void }>({
  browserEvidence: [
    async ({ page }, use, info) => {
      const evidence = collect(page);
      await use();
      if (info.status !== "passed" && info.status !== "skipped") {
        await info.attach("sanitized-browser-evidence", {
          body: JSON.stringify(evidence),
          contentType: "application/json",
        });
      }
    },
    { auto: true },
  ],
});
export { expect };
