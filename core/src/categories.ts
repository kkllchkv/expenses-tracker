// The fixed list of categories and the choice of one by the words of an expense (REQ-ENTRY-006).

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
  { id: "other", label: "Other", ru: "Другое", keywords: "" },
] as const;

export type CategoryId = (typeof DEFINITIONS)[number]["id"];

export const CATEGORY_IDS = DEFINITIONS.map((category) => category.id) as [CategoryId, ...CategoryId[]];

const matches = (word: string, keyword: string) =>
  keyword.endsWith("$") ? word === keyword.slice(0, -1) : word.startsWith(keyword);

export function categorize(text: string): CategoryId {
  const words = text.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  const found = DEFINITIONS.find((category) =>
    category.keywords.split(" ").some((keyword) => keyword && words.some((word) => matches(word, keyword))),
  );
  return found?.id ?? "other";
}

// An unknown id is shown as it is.
export function categoryName(id: string, language: "en" | "ru" = "en"): string {
  const found = DEFINITIONS.find((category) => category.id === id);
  return found ? (language === "ru" ? found.ru : found.label) : id;
}
