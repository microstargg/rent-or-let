-- Security hardening (2026-12): one-time staff invite links and simple rate limits.
ALTER TABLE IF EXISTS staff_invites ADD COLUMN IF NOT EXISTS token text;
ALTER TABLE IF EXISTS staff_invites ADD COLUMN IF NOT EXISTS expires_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS staff_invites_token ON staff_invites(token);
-- Old invites had no link; they can't be accepted any more and should be sent again.
DELETE FROM staff_invites WHERE token IS NULL;
CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
);
