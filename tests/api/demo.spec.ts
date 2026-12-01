import { apiTest as test, expect } from "../../fixtures/test";
import { origin } from "../../utils/config";
import { productSchema } from "../../services/api";
test.use({ baseURL: origin });
test("API01 health endpoint @smoke", async ({ request }) => {
  expect(await (await request.get("/health")).json()).toEqual({
    healthy: true,
  });
});
test("API02 products follow response schema @smoke", async ({ api }) => {
  const result = await api.products();
  expect(result.ok()).toBe(true);
  expect(productSchema.parse(await result.json())).toHaveLength(3);
});
test("API03 normal mode ignores fault controls", async ({ request }) => {
  const result = await request.get("/api/products?status=500&invalid=1");
  expect(result.status()).toBe(200);
  expect(productSchema.safeParse(await result.json()).success).toBe(true);
});
test("API04 valid login sets an HTTP-only session", async ({ api }) => {
  const result = await api.login();
  expect(result.status()).toBe(200);
  expect(result.headers()["set-cookie"]).toContain("HttpOnly");
});
test("API05 invalid login yields 401", async ({ api }) => {
  expect((await api.login("wrong@example.test", "wrong")).status()).toBe(401);
});
test("API06 users endpoint requires authentication", async ({ request }) => {
  expect((await request.get("/api/users")).status()).toBe(401);
});
test("API07 returns the added user", async ({ api, user }) => {
  await api.login();
  const result = await api.addUser(user);
  expect(result.status()).toBe(201);
  expect(await result.json()).toMatchObject(user);
});
test("API08 rejects duplicate emails", async ({ api, user }) => {
  await api.login();
  expect((await api.addUser(user)).status()).toBe(201);
  expect((await api.addUser(user)).status()).toBe(409);
});
test("API09 rejects invalid email", async ({ api }) => {
  await api.login();
  expect(
    (await api.addUser({ name: "Invalid", email: "invalid" })).status(),
  ).toBe(400);
});
test("API10 returns 404 for unknown user", async ({ api }) => {
  await api.login();
  expect((await api.removeUser("unknown")).status()).toBe(404);
});
