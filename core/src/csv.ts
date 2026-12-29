// CSV files with records (REQ-CSV-001, REQ-CSV-002).
import { CURRENCY_CODES, type Currency } from "./currencies.ts";
import { isRealDay } from "./dates.ts";
import { readAmount, typedAmount } from "./parse.ts";

// "category" is a name here, not an id.
export interface CsvRecord {
  day: string;
  amount: number;
  currency: Currency;
  category: string;
  note: string;
}

export interface ImportFile {
  rows: (CsvRecord & { line: number })[];
  errors: { line: number; message: string }[];
}

const MAX_NOTE = 500;
const BOM = "\uFEFF";

// A spreadsheet runs a cell that starts with one of these. One more apostrophe is added, so it can be undone.
const guard = (text: string) => (/^'*[=+\-@]/.test(text) ? `'${text}` : text);
const unguard = (text: string) => (/^'+[=+\-@]/.test(text) ? text.slice(1) : text);

const quoted = (text: string) => (/[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

export function writeExport(records: CsvRecord[]): string {
  const lines = records.map(({ day, amount, currency, category, note }) =>
    [day, typedAmount(amount, currency), currency, quoted(guard(category)), quoted(guard(note))].join(","),
  );
  return BOM + ["date,amount,currency,category,comment", ...lines].map((line) => `${line}\r\n`).join("");
}

// Cells of every record with the number of its first line. Quotes may hold separators and line breaks.
function parseCells(text: string, separator: string): { line: number; cells: string[] }[] {
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  let line = 1;
  let start = 1;
  const endRecord = () => {
    cells.push(cell);
    if (cells.some((value) => value.trim())) records.push({ line: start, cells });
    cells = [];
    cell = "";
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === "\n") line += 1;
    if (inQuotes) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') cell += text[++i];
      else inQuotes = false;
    } else if (char === '"' && cell === "") inQuotes = true;
    else if (char === separator) {
      cells.push(cell);
      cell = "";
    } else if (char === "\n") {
      endRecord();
      start = line;
    } else if (char !== "\r" || text[i + 1] !== "\n") cell += char;
  }
  endRecord();
  return records;
}

function readDay(text: string): string | null {
  const local = text.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  const day = local ? `${local[3]}-${local[2]}-${local[1]}` : text;
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && isRealDay(day) ? day : null;
}

// Null when the first line has no columns "date" and "amount".
export function readImport(text: string, defaultCurrency: Currency): ImportFile | null {
  const content = text.startsWith(BOM) ? text.slice(1) : text;
  const header = content.split("\n", 1)[0]!;
  const count = (separator: string) => header.split(separator).length;
  const separator = [",", ";", "\t"].reduce((best, next) => (count(next) > count(best) ? next : best));

  const [names, ...records] = parseCells(content, separator);
  const columns = names?.cells.map((name) => name.trim().toLowerCase()) ?? [];
  const indexOf = (...options: string[]) => columns.findIndex((name) => options.includes(name));
  const at = {
    day: indexOf("date"), amount: indexOf("amount"), currency: indexOf("currency"),
    category: indexOf("category"), note: indexOf("comment", "note"),
  };
  if (at.day === -1 || at.amount === -1) return null;

  const file: ImportFile = { rows: [], errors: [] };
  for (const { line, cells } of records) {
    const cell = (index: number) => cells[index] ?? "";
    const code = cell(at.currency).trim().toUpperCase() || defaultCurrency;
    const currency = CURRENCY_CODES.find((known) => known === code);
    const day = readDay(cell(at.day).trim());
    const amount = currency ? readAmount(cell(at.amount), currency) : null;
    const note = unguard(cell(at.note));

    if (!day) file.errors.push({ line, message: "Wrong date" });
    else if (!currency) file.errors.push({ line, message: "Unknown currency" });
    else if (!amount) file.errors.push({ line, message: "Wrong amount" });
    else if (note.length > MAX_NOTE) file.errors.push({ line, message: `The comment is longer than ${MAX_NOTE} characters` });
    else file.rows.push({ line, day, amount, currency, category: unguard(cell(at.category)).trim(), note });
  }
  return file;
}
