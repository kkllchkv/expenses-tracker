-- Запустить один раз на уже существующей базе. Все старые записи были в донгах.
ALTER TABLE expenses ADD COLUMN currency TEXT NOT NULL DEFAULT 'VND';
