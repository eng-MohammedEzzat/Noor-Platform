-- CreateTable
CREATE TABLE "lesson_completions" (
    "school_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(6) NOT NULL,
    "version" INTEGER NOT NULL,

    CONSTRAINT "lesson_completions_pkey" PRIMARY KEY ("school_id","course_id","lesson_id","user_id")
);

-- CreateIndex
CREATE INDEX "lesson_completions_school_id_course_id_user_id_idx" ON "lesson_completions"("school_id", "course_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_completions_user_id_event_id_key" ON "lesson_completions"("user_id", "event_id");

-- AddForeignKey
ALTER TABLE "lesson_completions" ADD CONSTRAINT "lesson_completions_school_id_course_id_fkey" FOREIGN KEY ("school_id", "course_id") REFERENCES "courses"("school_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "lesson_completions" ADD CONSTRAINT "lesson_completions_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "school_memberships"("school_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;
