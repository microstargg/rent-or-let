CREATE TABLE IF NOT EXISTS refurb_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  title text NOT NULL,
  scope text,
  budget numeric(12, 2),
  status text NOT NULL DEFAULT 'planning',
  pay_from_fund boolean NOT NULL DEFAULT false,
  target_date date,
  landlord_decision jsonb,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_refurb_projects_property ON refurb_projects(property_id);
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS refurb_project_id uuid;
CREATE INDEX IF NOT EXISTS idx_tickets_refurb ON tickets(refurb_project_id);
