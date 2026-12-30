-- A limit works from its month until the next row of the same category. Without an amount the budget ends there.
-- The limits saved so far get a month long ago, so nothing changes for them.
CREATE TABLE budgets_new (
  user_id  INTEGER NOT NULL DEFAULT 1,
  category TEXT    NOT NULL,
  month    TEXT    NOT NULL,
  amount   INTEGER CHECK (amount > 0),
  currency TEXT    NOT NULL,
  PRIMARY KEY (user_id, category, month)
);
INSERT INTO budgets_new (user_id, category, month, amount, currency)
  SELECT user_id, category, '2000-01', amount, currency FROM budgets;
DROP TABLE budgets;
ALTER TABLE budgets_new RENAME TO budgets;
