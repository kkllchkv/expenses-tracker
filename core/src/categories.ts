// Built in categories and the choice of one by the words of an expense (REQ-ENTRY-006).

// The order matters: the first category with a matching keyword wins.
// A keyword is the start of a word; with "$" it has to be the whole word.
const DEFINITIONS = [
  { id: "delivery", label: "Food delivery", ru: "Доставка еды", keywords: "доставк delivery grabfood shopeefood" },
  { id: "subscriptions", label: "Subscriptions & education", ru: "Подписки и обучение", keywords: "подписк подпск обучени курс токен openrouter опенроутер subscription" },
  { id: "gifts", label: "Gifts & dates", ru: "Подарки и свидания", keywords: "цвет подар свидан даме$ gift flower" },
  { id: "health", label: "Health, sport & care", ru: "Здоровье и спорт", keywords: "bjj спорт борьб зал$ аптек лекарств врач пирсинг маск стрижк gym pharmacy" },
  { id: "home", label: "Home & household", ru: "Дом и быт", keywords: "дом$ быт вент подушк клининг уборк аренд квартир cleaning rent$" },
  { id: "transport", label: "Transport", ru: "Транспорт", keywords: "такси байк бензин автобус метро$ taxi grab$ bike$" },
  { id: "drinks", label: "Drinks", ru: "Напитки", keywords: "кофе чай$ вода$ воду$ воды$ кокос напит сок$ пиво coffee tea$ water juice beer drink" },
  { id: "groceries", label: "Groceries", ru: "Продукты", keywords: "продукт винмарт winmart супермаркет grocer" },
  { id: "entertainment", label: "Entertainment", ru: "Развлечения", keywords: "погулян кино клуб бар$ игры$ movie" },
  { id: "eating-out", label: "Eating out", ru: "Еда вне дома", keywords: "завтрак обед ужин еда$ еду$ кафе ресторан рестик макдональдс mcdonald breakfast lunch dinner pizza пицц" },
  // Means "no category": only for text lines that fit nothing, never offered for a choice.
  { id: "other", label: "Uncategorized", ru: "Без категории", keywords: "" },
] as const;

export type CategoryId = (typeof DEFINITIONS)[number]["id"];

export interface Category {
  id: string;
  name: string;
}

// The most used ones come first.
const DISPLAY_ORDER: CategoryId[] = [
  "drinks", "delivery", "groceries", "transport", "eating-out", "home", "entertainment", "health", "gifts", "subscriptions",
];

// Every category that can be chosen. Own ones are given newest first and stay in front.
export function listCategories(own: Category[]): (Category & { custom: boolean })[] {
  return [
    ...own.map(({ id, name }) => ({ id, name, custom: true })),
    ...DISPLAY_ORDER.map((id) => ({ id, name: categoryName(id), custom: false })),
  ];
}

const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\d]+/u).filter(Boolean);

const matches = (word: string, keyword: string) =>
  keyword.endsWith("$") ? word === keyword.slice(0, -1) : word.startsWith(keyword);

export function categorize(text: string, own: Category[] = []): string {
  const words = wordsOf(text);
  const line = ` ${words.join(" ")} `;
  const named = own.find((category) => {
    const name = wordsOf(category.name).join(" ");
    return name && line.includes(` ${name} `);
  });
  if (named) return named.id;

  const found = DEFINITIONS.find((category) =>
    category.keywords.split(" ").some((keyword) => keyword && words.some((word) => matches(word, keyword))),
  );
  return found?.id ?? "other";
}

// An unknown id is shown as it is.
export function categoryName(id: string, language: "en" | "ru" = "en", own: Category[] = []): string {
  const found = DEFINITIONS.find((category) => category.id === id);
  if (found) return language === "ru" ? found.ru : found.label;
  return own.find((category) => category.id === id)?.name ?? id;
}

// By the English or Russian name in any letter case. Null when there is no such category.
export function categoryIdOf(name: string, own: Category[] = []): string | null {
  const wanted = name.trim().toLowerCase();
  const named = [...DEFINITIONS.flatMap(({ id, label, ru }) => [{ id, name: label }, { id, name: ru }]), ...own];
  return named.find((category) => category.name.toLowerCase() === wanted)?.id ?? null;
}

// Whether a built in category has this name, in any letter case.
export function isBuiltInName(name: string): boolean {
  return DEFINITIONS.some((category) => [category.label, category.ru].some((used) => used.toLowerCase() === name.toLowerCase()));
}
