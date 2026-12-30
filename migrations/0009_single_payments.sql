-- "once" is a single payment. "gone" and "off" are lists of days: payments moved away from the rhythm,
-- and payments that take no money from the budgets.
CREATE TABLE schedules_new (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  INTEGER NOT NULL DEFAULT 1,
  name     TEXT    NOT NULL,
  category TEXT    NOT NULL,
  amount   INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT    NOT NULL,
  every    TEXT    NOT NULL CHECK (every IN ('once', 'week', 'month', 'year')),
  start    TEXT    NOT NULL,
  next     TEXT    NOT NULL,
  gone     TEXT    NOT NULL DEFAULT '[]',
  off      TEXT    NOT NULL DEFAULT '[]'
);
INSERT INTO schedules_new (id, user_id, name, category, amount, currency, every, start, next)
  SELECT id, user_id, name, category, amount, currency, every, start, next FROM schedules;
DROP TABLE schedules;
ALTER TABLE schedules_new RENAME TO schedules;
