import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CATEGORY_IDS, categorize } from "../src/categories.ts";

describe("REQ-ENTRY-006 categorize", () => {
  const cases: [string, string][] = [
    ["кофе капучино", "drinks"],
    ["кокосовая вода", "drinks"],
    ["такси", "transport"],
    ["еда доставка", "delivery"],
    ["еда", "eating-out"],
    ["завтрак", "eating-out"],
    ["цветы и ресторан", "gifts"],
    ["продукты и еда", "groceries"],
    ["винмарт", "groceries"],
    ["товары в дом", "home"],
    ["клининг", "home"],
    ["bjj", "health"],
    ["маски", "health"],
    ["подписка", "subscriptions"],
    ["пополнение openrouter", "subscriptions"],
    ["погулянки", "entertainment"],
    ["Coffee", "drinks"],
    ["хз что", "other"],
    // a keyword inside another word does not count
    ["чайник", "other"],
    ["барбершоп", "other"],
  ];
  for (const [text, category] of cases) {
    it(`${text} -> ${category}`, () => assert.equal(categorize(text), category));
  }

  it("has the categories of the requirement", () => {
    assert.deepEqual([...CATEGORY_IDS].sort(), [
      "drinks", "eating-out", "delivery", "entertainment", "gifts", "groceries", "health", "home", "other",
      "subscriptions", "transport",
    ].sort());
  });
});
