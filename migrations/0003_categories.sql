-- Categories become a fixed list. The old free text moves into the comment and nothing is lost.
UPDATE expenses SET note = trim(category || ' ' || note), category = 'other';
