// Signing up, in and out (REQ-ACCOUNT, REQ-API-010).
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  addSession,
  addUser,
  claimOwner,
  clearAttempts,
  emailOf,
  findUser,
  removeSession,
  takeAttempt,
  type User,
} from "../../db/src/users.ts";
import { apiError, bearerOf, now, type AppContext, type AppEnv } from "./context.ts";
import { checkPassword, hashPassword, randomToken, sameText, sha256 } from "./crypto.ts";
import * as schemas from "./schemas.ts";

const SESSION_SECONDS = 30 * 24 * 3600;

const json = <T>(schema: T, description: string) => ({ description, content: { "application/json": { schema } } });
const body = <T>(schema: T) => ({ body: { required: true, content: { "application/json": { schema } } } });
const failures = {
  401: json(schemas.error, "Wrong email, password or token"),
  422: json(schemas.error, "Invalid request"),
  429: json(schemas.error, "Too many attempts"),
};
const security = [{ bearer: [] }];

const register = createRoute({
  method: "post",
  path: "/api/auth/register",
  request: body(schemas.signUp),
  responses: {
    201: json(schemas.session, "Signed up and in"),
    403: json(schemas.error, "Signing up is closed"),
    409: json(schemas.error, "The email is taken, or the owner has one"),
    ...failures,
  },
});

const login = createRoute({
  method: "post",
  path: "/api/auth/login",
  request: body(schemas.credentials),
  responses: { 200: json(schemas.session, "Signed in"), ...failures },
});

const logout = createRoute({
  method: "post",
  path: "/api/auth/logout",
  security,
  responses: { 204: { description: "Signed out" }, 401: failures[401] },
});

const me = createRoute({
  method: "get",
  path: "/api/auth/me",
  security,
  responses: { 200: json(schemas.me, "The account"), 401: failures[401] },
});

const wrong = apiError("wrong_credentials", "Wrong email or password");
const tooMany = apiError("too_many_attempts", "Too many attempts, try again later");
const taken = apiError("email_taken", "This email already has an account");

function pepperOf(c: AppContext): string {
  if (!c.env.PASSWORD_PEPPER) throw new Error("PASSWORD_PEPPER is not set");
  return c.env.PASSWORD_PEPPER;
}

const addressOf = (c: AppContext) => c.req.header("CF-Connecting-IP") ?? "unknown";

async function startSession(c: AppContext, user: User) {
  const token = randomToken();
  await addSession(c.env.DB, user.id, await sha256(token), now(c), now(c) + SESSION_SECONDS);
  return { token, email: user.email! };
}

// Used by the test environment as well. Null when the email is taken.
export async function createAccount(c: AppContext, email: string, password: string) {
  const user = await addUser(c.env.DB, email, await hashPassword(password, pepperOf(c)));
  return user && startSession(c, user);
}

export function registerAuthRoutes(app: OpenAPIHono<AppEnv>): void {
  app.openapi(register, async (c) => {
    const { email, password, ownerToken } = c.req.valid("json");
    if (ownerToken === undefined && c.env.SIGN_UP !== "open") {
      return c.json(apiError("sign_up_closed", "Signing up is closed"), 403);
    }
    if (!(await takeAttempt(c.env.DB, `register ${addressOf(c)}`, now(c), 10, 3600))) return c.json(tooMany, 429);

    if (ownerToken === undefined) {
      const session = await createAccount(c, email, password);
      return session ? c.json(session, 201) : c.json(taken, 409);
    }
    if (!c.env.API_TOKEN || !(await sameText(ownerToken, c.env.API_TOKEN))) {
      return c.json(apiError("wrong_credentials", "Wrong access token"), 401);
    }
    const owner = await claimOwner(c.env.DB, email, await hashPassword(password, pepperOf(c)));
    if (owner) return c.json(await startSession(c, owner), 201);
    if (await findUser(c.env.DB, email)) return c.json(taken, 409);
    return c.json(apiError("owner_exists", "The owner already has an email"), 409);
  });

  app.openapi(login, async (c) => {
    const { email, password } = c.req.valid("json");
    const key = `login ${addressOf(c)} ${email}`;
    if (!(await takeAttempt(c.env.DB, key, now(c), 5, 15 * 60))) return c.json(tooMany, 429);
    const user = await findUser(c.env.DB, email);
    const right = await checkPassword(password, user?.password ?? null, pepperOf(c));
    if (!user || !right) return c.json(wrong, 401);
    await clearAttempts(c.env.DB, key);
    return c.json(await startSession(c, user), 200);
  });

  app.openapi(logout, async (c) => {
    await removeSession(c.env.DB, await sha256(bearerOf(c) ?? ""));
    return c.body(null, 204);
  });

  app.openapi(me, async (c) => c.json({ email: await emailOf(c.env.DB, c.var.user) }, 200));
}
