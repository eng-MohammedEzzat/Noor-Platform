CREATE TABLE platform_operators (
  user_id uuid PRIMARY KEY REFERENCES accounts (id)
);

CREATE TABLE school_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools (id),
  user_id uuid NOT NULL REFERENCES accounts (id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, user_id)
);
CREATE INDEX school_access_requests_user ON school_access_requests (user_id);

CREATE TABLE teacher_invitations (
  token_hash text PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES schools (id),
  email text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
CREATE INDEX teacher_invitations_recipient ON teacher_invitations (school_id, email);

CREATE TABLE school_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES schools (id),
  actor_id uuid NOT NULL REFERENCES accounts (id),
  action text NOT NULL,
  subject_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX school_audit_events_school ON school_audit_events (school_id, id);
CREATE INDEX school_memberships_user ON school_memberships (user_id);
CREATE INDEX class_students_user ON class_students (school_id, user_id);
CREATE INDEX class_teachers_user ON class_teachers (school_id, user_id);
