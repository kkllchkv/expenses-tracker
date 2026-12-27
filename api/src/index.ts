// JSON API of the expense tracker: Cloudflare Worker + D1.
import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { apiError, isTestMode, type AppContext, type Env } from "./context.ts";
import { registerRoutes } from "./routes.ts";
import { registerTestRoutes } from "./testRoutes.ts";

const PUBLIC = ["/api/health", "/api/openapi.json"];

const app = new OpenAPIHono<{ Bindings: Env }>({
  defaultHook: (result, c) => {
    if (result.success) return;
    const message = result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    return c.json(apiError("validation_error", message), 422);
  },
});

// Compares digests, so the response time does not depend on how much of the token matches.
async function sameToken(given: string, expected: string): Promise<boolean> {
  const digest = async (value: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0;
}

async function authorized(c: AppContext): Promise<boolean> {
  const header = c.req.header("Authorization") ?? "";
  const expected = c.env.API_TOKEN;
  return Boolean(expected) && header.startsWith("Bearer ") && sameToken(header.slice(7), expected!);
}

app.use("/test/*", async (c, next) => {
  if (!isTestMode(c.env)) return c.json(apiError("not_found", "Not found"), 404);
  await next();
});

app.use("*", async (c, next) => {
  if (PUBLIC.includes(c.req.path) || (await authorized(c))) return next();
  return c.json(apiError("unauthorized", "A valid bearer token is required"), 401);
});

app.openAPIRegistry.registerComponent("securitySchemes", "bearer", { type: "http", scheme: "bearer" });
registerRoutes(app);
registerTestRoutes(app);
app.doc31("/api/openapi.json", { openapi: "3.1.0", info: { title: "Expenses API", version: "1.0.0" } });

app.notFound((c) => c.json(apiError("not_found", "Not found"), 404));

app.onError((error, c) => {
  if (error instanceof HTTPException && error.status === 400) {
    return c.json(apiError("bad_request", "The body is not valid JSON"), 400);
  }
  if (error instanceof SyntaxError) return c.json(apiError("bad_request", "The body is not valid JSON"), 400);
  console.error(error);
  return c.json(apiError("internal_error", "Something went wrong"), 500);
});

export default app;
