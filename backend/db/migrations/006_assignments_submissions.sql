-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "max_points" INTEGER NOT NULL,
    "due_at" TIMESTAMPTZ(6),
    "allow_text" BOOLEAN NOT NULL,
    "allow_files" BOOLEAN NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_drafts" (
    "assignment_id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "attachment_ids" UUID[],

    CONSTRAINT "assignment_drafts_pkey" PRIMARY KEY ("assignment_id","user_id")
);

-- CreateTable
CREATE TABLE "assignment_submissions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "request_key" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "late" BOOLEAN NOT NULL,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL,
    "points" INTEGER,
    "feedback" TEXT,

    CONSTRAINT "assignment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_attachments" (
    "id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,

    CONSTRAINT "assignment_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_submission_files" (
    "submission_id" UUID NOT NULL,
    "attachment_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "assignment_submission_files_pkey" PRIMARY KEY ("submission_id","attachment_id")
);

-- CreateTable
CREATE TABLE "assignment_grade_events" (
    "id" BIGSERIAL NOT NULL,
    "submission_id" UUID NOT NULL,
    "teacher_id" UUID NOT NULL,
    "previous_points" INTEGER,
    "previous_feedback" TEXT,
    "points" INTEGER NOT NULL,
    "feedback" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_grade_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignments_school_id_course_id_created_at_idx" ON "assignments"("school_id", "course_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "assignments_id_school_id_key" ON "assignments"("id", "school_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_submissions_assignment_id_user_id_revision_key" ON "assignment_submissions"("assignment_id", "user_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_submissions_assignment_id_user_id_request_key_key" ON "assignment_submissions"("assignment_id", "user_id", "request_key");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_submissions_id_assignment_id_user_id_key" ON "assignment_submissions"("id", "assignment_id", "user_id");

-- CreateIndex
CREATE INDEX "assignment_attachments_assignment_id_user_id_idx" ON "assignment_attachments"("assignment_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignment_attachments_id_assignment_id_user_id_key" ON "assignment_attachments"("id", "assignment_id", "user_id");

-- CreateIndex
CREATE INDEX "assignment_grade_events_submission_id_id_idx" ON "assignment_grade_events"("submission_id", "id");

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_school_id_course_id_fkey" FOREIGN KEY ("school_id", "course_id") REFERENCES "courses"("school_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_drafts" ADD CONSTRAINT "assignment_drafts_assignment_id_school_id_fkey" FOREIGN KEY ("assignment_id", "school_id") REFERENCES "assignments"("id", "school_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_drafts" ADD CONSTRAINT "assignment_drafts_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "school_memberships"("school_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_assignment_id_school_id_fkey" FOREIGN KEY ("assignment_id", "school_id") REFERENCES "assignments"("id", "school_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "school_memberships"("school_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_attachments" ADD CONSTRAINT "assignment_attachments_assignment_id_school_id_fkey" FOREIGN KEY ("assignment_id", "school_id") REFERENCES "assignments"("id", "school_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_attachments" ADD CONSTRAINT "assignment_attachments_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "school_memberships"("school_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_submission_files" ADD CONSTRAINT "assignment_submission_files_submission_id_assignment_id_us_fkey" FOREIGN KEY ("submission_id", "assignment_id", "user_id") REFERENCES "assignment_submissions"("id", "assignment_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_submission_files" ADD CONSTRAINT "assignment_submission_files_attachment_id_assignment_id_us_fkey" FOREIGN KEY ("attachment_id", "assignment_id", "user_id") REFERENCES "assignment_attachments"("id", "assignment_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_grade_events" ADD CONSTRAINT "assignment_grade_events_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "assignment_submissions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assignment_grade_events" ADD CONSTRAINT "assignment_grade_events_teacher_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "accounts"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
