-- Session.id now holds the SHA-256 of the cookie token. Old rows stored the
-- token itself, so drop them: everyone logs in once more.
DELETE FROM "Session";
