-- The table of the first bot version. Does nothing where it already exists.
CREATE TABLE IF NOT EXISTS expenses (
  id        INTEGER PRIMARY KEY,
  update_id INTEGER NOT NULL UNIQUE,
  day       TEXT    NOT NULL,
  amount    INTEGER NOT NULL,
  category  TEXT    NOT NULL,
  note      TEXT    NOT NULL DEFAULT '',
  currency  TEXT    NOT NULL DEFAULT 'VND'
);
