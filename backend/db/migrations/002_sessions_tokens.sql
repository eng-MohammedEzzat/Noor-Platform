ALTER TABLE accounts ADD COLUMN email_verified_at timestamptz;

CREATE TABLE account_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX account_sessions_user ON account_sessions (user_id);
CREATE INDEX account_sessions_expiry ON account_sessions (expires_at);

CREATE TABLE account_email_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify', 'reset')),
  expires_at timestamptz NOT NULL
);
CREATE INDEX account_email_tokens_user ON account_email_tokens (user_id, purpose);
