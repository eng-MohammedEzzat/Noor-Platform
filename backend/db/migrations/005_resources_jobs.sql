CREATE TABLE lesson_resources (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  course_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('document', 'video')),
  FOREIGN KEY (school_id, course_id, lesson_id) REFERENCES lessons (school_id, course_id, id)
);
CREATE INDEX lesson_resources_course ON lesson_resources (school_id, course_id, lesson_id);

CREATE TABLE resource_versions (
  resource_id uuid NOT NULL REFERENCES lesson_resources (id),
  version integer NOT NULL CHECK (version > 0),
  name text NOT NULL,
  mime text NOT NULL,
  bytes integer NOT NULL CHECK (bytes > 0),
  storage_key uuid NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('processing', 'ready', 'failed')),
  PRIMARY KEY (resource_id, version)
);
CREATE UNIQUE INDEX resource_one_pending ON resource_versions (resource_id) WHERE status = 'processing';

CREATE TABLE video_renditions (
  id uuid PRIMARY KEY,
  resource_id uuid NOT NULL,
  version integer NOT NULL,
  storage_key uuid NOT NULL UNIQUE,
  bytes integer NOT NULL CHECK (bytes > 0),
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  UNIQUE (resource_id, version),
  FOREIGN KEY (resource_id, version) REFERENCES resource_versions (resource_id, version)
);

CREATE TABLE resource_video_jobs (
  resource_id uuid NOT NULL,
  version integer NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  claim_id uuid,
  output_key uuid,
  PRIMARY KEY (resource_id, version),
  FOREIGN KEY (resource_id, version) REFERENCES resource_versions (resource_id, version)
);
CREATE INDEX resource_jobs_available ON resource_video_jobs (available_at) WHERE status IN ('queued', 'running');
