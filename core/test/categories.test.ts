import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { categorize, categoryName, listCategories } from "../src/categories.ts";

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

  const own = [{ id: "custom-2", name: "Кошка" }, { id: "custom-1", name: "Board games" }];

  it("finds an own category by its whole name, before the dictionary", () => {
    assert.equal(categorize("корм кошка", own), "custom-2");
    assert.equal(categorize("board GAMES and coffee", own), "custom-1");
    assert.equal(categorize("кошкам кофе", own), "drinks");
  });

  it("ignores an own name without letters or digits", () => {
    assert.equal(categorize("хз что", [{ id: "custom-1", name: "!!!" }]), "other");
  });
});

describe("REQ-CATEGORY-001 list", () => {
  it("puts own categories first and never offers other", () => {
    const ids = listCategories([{ id: "custom-1", name: "Cat" }]).map((category) => category.id);
    assert.equal(ids[0], "custom-1");
    assert.deepEqual(ids.slice(1).sort(), [
      "delivery", "drinks", "eating-out", "entertainment", "gifts", "groceries", "health", "home",
      "subscriptions", "transport",
    ]);
  });

  it("names own, built in and missing categories", () => {
    assert.equal(categoryName("custom-1", "ru", [{ id: "custom-1", name: "Cat" }]), "Cat");
    assert.equal(categoryName("drinks", "ru"), "Напитки");
    assert.equal(categoryName("other"), "Uncategorized");
  });
});
