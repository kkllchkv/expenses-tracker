import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readImport, writeExport, type CsvRecord } from "../src/csv.ts";

const read = (text: string) => {
  const file = readImport(text, "VND");
  assert.ok(file);
  return file;
};
const record = (changes: Partial<CsvRecord> = {}): CsvRecord => ({
  day: "2026-12-27", amount: 50_000, currency: "VND", category: "Drinks", note: "coffee", ...changes,
});

describe("REQ-CSV-001 export", () => {
  it("writes the header, whole units and a byte order mark", () => {
    assert.equal(
      writeExport([record(), record({ amount: 450, currency: "USD", note: "" })]),
      "\uFEFFdate,amount,currency,category,comment\r\n2026-12-27,50000,VND,Drinks,coffee\r\n2026-12-27,4.50,USD,Drinks,\r\n",
    );
  });

  it("reads back everything it writes", () => {
    const notes = [
      "", "a,b", 'say "hi"', "two\nlines", "; tab\t", " spaces ", "=1+1", "-5", "+7", "@me", "'=x", "''-y", "'quoted'", "\u043a\u043e\u0444\u0435",
    ];
    const records = notes.map((note, i) => record({ note, amount: i + 1, category: "Home, sweet" }));
    const { rows, errors } = read(writeExport(records));
    assert.deepEqual(errors, []);
    assert.deepEqual(rows.map(({ line: _, ...rest }) => rest), records);
  });

  it("does not let a spreadsheet run a comment", () => {
    assert.match(writeExport([record({ note: "=HYPERLINK(1)" })]), /,'=HYPERLINK\(1\)\r\n$/);
  });
});

describe("REQ-CSV-002 file", () => {
  const same = [{ line: 2, ...record() }];

  for (const [name, text] of [
    ["commas", "date,amount,currency,category,comment\n2026-12-27,50000,VND,Drinks,coffee"],
    ["semicolons and CRLF", "date;amount;currency;category;comment\r\n27.12.2026;50000;vnd;Drinks;coffee\r\n"],
    ["tabs, another order and case", "Note\tAMOUNT\tDate\tcategory\ncoffee\t50k\t2026-12-27\tDrinks"],
    ["quotes and extra columns", '\uFEFF"date","id","amount","category","comment"\n"2026-12-27","9","50,000","Drinks","coffee"'],
  ] as const) {
    it(`reads ${name}`, () => assert.deepEqual(read(text), { rows: same, errors: [] }));
  }

  it("fills in what is missing", () => {
    assert.deepEqual(read("date,amount\n2026-12-27,5").rows, [{ line: 2, ...record({ amount: 5, category: "", note: "" }) }]);
  });

  it("reports wrong lines by their number in the file", () => {
    const { rows, errors } = read(
      'date,amount,currency,comment\n2026-12-27,1,VND,"two\nlines"\n\n2026-02-30,1,VND,\n2026-12-27,abc,VND,\n2026-12-27,-5,VND,\n2026-12-27,1,GBP,\n2026-12-27,1,VND,' + "x".repeat(501) + "\n27/12/2026,1,VND,",
    );
    assert.deepEqual(rows.map((row) => row.line), [2]);
    assert.deepEqual(errors, [
      { line: 5, message: "Wrong date" },
      { line: 6, message: "Wrong amount" },
      { line: 7, message: "Wrong amount" },
      { line: 8, message: "Unknown currency" },
      { line: 9, message: "The comment is longer than 500 characters" },
      { line: 10, message: "Wrong date" },
    ]);
  });

  for (const [name, text] of [["an empty file", ""], ["no amount column", "date,sum\n2026-12-27,5"], ["a picture", "\x89PNG\n\x00"]] as const) {
    it(`does not accept ${name}`, () => assert.equal(readImport(text, "VND"), null));
  }
});
