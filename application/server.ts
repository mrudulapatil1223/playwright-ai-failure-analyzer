import express from "express";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { port } from "../utils/config";
import { History, type Filters } from "../storage/history";
import { analytics } from "../storage/analytics";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "10kb" }));
const products = [
  { id: "p1", name: "Field Notebook", price: 12 },
  { id: "p2", name: "Desk Lamp", price: 48 },
  { id: "p3", name: "Travel Mug", price: 24 },
];
const userSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  email: z.email(),
});
type User = z.infer<typeof userSchema>;
const users = new Map<string, User>();
const sessions = new Set<string>();
const demo = process.env.ENABLE_DEMO_FAULTS === "1";
const session = (cookie?: string) =>
  /(?:^|;\s*)session=([a-f0-9-]+)/.exec(cookie ?? "")?.[1] ?? "";
const page = (
  title: string,
  body: string,
  script = "",
) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | TestInsight Demo</title>
<style>body{font:16px system-ui;background:#f3f6fc;color:#162337;margin:0}main{max-width:56rem;margin:3rem auto;padding:2rem;background:white;border-radius:1rem}nav{display:flex;gap:1rem;align-items:center;flex-wrap:wrap}label{display:block;margin:1rem 0}input,button{font:inherit;padding:.55rem;border:1px solid #7988a2;border-radius:.4rem}button{background:#1846a6;color:white;cursor:pointer}a{color:#1846a6}li{margin:.5rem 0}</style>
<main>${body}</main>${script ? "<script>" + script + "</script>" : ""}</html>`;
const nav = `<nav aria-label="Main navigation"><a href="/home">Dashboard</a><a href="/products">Products</a><a href="/users">Users</a>
<form action="/logout" method="post"><button>Sign out</button></form></nav>`;
app.get("/health", (_req, res) => {
  res.json({ healthy: true });
});
app.get("/", (_req, res) =>
  res.send(
    page(
      "Login",
      `<h1>Sign in to TestInsight Demo</h1>
<form data-testid="login-form"><label>Email <input type="email" name="email" required></label>
<label>Password <input type="password" name="password" required></label><button data-testid="sign-in">Sign in</button></form><p role="alert"></p>`,
      `document.querySelector('form').onsubmit = async event => {
 event.preventDefault();
 const body = Object.fromEntries(new FormData(event.currentTarget));
 const response = await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(response.ok) location.href='/home'; else document.querySelector('[role=alert]').textContent='Invalid email or password';
};`,
    ),
  ),
);
app.post("/api/login", (req, res) => {
  if (
    req.body?.email !== "demo@example.test" ||
    req.body?.password !== "playwright-demo"
  ) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const id = randomUUID();
  sessions.delete(session(req.headers.cookie));
  sessions.add(id);
  res
    .cookie("session", id, { httpOnly: true, sameSite: "strict" })
    .json({ authenticated: true });
});
app.post("/logout", (req, res) => {
  sessions.delete(session(req.headers.cookie));
  res.clearCookie("session").redirect(303, "/");
});
app.use(["/home", "/products", "/users"], (req, res, next) => {
  if (sessions.has(session(req.headers.cookie))) next();
  else res.redirect("/");
});
app.get("/home", (_req, res) =>
  res.send(
    page(
      "Dashboard",
      nav +
        '<h1 data-testid="welcome">Welcome to the demo dashboard</h1><p>Browse products and manage demo users.</p>',
    ),
  ),
);
app.get("/products", (req, res) => {
  const id = demo && req.query.fault === "locator" ? "catalog-v2" : "catalog";
  const list =
    demo && req.query.fault === "missing"
      ? ""
      : `<ul data-testid="${id}">${products.map((p) => `<li>${p.name} — $${p.price}</li>`).join("")}</ul>`;
  res.send(page("Products", nav + "<h1>Products</h1>" + list));
});
app.get("/users", (_req, res) =>
  res.send(
    page(
      "Users",
      nav +
        `<h1>Users</h1><form data-testid="user-form">
<label>Name <input name="name" required></label><label>Email <input name="email" type="email" required></label>
<button>Add user</button></form><p role="status"></p><ul data-testid="users-list"></ul>`,
      `async function refresh() {
 const response = await fetch('/api/users');
 const rows=await response.json();
 const list=document.querySelector('ul');
 list.replaceChildren(...rows.map(user=>{
  const item=document.createElement('li');
  item.append(document.createTextNode(user.name+' · '+user.email+' '));
  const button=document.createElement('button');
  button.textContent='Remove';
  button.onclick=async()=>{await fetch('/api/users/'+encodeURIComponent(user.id),{method:'DELETE'});await refresh();};
  item.append(button);return item;
 }));
}
document.querySelector('[data-testid=user-form]').onsubmit=async event=>{
 event.preventDefault(); const form=event.currentTarget;
 const response=await fetch('/api/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))});
 document.querySelector('[role=status]').textContent=response.ok?'User added':'Unable to add user';
 if(response.ok){form.reset();await refresh();}
};
refresh();`,
    ),
  ),
);
app.get("/api/products", async (req, res) => {
  if (demo) {
    const delay = Math.min(5000, Math.max(0, Number(req.query.delay) || 0));
    await sleep(delay);
    const status = Number(req.query.status);
    if ([401, 403, 404, 429, 500].includes(status)) {
      res.status(status).json({ error: "Intentional demo response" });
      return;
    }
    if (req.query.invalid === "1") {
      res.json({ products: "invalid demo payload" });
      return;
    }
  }
  res.json(products);
});
app.use("/api/users", (req, res, next) => {
  if (sessions.has(session(req.headers.cookie))) next();
  else res.status(401).json({ error: "Authentication required" });
});
app.get("/api/users", (_req, res) =>
  res.json(Array.from(users, ([id, user]) => ({ id, ...user }))),
);
app.post("/api/users", (req, res) => {
  const parsed = userSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user" });
    return;
  }
  if ([...users.values()].some((user) => user.email === parsed.data.email)) {
    res.status(409).json({ error: "Email already exists" });
    return;
  }
  const id = randomUUID();
  users.set(id, parsed.data);
  res.status(201).json({ id, ...parsed.data });
});
app.delete("/api/users/:id", (req, res) =>
  res.sendStatus(users.delete(req.params.id) ? 204 : 404),
);
app.get("/api/analytics", (req, res) => {
  const filters: Filters = {};
  for (const key of [
    "from",
    "to",
    "runId",
    "testId",
    "category",
    "status",
    "provider",
    "demo",
  ] as const) {
    const value = req.query[key];
    if (typeof value === "string") filters[key] = value;
  }
  const history = new History();
  try {
    res.json(analytics(history, filters));
  } finally {
    history.close();
  }
});
app.listen(port, "127.0.0.1", () =>
  console.log("TestInsight demo running on port " + port),
);
