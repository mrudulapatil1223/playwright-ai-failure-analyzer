import type { Page } from "@playwright/test";
import { networkTarget, sanitize } from "../analyzer/redaction/sanitize";
import type { Evidence } from "../analyzer/schemas/analysis";
export function collect(page: Page) {
  const console: string[] = [];
  const network: Evidence["network"] = [];
  page.on("console", (message) => {
    if (["warning", "error"].includes(message.type()) && console.length < 20)
      console.push(sanitize(message.text(), 500));
  });
  page.on("pageerror", (error) => {
    if (console.length < 20) console.push(sanitize(error.message, 500));
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && network.length < 30)
      network.push({
        method: response.request().method(),
        target: networkTarget(response.url()),
        status: response.status(),
      });
  });
  page.on("requestfailed", (request) => {
    if (network.length < 30)
      network.push({
        method: request.method(),
        target: networkTarget(request.url()),
        failed: true,
      });
  });
  return { console, network };
}
