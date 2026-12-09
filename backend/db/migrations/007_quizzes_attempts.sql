-- CreateTable
CREATE TABLE "quizzes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "opens_at" TIMESTAMPTZ(6),
    "closes_at" TIMESTAMPTZ(6),
    "time_limit_minutes" INTEGER,
    "attempt_limit" INTEGER NOT NULL DEFAULT 1,
    "questions" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quizzes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "quiz_id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "request_key" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "deadline" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),
    "answers" JSONB NOT NULL DEFAULT '{}',
    "marks" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "quizzes_school_id_course_id_created_at_idx" ON "quizzes"("school_id", "course_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "quizzes_id_school_id_key" ON "quizzes"("id", "school_id");

-- CreateIndex
CREATE INDEX "quiz_attempts_quiz_id_deadline_idx" ON "quiz_attempts"("quiz_id", "deadline");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_attempts_quiz_id_user_id_request_key_key" ON "quiz_attempts"("quiz_id", "user_id", "request_key");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_attempts_quiz_id_user_id_number_key" ON "quiz_attempts"("quiz_id", "user_id", "number");

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_school_id_course_id_fkey" FOREIGN KEY ("school_id", "course_id") REFERENCES "courses"("school_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quiz_id_school_id_fkey" FOREIGN KEY ("quiz_id", "school_id") REFERENCES "quizzes"("id", "school_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_school_id_user_id_fkey" FOREIGN KEY ("school_id", "user_id") REFERENCES "school_memberships"("school_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;
