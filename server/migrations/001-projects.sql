CREATE TABLE IF NOT EXISTS cavalry_schema (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS cavalry_projects (
 owner text NOT NULL, id uuid NOT NULL, revision uuid NOT NULL, document jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner,id)
);
CREATE TABLE IF NOT EXISTS cavalry_project_history (
 owner text NOT NULL, project_id uuid NOT NULL, revision uuid NOT NULL, document jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner,project_id,revision),
 FOREIGN KEY(owner,project_id) REFERENCES cavalry_projects(owner,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS cavalry_assets (
 owner text NOT NULL, project_id uuid NOT NULL, id uuid NOT NULL, name text NOT NULL,
 media_type text NOT NULL, size bigint NOT NULL CHECK(size>0 AND size<=250000000), sha256 text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner,project_id,id)
);
CREATE TABLE IF NOT EXISTS cavalry_jobs (
 owner text NOT NULL, id uuid PRIMARY KEY, project_id uuid NOT NULL, revision uuid NOT NULL,
 request_key text NOT NULL, format text NOT NULL, status text NOT NULL, progress integer NOT NULL DEFAULT 0,
 error text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner,request_key)
);
INSERT INTO cavalry_schema(version) VALUES(1) ON CONFLICT DO NOTHING;
