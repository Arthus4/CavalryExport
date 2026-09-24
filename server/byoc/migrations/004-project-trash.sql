ALTER TABLE cavalry_projects ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
INSERT INTO cavalry_schema(version) VALUES(4) ON CONFLICT DO NOTHING;
