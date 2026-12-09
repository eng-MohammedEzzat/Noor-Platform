CREATE TABLE personal_boards (
 id uuid PRIMARY KEY, school_id uuid NOT NULL, user_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision > 0), elements jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (school_id,user_id) REFERENCES school_memberships(school_id,user_id)
);
CREATE INDEX personal_boards_owner ON personal_boards(school_id,user_id);
CREATE TABLE board_snapshots (
 id uuid PRIMARY KEY, resource_id uuid NOT NULL UNIQUE, school_id uuid NOT NULL,
 user_id uuid NOT NULL, document jsonb NOT NULL, image text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (school_id,user_id) REFERENCES school_memberships(school_id,user_id)
);
ALTER TABLE assignments ADD COLUMN allow_board boolean NOT NULL DEFAULT false;
ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_check;
ALTER TABLE assignments ADD CONSTRAINT assignments_formats CHECK (allow_text OR allow_files OR allow_board);
ALTER TABLE assignment_drafts ADD COLUMN board_snapshot_ids uuid[] NOT NULL DEFAULT '{}';
CREATE TABLE assignment_submission_boards (
 submission_id uuid NOT NULL REFERENCES assignment_submissions(id),
 snapshot_id uuid NOT NULL REFERENCES board_snapshots(id),
 PRIMARY KEY (submission_id,snapshot_id)
);
