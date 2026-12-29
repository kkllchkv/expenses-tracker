import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { handle } from "../src/handle.ts";
import worker from "../src/index.ts";
import { addCategory } from "../../db/src/categories.ts";
import { OWNER } from "../../db/src/users.ts";
import { createDatabase } from "../../db/src/testing/d1.ts";

const date = Date.UTC(2026, 11, 27, 5) / 1000; // 2026-12-27, noon in Vietnam

describe("handle", () => {
  let db: ReturnType<typeof createDatabase>;
  let updateId = 0;
  const send = (text: string) => handle({ text, date }, ++updateId, db);

  beforeEach(() => {
    db = createDatabase();
  });

  it("saves an expense and reports it", async () => {
    assert.equal(await send("кофе 50к"), "Записал #1: 50 000 ₫, Напитки: кофе");
    assert.match(await send("/today"), /ИТОГО:\n50 000 ₫$/);
  });

  it("names the category and the comment in the list", async () => {
    await send("кокосовая вода 15к");
    assert.equal(await send("/list"), "#1 2026-12-27  15 000 ₫  Напитки: кокосовая вода");
    assert.match(await send("/today"), /ТРАТЫ:\nНапитки: 15 000 ₫ \(100%\)/);
  });

  it("says when no category fits", async () => {
    assert.equal(await send("хз что 50к"), "Записал #1: 50 000 ₫, Без категории: хз что. Категорию можно выбрать в приложении.");
  });

  it("uses own categories by name", async () => {
    await addCategory(db, OWNER, "Кошка");
    assert.equal(await send("кошка 50к"), "Записал #1: 50 000 ₫, Кошка: кошка");
    assert.match(await send("/today"), /ТРАТЫ:\nКошка: 50 000 ₫/);
    assert.match(await send("/list"), /Кошка: кошка$/);
  });

  it("does not save a repeated update twice", async () => {
    await handle({ text: "кофе 50к", date }, 7, db);
    assert.equal(await handle({ text: "кофе 50к", date }, 7, db), "Уже записано.");
  });

  it("does not save a cut amount", async () => {
    assert.match(await send("кофе 50.000đ"), /^Пиши траты так/);
    assert.equal(await send("/list"), "Трат пока нет.");
  });

  it("asks for confirmation before clearing today", async () => {
    await send("кофе 50к");
    assert.match(await send("/clear_today"), /отправь: \/clear_today да$/);
    assert.equal(await send("/clear_today да"), "Удалено записей за сегодня: 1");
  });
});

describe("webhook", () => {
  const request = (secret: string, fromId: number) =>
    new Request("https://bot.test", {
      method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": secret },
      body: JSON.stringify({ update_id: 1, message: { text: "/list", date, chat: { id: 5, type: "private" }, from: { id: fromId } } }),
    });
  const env = { DB: createDatabase(), WEBHOOK_SECRET: "s", ALLOWED_USER_ID: "1" };

  it("rejects a wrong secret", async () => {
    assert.equal((await worker.fetch(request("x", 1), env)).status, 404);
  });

  it("stays silent for another user", async () => {
    assert.equal(await (await worker.fetch(request("s", 2), env)).text(), "ok");
  });

  it("answers the owner", async () => {
    const body = (await (await worker.fetch(request("s", 1), env)).json()) as { text: string };
    assert.equal(body.text, "Трат пока нет.");
  });
});
