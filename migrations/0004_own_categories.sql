-- Categories added by the owner. AUTOINCREMENT: the id of a removed one is never used again.
CREATE TABLE categories (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);
