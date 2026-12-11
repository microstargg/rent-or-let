-- Staff access (2026-12): per-person access to locked areas such as Finance.
-- {} means full access; an area set to false is locked for that person. Admins always
-- have every area. Invites carry the same choice into the staff row when accepted.
ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS access jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE IF EXISTS staff_invites ADD COLUMN IF NOT EXISTS access jsonb NOT NULL DEFAULT '{}'::jsonb;
