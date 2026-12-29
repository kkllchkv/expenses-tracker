// JSON API of the expense tracker: Cloudflare Worker + D1.
import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { OWNER, userOfSession } from "../../db/src/users.ts";
import { registerAuthRoutes } from "./authRoutes.ts";
import { apiError, bearerOf, isTestMode, now, type AppContext, type AppEnv } from "./context.ts";
import { sameText, sha256 } from "./crypto.ts";
import { registerRoutes } from "./routes.ts";
import { registerTestRoutes } from "./testRoutes.ts";

const PUBLIC = ["/api/health", "/api/openapi.json", "/api/auth/register", "/api/auth/login"];

const app = new OpenAPIHono<AppEnv>({
  defaultHook: (result, c) => {
    if (result.success) return;
    const message = result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    return c.json(apiError("validation_error", message), 422);
  },
});

async function userOf(c: AppContext): Promise<number | null> {
  const token = bearerOf(c);
  if (!token) return null;
  if (c.env.API_TOKEN && (await sameText(token, c.env.API_TOKEN))) return OWNER;
  return userOfSession(c.env.DB, await sha256(token), now(c));
}

app.use("/test/*", async (c, next) => {
  if (!isTestMode(c.env)) return c.json(apiError("not_found", "Not found"), 404);
  await next();
});

app.use("*", async (c, next) => {
  if (PUBLIC.includes(c.req.path)) return next();
  const user = await userOf(c);
  if (user) {
    c.set("user", user);
    return next();
  }
  return c.json(apiError("unauthorized", "A valid bearer token is required"), 401);
});

app.openAPIRegistry.registerComponent("securitySchemes", "bearer", { type: "http", scheme: "bearer" });
registerAuthRoutes(app);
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
