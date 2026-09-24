CREATE TABLE IF NOT EXISTS cavalry_central_imports (
 owner text NOT NULL, id uuid NOT NULL, imported_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner,id)
);
INSERT INTO cavalry_schema(version) VALUES(2) ON CONFLICT DO NOTHING;
