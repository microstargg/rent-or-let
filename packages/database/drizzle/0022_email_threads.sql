-- Two-way email: reply addresses for repairs/jobs and a log of every email in and out.
CREATE TABLE IF NOT EXISTS email_reply_tokens (
  token text PRIMARY KEY,
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  work_order_id uuid REFERENCES work_orders(id) ON DELETE CASCADE,
  party_type text NOT NULL,
  party_id uuid,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_reply_tokens_ticket ON email_reply_tokens(ticket_id);
CREATE TABLE IF NOT EXISTS email_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid REFERENCES branches(id),
  direction text NOT NULL,
  status text NOT NULL,
  party_type text,
  party_id uuid,
  from_email text,
  to_email text NOT NULL,
  subject text NOT NULL,
  body_text text,
  property_id uuid REFERENCES properties(id) ON DELETE SET NULL,
  ticket_id uuid REFERENCES tickets(id) ON DELETE SET NULL,
  work_order_id uuid REFERENCES work_orders(id) ON DELETE SET NULL,
  provider_id text,
  error text,
  meta jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_messages_property ON email_messages(property_id, created_at);
CREATE INDEX IF NOT EXISTS idx_email_messages_ticket ON email_messages(ticket_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS email_messages_provider ON email_messages(agency_id, direction, provider_id);
