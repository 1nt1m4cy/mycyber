-- Richer content fields, server-side sessions and rate limiting.
ALTER TABLE certs ADD COLUMN category TEXT NOT NULL DEFAULT 'other';
ALTER TABLE certs ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE certs ADD COLUMN credential_id TEXT NOT NULL DEFAULT '';
ALTER TABLE certs ADD COLUMN verify_url TEXT NOT NULL DEFAULT '';
ALTER TABLE certs ADD COLUMN thumb_url TEXT NOT NULL DEFAULT '';
ALTER TABLE certs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

ALTER TABLE projects ADD COLUMN year TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN body TEXT NOT NULL DEFAULT '';

ALTER TABLE posts ADD COLUMN external_url TEXT NOT NULL DEFAULT '';

ALTER TABLE messages ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE messages ADD COLUMN topic TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  client TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug);
CREATE INDEX IF NOT EXISTS idx_posts_published_date ON posts(published, post_date);
CREATE INDEX IF NOT EXISTS idx_certs_order ON certs(sort_order, cert_date);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);
