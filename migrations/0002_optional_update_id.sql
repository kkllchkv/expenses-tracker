-- Records added through the API have no Telegram update, so update_id becomes optional.
-- SQLite cannot drop NOT NULL, so the table is rebuilt with the same rows and ids.
CREATE TABLE expenses_new (
  id        INTEGER PRIMARY KEY,
  update_id INTEGER UNIQUE,
  day       TEXT    NOT NULL,
  amount    INTEGER NOT NULL,
  category  TEXT    NOT NULL,
  note      TEXT    NOT NULL DEFAULT '',
  currency  TEXT    NOT NULL DEFAULT 'VND'
);
INSERT INTO expenses_new (id, update_id, day, amount, category, note, currency)
  SELECT id, update_id, day, amount, category, note, currency FROM expenses;
DROP TABLE expenses;
ALTER TABLE expenses_new RENAME TO expenses;
CREATE INDEX expenses_day ON expenses (day);
