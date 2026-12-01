import type { APIRequestContext } from "@playwright/test";
import { z } from "zod";
import { randomUUID } from "node:crypto";
export const demoUser = () => ({
  name: "Test User " + randomUUID().slice(0, 8),
  email: randomUUID() + "@example.test",
});
export const productSchema = z.array(
  z.object({ id: z.string(), name: z.string(), price: z.number() }),
);
export class DemoApi {
  constructor(readonly request: APIRequestContext) {}
  login(email = "demo@example.test", password = "playwright-demo") {
    return this.request.post("/api/login", { data: { email, password } });
  }
  products() {
    return this.request.get("/api/products");
  }
  addUser(data: { name: string; email: string }) {
    return this.request.post("/api/users", { data });
  }
  removeUser(id: string) {
    return this.request.delete("/api/users/" + encodeURIComponent(id));
  }
}
