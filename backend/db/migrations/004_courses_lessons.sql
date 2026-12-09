CREATE TABLE courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools (id),
  teacher_id uuid NOT NULL,
  teacher_role text GENERATED ALWAYS AS ('teacher'::text) STORED,
  draft_title text NOT NULL CHECK (btrim(draft_title) <> ''),
  draft_sections jsonb NOT NULL DEFAULT '[]',
  published_title text,
  published_sections jsonb,
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  archived_at timestamptz,
  UNIQUE (school_id, id),
  FOREIGN KEY (school_id, teacher_id, teacher_role) REFERENCES school_memberships (school_id, user_id, role),
  CHECK (
    (version = 0 AND published_title IS NULL AND published_sections IS NULL)
    OR (version > 0 AND published_title IS NOT NULL AND published_sections IS NOT NULL)
  )
);
CREATE INDEX courses_school_teacher ON courses (school_id, teacher_id);

CREATE TABLE course_sections (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  course_id uuid NOT NULL,
  UNIQUE (school_id, course_id, id),
  FOREIGN KEY (school_id, course_id) REFERENCES courses (school_id, id)
);

CREATE TABLE lessons (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  course_id uuid NOT NULL,
  FOREIGN KEY (school_id, course_id) REFERENCES courses (school_id, id),
  UNIQUE (school_id, course_id, id)
);

CREATE TABLE course_classes (
  school_id uuid NOT NULL,
  course_id uuid NOT NULL,
  class_id uuid NOT NULL,
  stage text NOT NULL CHECK (stage IN ('draft', 'published')),
  PRIMARY KEY (school_id, course_id, stage, class_id),
  FOREIGN KEY (school_id, course_id) REFERENCES courses (school_id, id),
  FOREIGN KEY (school_id, class_id) REFERENCES classes (school_id, id)
);
CREATE INDEX course_classes_by_class ON course_classes (school_id, class_id, stage);
