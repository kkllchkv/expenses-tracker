-- Accounts. Everything saved so far belongs to the owner, account 1, who has no email yet.
-- DEFAULT 1 also keeps the workers that are not deployed yet saving to the owner.
CREATE TABLE users (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  email    TEXT UNIQUE,
  password TEXT
);
INSERT INTO users (id) VALUES (1);

-- The token itself is not stored, only its hash. Times are unix seconds.
CREATE TABLE sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Failed sign-ins and new accounts, to limit their number.
CREATE TABLE attempts (
  key TEXT    NOT NULL,
  at  INTEGER NOT NULL
);
CREATE INDEX attempts_key ON attempts (key, at);

ALTER TABLE expenses ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;
DROP INDEX expenses_day;
CREATE INDEX expenses_user_day ON expenses (user_id, day);

ALTER TABLE schedules ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1;

-- Names and budgets are unique inside one account now, so these tables are rebuilt.
CREATE TABLE categories_new (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  name    TEXT    NOT NULL,
  user_id INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_id, name)
);
INSERT INTO categories_new (id, name) SELECT id, name FROM categories;
DROP TABLE categories;
ALTER TABLE categories_new RENAME TO categories;

CREATE TABLE budgets_new (
  user_id  INTEGER NOT NULL DEFAULT 1,
  category TEXT    NOT NULL,
  amount   INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT    NOT NULL,
  PRIMARY KEY (user_id, category)
);
INSERT INTO budgets_new (category, amount, currency) SELECT category, amount, currency FROM budgets;
DROP TABLE budgets;
ALTER TABLE budgets_new RENAME TO budgets;
