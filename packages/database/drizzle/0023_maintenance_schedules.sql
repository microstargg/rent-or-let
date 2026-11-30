-- Contractor insurance and trade registrations, and repeating maintenance / inspection schedules.
ALTER TABLE contractors ADD COLUMN IF NOT EXISTS accreditations jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS maintenance_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'job',
  title text NOT NULL,
  category text,
  every_months integer NOT NULL DEFAULT 12,
  compliance_type text,
  next_due date,
  lead_days integer NOT NULL DEFAULT 14,
  contractor_id uuid REFERENCES contractors(id) ON DELETE SET NULL,
  assignee_staff_id text,
  notes text,
  active boolean NOT NULL DEFAULT true,
  last_cycle_due date,
  last_created_at timestamptz,
  last_ticket_id uuid,
  last_inspection_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_maintenance_schedules_property ON maintenance_schedules(property_id);
