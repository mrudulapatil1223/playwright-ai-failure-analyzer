import { test, expect } from "../../fixtures/test";
import { faultCases } from "../../services/demo-cases";
import { productSchema } from "../../services/api";
for (const [id, name] of faultCases) {
  test(
    id + " " + name + " @intentional-failure",
    async ({ demoPage, page }) => {
      if (id === "D01" || id === "D02") {
        await demoPage.signIn();
        await expect(page.getByTestId("welcome")).toBeVisible();
        await page.goto(
          "/products?fault=" + (id === "D01" ? "locator" : "missing"),
        );
        await expect(page.getByTestId("catalog")).toBeVisible({ timeout: 700 });
      }
      if (id === "D03")
        expect(await page.title()).toBe("Incorrect expected title");
      if (["D04", "D05", "D06", "D07", "D08"].includes(id)) {
        const status = name.split(" ")[1];
        await page.goto("/");
        const observed = await page.evaluate(
          async (status) =>
            (await fetch("/api/products?status=" + status)).status,
          status,
        );
        if (observed !== 200)
          throw new Error("Expected success, received HTTP " + observed);
      }
      if (id === "D09")
        await page.goto("/api/products?delay=2000", { timeout: 400 });
      if (id === "D10") {
        await page.goto("/");
        await page.evaluate(async () => {
          const deadline = AbortSignal.timeout(300);
          await fetch("/api/products?delay=1500", { signal: deadline });
        });
      }
      if (id === "D11") {
        await page.route("**/api/products", (route) =>
          route.abort("connectionreset"),
        );
        await page.goto("/");
        await page.evaluate(async () => {
          try {
            await fetch("/api/products");
          } catch {
            throw new Error(
              "Network interruption observed while loading products",
            );
          }
        });
      }
      if (id === "D12") {
        const response = await page.request.get("/api/products?invalid=1");
        if (!productSchema.safeParse(await response.json()).success)
          throw new Error("Invalid API response schema for products");
      }
    },
  );
}
