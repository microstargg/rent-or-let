-- Data protection (2026-12): tag data protection complaints, which have a legal
-- 30-day acknowledgement duty under the Data (Use and Access) Act 2025.
ALTER TABLE complaints ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general';
