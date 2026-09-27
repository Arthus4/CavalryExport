ALTER TABLE cavalry_jobs ADD COLUMN IF NOT EXISTS project_name text;
ALTER TABLE cavalry_assets ADD COLUMN IF NOT EXISTS project_name text;
UPDATE cavalry_jobs j SET project_name=p.document->>'name' FROM cavalry_projects p
WHERE j.owner=p.owner AND j.project_id=p.id AND j.project_name IS NULL;
UPDATE cavalry_assets a SET project_name=p.document->>'name' FROM cavalry_projects p
WHERE a.owner=p.owner AND a.project_id=p.id AND a.project_name IS NULL;
INSERT INTO cavalry_schema(version) VALUES(3) ON CONFLICT DO NOTHING;
