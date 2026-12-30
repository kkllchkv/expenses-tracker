-- One token takes the limit off one account. The token itself is not stored, only its hash.
-- Without a user it is not used yet.
CREATE TABLE access_tokens (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER UNIQUE
);
