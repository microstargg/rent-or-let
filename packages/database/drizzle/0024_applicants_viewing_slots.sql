ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS criteria jsonb;
CREATE TABLE IF NOT EXISTS viewing_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  capacity integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_viewing_slots_property ON viewing_slots(property_id, starts_at);
