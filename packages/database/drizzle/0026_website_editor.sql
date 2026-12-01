-- Website editor (paid add-on). Switch on per agency with:
--   UPDATE agencies SET website_editor_enabled = true WHERE slug = '<slug>';
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS website_editor_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS website_content (
  agency_id text PRIMARY KEY REFERENCES agencies(slug),
  draft jsonb,
  published jsonb,
  published_at timestamptz,
  published_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);
CREATE TABLE IF NOT EXISTS website_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  content jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by text
);
CREATE INDEX IF NOT EXISTS idx_website_versions_agency ON website_versions(agency_id, published_at);
ALTER TABLE tenant_applications ADD COLUMN IF NOT EXISTS custom_answers jsonb NOT NULL DEFAULT '[]'::jsonb;
