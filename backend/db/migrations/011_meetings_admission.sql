CREATE TABLE meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL,
  course_id uuid NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  starts_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','started','ended')),
  room text NOT NULL UNIQUE,
  capacity integer NOT NULL CHECK (capacity BETWEEN 2 AND 100),
  FOREIGN KEY (school_id,course_id) REFERENCES courses(school_id,id),
  UNIQUE(id,school_id)
);
CREATE INDEX meetings_course ON meetings(school_id,course_id,starts_at);
CREATE TABLE meeting_participants (
  meeting_id uuid NOT NULL,
  school_id uuid NOT NULL,
  user_id uuid NOT NULL,
  identity uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','admitted','denied','removed')),
  session_hash text,
  issued_at timestamptz,
  revoked_at timestamptz,
  provider_revoked_at timestamptz,
  PRIMARY KEY (meeting_id,user_id),
  FOREIGN KEY (meeting_id,school_id) REFERENCES meetings(id,school_id),
  FOREIGN KEY (school_id,user_id) REFERENCES school_memberships(school_id,user_id)
);
