-- Repeating payments. "start" sets the rhythm, "next" is the first payment not handled yet.
CREATE TABLE schedules (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT    NOT NULL,
  category TEXT    NOT NULL,
  amount   INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT    NOT NULL,
  every    TEXT    NOT NULL CHECK (every IN ('week', 'month', 'year')),
  start    TEXT    NOT NULL,
  next     TEXT    NOT NULL
);
