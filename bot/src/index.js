// Telegram-бот для учёта трат в донгах: Cloudflare Worker + D1 (SQLite).
const TIME_ZONE = "Asia/Ho_Chi_Minh";
const HELP = `Пиши траты так: кофе 50к капучино
Суммы: 500000, 500_000, 500к, 1млн, 1,5 млн
Другая валюта: кофе 300 руб, такси 4.5$, еда 10 евро
Другой день: кофе 300 руб 2026-12-19

К отчётам можно добавить валюту: /today руб, /month usd, /day_expenses 2026-12-19 евро

/today — траты за сегодня
/day_expenses 2026-12-19 — траты за выбранный день
/week — за эту неделю (с понедельника)
/month — за этот месяц (или /report 2026-11)
/list — последние 20 записей
/delete 3 — удалить запись #3
/clear_today — удалить всё за сегодня`;

// Как можно написать валюту -> её код в базе
const CURRENCIES = {
  "₫": "VND", донг: "VND", донгов: "VND", донга: "VND", vnd: "VND", dong: "VND",
  "₽": "RUB", руб: "RUB", "руб.": "RUB", рубль: "RUB", рубля: "RUB", рублей: "RUB", р: "RUB", rub: "RUB",
  $: "USD", usd: "USD", юсд: "USD", дол: "USD", "дол.": "USD", долл: "USD", "долл.": "USD", dol: "USD",
  dollar: "USD", dollars: "USD", доллар: "USD", доллара: "USD", долларов: "USD", бакс: "USD", баксов: "USD", баксы: "USD",
  "€": "EUR", eur: "EUR", евро: "EUR",
  "฿": "THB", thb: "THB", бат: "THB", бата: "THB", батов: "THB",
};
const SYMBOLS = { VND: "₫", RUB: "₽", USD: "$", EUR: "€", THB: "฿" };

// Донги храним как есть, остальные валюты в сотых долях (центы, копейки).
// Зависит только от валюты самой записи, а не от валюты по умолчанию.
const scale = (currency) => (currency === "VND" ? 1 : 100);

// Разбирает начало строки после категории: сумму, валюту и комментарий.
export function parseExpense(text, defaultCurrency = "VND") {
  const match = text.match(
    /^([$€₽₫฿])?\s*(\d{1,3}(?:[ _.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(\s*млн|[kк])?(?![\p{L}\d])\s*/iu,
  );
  if (!match) return null;
  const [whole, prefix, number, suffix = ""] = match;
  let note = text.slice(whole.length);
  let currency = prefix && CURRENCIES[prefix];

  if (!currency) {
    const [word = ""] = note.split(/\s+/);
    const found = CURRENCIES[word.toLowerCase()];
    if (found) {
      currency = found;
      note = note.slice(word.length).trim();
    }
  }
  currency ||= defaultCurrency;

  // "1.500" это полторы тысячи, а "1.5" это полтора.
  const grouped = /^\d{1,3}(?:[ _.,]\d{3})+$/.test(number);
  const [int, fraction = ""] = grouped ? [number.replace(/[ _.,]/g, "")] : number.split(/[.,]/);
  const multiplier = !suffix ? 1 : suffix.trim().toLowerCase() === "млн" ? 1_000_000 : 1000;
  // Считаем в сотых целыми числами, чтобы не было ошибок округления.
  const hundredths = (Number(int) * 100 + Number(fraction.padEnd(2, "0"))) * multiplier;
  const amount = (hundredths * scale(currency)) / 100;
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  return { amount, currency, note };
}

export function money(amount, currency) {
  const value = amount / scale(currency);
  const [int, fraction] = (Number.isInteger(value) ? String(value) : value.toFixed(2)).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${grouped}${fraction ? `,${fraction}` : ""} ${SYMBOLS[currency] ?? currency}`;
}

// Дата по вьетнамскому времени в виде ГГГГ-ММ-ДД. Telegram присылает время в секундах.
const dayOf = (seconds) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date(seconds * 1000));

function mondayOf(day) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

// Бывает ли такой день в календаре (2026-02-30 не бывает).
const isRealDay = (day) => {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
};

// Ищет в комментарии дату ГГГГ-ММ-ДД. Возвращает null, если такой даты не бывает.
export function takeDate(note) {
  const words = note.split(/\s+/);
  const index = words.findIndex((w) => /^\d{4}-\d{1,2}-\d{1,2}$/.test(w));
  if (index === -1) return { day: null, note };
  const [day] = words.splice(index, 1);
  if (!isRealDay(day)) return null;
  return { day, note: words.join(" ") };
}

const line = (r) =>
  `#${r.id} ${r.day}  ${money(r.amount, r.currency)}  ${r.category} ${r.note}`.trim();

// Курсы: сколько единиц target стоит 1 единица каждой из sources. null, если курс недоступен.
// Сначала Frankfurter, при сбое запасной ExchangeRate-API. Ответы кэшируются на час.
export async function getRates(target, sources) {
  const load = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const inverted = (pairs) => {
    const rates = Object.fromEntries(pairs.filter(([, rate]) => rate > 0).map(([code, rate]) => [code, 1 / rate]));
    return sources.every((code) => rates[code]) ? rates : null;
  };
  try {
    const data = await load(`https://api.frankfurter.dev/v2/rates?base=${target}&quotes=${sources.join(",")}`);
    const rates = inverted(data.map((r) => [r.quote, r.rate]));
    if (rates) return rates;
  } catch {}
  try {
    const data = await load(`https://open.er-api.com/v6/latest/${target}`);
    return inverted(sources.map((code) => [code, data.rates?.[code]]));
  } catch {
    return null;
  }
}

// "1 000 ₫ = 3,19 ₽": единицу берём такую, чтобы результат не был слишком мелким.
function rateLine(source, target, rate) {
  let unit = 1;
  while (unit * rate < 1 && unit < 1e9) unit *= 1000;
  return `${money(unit * scale(source), source)} = ${money(Math.round(unit * rate * scale(target)), target)}`;
}

// Отчёт блоками: ТРАТЫ, ИТОГО, В СРЕДНЕМ ЗА ДЕНЬ. Без target считаем отдельно по каждой валюте,
// с target пересчитываем всё в одну по сегодняшнему курсу (только для показа, в базе ничего не меняется).
// until: если передан, считаем ещё и среднее в день за дни с from по until.
// records: если переданы, сначала показываем сами записи из базы.
async function summary(db, title, { from, to, until, target, records }) {
  const days = until ? (Date.parse(until) - Date.parse(from)) / 86_400_000 + 1 : 0;
  const { results } = await db
    .prepare(
      "SELECT currency, category, SUM(amount) AS total, SUM(CASE WHEN day <= ? THEN amount ELSE 0 END) AS spent FROM expenses WHERE day BETWEEN ? AND ? GROUP BY currency, category ORDER BY currency DESC, total DESC",
    )
    .bind(until ?? to, from, to)
    .all();
  if (!results.length) return `${title}: трат нет.`;

  let groups = Object.groupBy(results, (r) => r.currency);
  let rateLines = [];
  if (target) {
    const sources = Object.keys(groups).filter((code) => code !== target);
    const rates = sources.length ? await getRates(target, sources) : {};
    if (!rates) return "Не получилось узнать курс валют, попробуй чуть позже.";
    const merged = new Map();
    for (const r of results) {
      const k = r.currency === target ? 1 : rates[r.currency];
      const factor = (k * scale(target)) / scale(r.currency);
      const row = merged.get(r.category) ?? { category: r.category, total: 0, spent: 0 };
      row.total += r.total * factor;
      row.spent += r.spent * factor;
      merged.set(r.category, row);
    }
    groups = { [target]: [...merged.values()].sort((x, y) => y.total - x.total) };
    title += `, в ${SYMBOLS[target] ?? target}`;
    rateLines = sources.map((code) => rateLine(code, target, rates[code]));
  }

  const spending = [];
  const totals = [];
  const averages = [];
  for (const [currency, rows] of Object.entries(groups)) {
    const sum = rows.reduce((acc, r) => acc + r.total, 0);
    spending.push(
      rows
        .map((r) => `${r.category}: ${money(Math.round(r.total), currency)} (${Math.round((r.total / sum) * 100)}%)`)
        .join("\n"),
    );
    totals.push(money(Math.round(sum), currency));
    // Траты с будущей датой в среднее не входят: эти дни ещё не наступили.
    const spent = rows.reduce((acc, r) => acc + r.spent, 0);
    if (days > 0) averages.push(`${money(Math.round(spent / days), currency)} (дней: ${days})`);
  }

  return [
    title,
    records?.length ? `ДАННЫЕ ИЗ БД:\n\n${records.map(line).join("\n")}` : null,
    `ТРАТЫ:\n${spending.join("\n\n")}`,
    `ИТОГО:\n${totals.join("\n")}`,
    averages.length ? `В СРЕДНЕМ ЗА ДЕНЬ:\n${averages.join("\n")}` : null,
    rateLines.length ? `КУРС НА СЕГОДНЯ:\n${rateLines.join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

// Записи за один день плюс отчёт по ним.
async function dayReport(db, label, day, target) {
  const { results } = await db
    .prepare("SELECT * FROM expenses WHERE day = ? ORDER BY id")
    .bind(day)
    .all();
  return summary(db, `${label}, ${day}`, { from: day, to: day, target, records: results });
}

// Разбирает слова после команды: день ГГГГ-ММ-ДД, месяц ГГГГ-ММ и/или валюту, в которую пересчитать.
function reportArgs(args) {
  let month = null;
  let day = null;
  let target = null;
  for (const arg of args) {
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(arg)) day = arg;
    else if (/^\d{4}-\d{1,2}$/.test(arg)) month = arg;
    else if (CURRENCIES[arg.toLowerCase()]) target = CURRENCIES[arg.toLowerCase()];
    else return { error: `Не понял «${arg}». Пример: /month usd или /day_expenses 2026-12-19 руб` };
  }
  return { month, day, target };
}

export async function handle(message, updateId, db, defaultCurrency = "VND") {
  const words = (message.text ?? "").trim().split(/\s+/);
  const [first = "", second = ""] = words;
  // "/today@my_bot" и "today" означают одно и то же
  const command = first.toLowerCase().replace(/^\//, "").split("@")[0];
  const today = dayOf(message.date);

  if (["today", "day_expenses", "week", "month", "report"].includes(command)) {
    const { month, day, target, error } = reportArgs(words.slice(1));
    if (error) return error;
    if (day && command !== "day_expenses") return "Конкретный день: /day_expenses 2026-12-19";
    if (month && !["month", "report"].includes(command)) return "Месяц: /month 2026-11";

    if (command === "today") return dayReport(db, "Сегодня", today, target);

    if (command === "day_expenses") {
      if (!day) return "Напиши дату: /day_expenses 2026-12-19 (можно добавить валюту: руб, usd)";
      const full = day.split("-").map((part) => part.padStart(2, "0")).join("-"); // 2026-1-5 -> 2026-01-05
      if (!isRealDay(full)) return "Такой даты нет. Пиши так: 2026-12-19";
      return dayReport(db, "День", full, target);
    }

    if (command === "week") {
      const monday = mondayOf(today);
      return summary(db, `НЕДЕЛЯ ${monday} — ${today}`, { from: monday, to: today, until: today, target });
    }

    const picked = month ?? today.slice(0, 7);
    const [year, number] = picked.split("-").map(Number);
    if (number < 1 || number > 12) return "Месяц пиши так: 2026-11";
    const key = `${year}-${String(number).padStart(2, "0")}`;
    // Прошлый месяц делим на все его дни, текущий только на прошедшие.
    const lastDay = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
    const until = today < lastDay ? today : lastDay;
    return summary(db, `МЕСЯЦ ${key}`, { from: `${key}-01`, to: `${key}-31`, until, target });
  }

  if (command === "list") {
    const { results } = await db
      .prepare("SELECT * FROM expenses ORDER BY day DESC, id DESC LIMIT 20")
      .all();
    return results.length ? results.reverse().map(line).join("\n") : "Трат пока нет.";
  }

  if (command === "delete") {
    if (!/^#?\d+$/.test(second)) return "Напиши номер записи: /delete 3";
    const id = Number(second.replace("#", ""));
    const { meta } = await db.prepare("DELETE FROM expenses WHERE id = ?").bind(id).run();
    return meta.changes ? `Удалил #${id}` : `Записи #${id} нет`;
  }

  // Массовое удаление есть только за сегодня и только с подтверждением.
  if (command === "clear_today") {
    if (second.toLowerCase() !== "да") {
      const row = await db
        .prepare("SELECT COUNT(*) AS n FROM expenses WHERE day = ?")
        .bind(today)
        .first();
      return row.n
        ? `За сегодня записей: ${row.n}. Чтобы удалить их все, отправь: /clear_today да`
        : "За сегодня записей нет.";
    }
    const { meta } = await db.prepare("DELETE FROM expenses WHERE day = ?").bind(today).run();
    return `Удалено записей за сегодня: ${meta.changes}`;
  }

  if (first.startsWith("/")) return HELP;
  // Название это все слова до первого, которое начинается с числа (или $100).
  const start = words.findIndex((w) => /^[$€₽₫฿]?\d/.test(w));
  // Без названия или с датой вместо суммы не записываем.
  if (start < 1 || /^\d{4}-\d/.test(words[start])) return HELP;
  const expense = parseExpense(words.slice(start).join(" "), defaultCurrency);
  if (!expense) return HELP;

  const { amount, currency } = expense;
  const dated = takeDate(expense.note);
  if (!dated) return "Такой даты нет. Пиши так: 2026-12-19";
  const { note } = dated;
  const day = dated.day ?? today;
  const category = words.slice(0, start).join(" ").toLowerCase();
  // Если Telegram пришлёт то же сообщение повторно, UNIQUE на update_id не даст записать дважды.
  const row = await db
    .prepare(
      "INSERT OR IGNORE INTO expenses (update_id, day, amount, currency, category, note) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(updateId, day, amount, currency, category, note)
    .first();
  if (!row) return "Уже записано.";
  const when = day === today ? "" : `, за ${day}`;
  return `Записал #${row.id}: ${money(amount, currency)}, ${category}${when}`;
}

export default {
  async fetch(request, env) {
    // Секрет знают только Telegram и воркер: чужие запросы отсекаем сразу.
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (request.method !== "POST" || !env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
      return new Response("Not found", { status: 404 });
    }

    const { update_id, message } = await request.json();
    if (!message?.text || message.chat.type !== "private") return new Response("ok");

    const userId = String(message.from.id);
    let text;
    if (!env.ALLOWED_USER_ID) text = `Твой ID: ${userId}. Добавь его в настройки воркера.`;
    else if (userId !== env.ALLOWED_USER_ID) return new Response("ok");
    else text = await handle(message, update_id, env.DB, env.DEFAULT_CURRENCY || "VND");

    // Ответить можно прямо в ответе на вебхук, поэтому токен бота воркеру не нужен.
    return Response.json({ method: "sendMessage", chat_id: message.chat.id, text });
  },
};
