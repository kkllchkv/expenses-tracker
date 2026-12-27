// Telegram bot for tracking expenses: Cloudflare Worker + D1 (SQLite).
import type { Currency } from "../../core/src/index.ts";
import { handle, type Database } from "./handle.ts";

interface Env {
  DB: Database;
  WEBHOOK_SECRET?: string;
  ALLOWED_USER_ID?: string;
  DEFAULT_CURRENCY?: Currency;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    // Only Telegram and the worker know the secret: other requests are rejected at once.
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (request.method !== "POST" || !env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
      return new Response("Not found", { status: 404 });
    }

    const { update_id, message } = (await request.json()) as { update_id: number; message?: any };
    if (!message?.text || message.chat.type !== "private") return new Response("ok");

    const userId = String(message.from.id);
    let text: string;
    if (!env.ALLOWED_USER_ID) text = `Твой ID: ${userId}. Добавь его в настройки воркера.`;
    else if (userId !== env.ALLOWED_USER_ID) return new Response("ok");
    else text = await handle(message, update_id, env.DB, env.DEFAULT_CURRENCY || "VND");

    // The answer goes in the webhook response, so the worker does not need the bot token.
    return Response.json({ method: "sendMessage", chat_id: message.chat.id, text });
  },
};
