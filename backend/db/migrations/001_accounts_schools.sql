CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  password_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accounts_email_unique ON accounts (lower(email));

CREATE TABLE schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  timezone text NOT NULL DEFAULT 'UTC',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE school_memberships (
  school_id uuid NOT NULL REFERENCES schools (id),
  user_id uuid NOT NULL REFERENCES accounts (id),
  role text NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  PRIMARY KEY (school_id, user_id),
  UNIQUE (school_id, user_id, role)
);

CREATE TABLE classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools (id),
  name text NOT NULL CHECK (btrim(name) <> ''),
  UNIQUE (school_id, id)
);

CREATE TABLE class_students (
  school_id uuid NOT NULL,
  class_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text GENERATED ALWAYS AS ('student'::text) STORED,
  PRIMARY KEY (school_id, class_id, user_id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes (school_id, id),
  FOREIGN KEY (school_id, user_id, role) REFERENCES school_memberships (school_id, user_id, role)
);

CREATE TABLE class_teachers (
  school_id uuid NOT NULL,
  class_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text GENERATED ALWAYS AS ('teacher'::text) STORED,
  PRIMARY KEY (school_id, class_id, user_id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes (school_id, id),
  FOREIGN KEY (school_id, user_id, role) REFERENCES school_memberships (school_id, user_id, role)
);
