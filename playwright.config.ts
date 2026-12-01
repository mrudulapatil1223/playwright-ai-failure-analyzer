import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { origin } from "./utils/config";

const isDemo = process.env.INSIGHT_DEMO_RUN === "1";
const webServer = {
  command: "npm run app:start",
  url: origin + "/health",
  reuseExistingServer: false,
  env: { ENABLE_DEMO_FAULTS: isDemo ? "1" : "0" },
};
export default defineConfig({
  testDir: "./tests",
  outputDir:
    process.env.INSIGHT_OUTPUT_DIR || "artifacts/evidence/" + randomUUID(),
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: isDemo ? 0 : process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 20000,
  reporter: [["list"], ["./reporters/insight.ts"]],
  webServer: isDemo
    ? webServer
    : [
        webServer,
        {
          command: "npm run dashboard:start",
          url: "http://127.0.0.1:4173",
          reuseExistingServer: false,
        },
      ],
  use: {
    baseURL: origin,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    actionTimeout: 5000,
  },
  projects: isDemo
    ? [{ name: "demonstration", testMatch: "**/fault-injection/*.spec.ts" }]
    : [
        { name: "analyzer", testMatch: "**/analyzer/*.spec.ts" },
        { name: "api", testMatch: "**/api/*.spec.ts" },
        { name: "chromium", testMatch: "**/ui/*.spec.ts" },
        {
          name: "dashboard",
          testMatch: "**/dashboard/*.spec.ts",
          use: { baseURL: "http://127.0.0.1:4173" },
        },
      ],
});
