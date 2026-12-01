import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { origin } from "../utils/config";

async function ready(url: string) {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(500) })).ok) return;
    } catch {
      /* Retry while the owned server starts. */
    }
    await sleep(200);
  }
  throw new Error("Server did not become ready at " + url);
}
async function main() {
  const processes = [
    spawn(process.execPath, ["--import", "tsx", "application/server.ts"], {
      stdio: "inherit",
    }),
    spawn(
      process.execPath,
      [
        resolve("node_modules/vite/bin/vite.js"),
        "dashboard",
        "--host",
        "127.0.0.1",
        "--port",
        "4173",
        "--strictPort",
      ],
      { stdio: "inherit" },
    ),
  ];
  try {
    const url = "http://127.0.0.1:4173";
    await Promise.all([ready(origin + "/health"), ready(url)]);
    await mkdir("docs", { recursive: true });
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      });
      await page.goto(url);
      await page.getByRole("region", { name: "Execution metrics" }).waitFor();
      await page.screenshot({ path: "docs/dashboard.png" });
      const response = page.waitForResponse(
        (r) => r.url().includes("demo=1") && r.ok(),
      );
      await page.getByLabel("Suite").selectOption("1");
      await page.getByLabel("Test ID").fill("D01");
      await page.getByRole("button", { name: "Apply filters" }).click();
      await response;
      const detail = page
        .locator("details summary")
        .filter({ hasText: "Locator failure" })
        .first();
      await detail.click();
      await page
        .locator("section.history")
        .screenshot({ path: "docs/dashboard-failure.png" });
    } finally {
      await browser.close();
    }
  } finally {
    processes.forEach((child) => child.kill());
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
