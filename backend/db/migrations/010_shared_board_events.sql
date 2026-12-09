CREATE TABLE shared_boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL,
  course_id uuid NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  epoch integer NOT NULL DEFAULT 0 CHECK (epoch >= 0),
  sequence integer NOT NULL DEFAULT 0 CHECK (sequence >= 0),
  elements jsonb NOT NULL DEFAULT '[]',
  FOREIGN KEY (school_id,course_id) REFERENCES courses(school_id,id),
  UNIQUE (school_id,id)
);
CREATE TABLE shared_board_editors (
  board_id uuid NOT NULL,
  school_id uuid NOT NULL,
  user_id uuid NOT NULL,
  can_edit boolean NOT NULL DEFAULT false,
  PRIMARY KEY (board_id,user_id),
  FOREIGN KEY (school_id,board_id) REFERENCES shared_boards(school_id,id),
  FOREIGN KEY (school_id,user_id) REFERENCES school_memberships(school_id,user_id)
);
CREATE TABLE shared_board_events (
  board_id uuid NOT NULL REFERENCES shared_boards(id),
  operation_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES accounts(id),
  sequence integer NOT NULL CHECK(sequence > 0),
  epoch integer NOT NULL CHECK(epoch >= 0),
  operation jsonb NOT NULL,
  undone boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(board_id,operation_id),
  UNIQUE(board_id,sequence)
);
CREATE INDEX shared_boards_school_course ON shared_boards(school_id,course_id);
