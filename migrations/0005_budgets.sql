-- Monthly limits. The category is an id, or 'total' for all expenses together.
CREATE TABLE budgets (
  category TEXT    PRIMARY KEY,
  amount   INTEGER NOT NULL CHECK (amount > 0),
  currency TEXT    NOT NULL
);
