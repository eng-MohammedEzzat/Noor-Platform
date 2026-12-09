# Distance Learning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a bilingual, mobile-first learning system for multiple schools, including offline lesson access, assessments, personal/shared whiteboards, and embedded live meetings.

**Architecture:** A React PWA consumes a modular Express API backed by PostgreSQL. Private object storage holds learning files, a worker prepares lesson videos, and LiveKit Cloud transports live media. School authorization applies to HTTP requests, real-time board connections, files, and meeting tokens.

**Tech Stack:** JavaScript, React with Vite, Express, PostgreSQL with Prisma Client and numbered schema migrations, Zod for boundary validation, IndexedDB, service workers with Workbox, Socket.IO for board events, LiveKit SDKs, Vitest, and Playwright. Database operations in application modules and workers use Prisma Client.

**Spec:** `docs/superpowers/specs/2026-11-30-distance-learning-design.md` (read alongside this plan).

**Status:** Planning requested by the user. Task 1 implements the local application foundation. Proposed defaults in the design remain reviewable; this plan does not claim that they have been individually approved.

## Global Constraints

- PostgreSQL, Express, React, and Node.js (PERN).
- Multiple schools, each with its own teachers, students, and classes.
- Students register themselves and request access to a school.
- Teachers create and publish their own courses.
- Live video meetings attended inside the application, using managed video infrastructure.
- Whiteboard work can be an assignment answer, but is optional and not appropriate for every assignment.
- Arabic and English interfaces, including right-to-left Arabic layouts.
- Phones are the primary devices; laptops are also supported.
- Offline browsing of downloaded courses and materials, and playback of downloaded videos.
- Provision none of these paid resources before the user chooses hosting and supplies account configuration.
- An initial milestone does not replace the full first-version scope.

## Review Focus

1. A stale page or open connection after membership suspension must not keep granting server access; test HTTP, file, board, and meeting paths (Tasks 3, 5, 11, 12).
2. Switching accounts on a shared phone must not expose another student's downloads or boards; test account partitions and logout cleanup (Tasks 9, 10).
3. Retrying requests after a network interruption must not duplicate submissions, quiz attempts, or progress; test idempotency and concurrent retries (Tasks 6, 7, 8).
4. A video that plays online may fail offline when the player seeks; test complete download plus byte-range playback after restart (Task 9).
5. Arabic text mixed with English identifiers and school-local deadlines must remain usable on narrow screens; test direction, overflow, keyboard access, and timezone display (Tasks 2, 13).

## Delivery sequence

| Milestone | Tasks | Working outcome |
|---|---|---|
| School foundation | 1–3 | Register, request a school, approve access, and assign a class |
| Teaching and learning | 4–5 | Publish a course and open private lesson resources/videos |
| Assessment | 6–8 | Submit work, take quizzes, receive grades, and track progress |
| Learning during outages | 9–10 | Reopen downloaded lessons/videos and personal boards offline |
| Live classroom | 11–12 | Share a controlled whiteboard and attend embedded meetings |
| Pilot release | 13–14 | Verify the complete bilingual system and deploy a measured pilot |

These milestones share account, school, and course interfaces, so use one ordered integration plan. Later milestones may become separate execution batches without changing the contracts below.

## File map

The project uses one repository with separate top-level folders. The React app belongs in `frontend/`. The Express API, SQL migrations, and video worker belong in `backend/`. Both sides use the API contracts in `packages/contracts/`. The source paths below describe the planned implementation.

```text
backend/src/app.js                     Express app construction, without listen side effects
backend/src/server.js                  HTTP/Socket.IO startup and shutdown
backend/src/db/                        Pool, transaction helper, migration runner
backend/src/modules/auth/              Registration, sessions, verification, recovery, invites
backend/src/modules/schools/           Membership approval, classes, school authorization
backend/src/modules/courses/           Course authoring, publishing, lesson manifests
backend/src/modules/resources/         Uploads, authorized delivery, video renditions
backend/src/modules/assignments/       Submission lifecycle and assignment grades
backend/src/modules/quizzes/           Question authoring, attempts, scoring
backend/src/modules/progress/          Lesson completion and score summaries
backend/src/modules/boards/            Personal board revisions and shared board authority
backend/src/modules/meetings/          Schedule, admission, moderation, provider adapter
backend/src/modules/operations/        Readiness, jobs, cleanup, audit access
frontend/src/app/                       Router, API client, session and school selection
frontend/src/i18n/                      en.json, ar.json, locale provider
frontend/src/features/                  auth, schools, courses, assignments, quizzes,
                                       progress, downloads, boards, meetings
frontend/src/offline/                   IndexedDB, download manager, service worker, media cache
backend/worker/src/                        Resource preparation and cleanup jobs
packages/contracts/src/                 Shared DTOs, Zod request schemas, board event types
backend/db/migrations/                         Numbered SQL migrations owned by the relevant task
tests/helpers/                         Two-school fixtures, database/app/browser setup
tests/integration/                     Real PostgreSQL/API/realtime contract tests
tests/e2e/                             Browser workflows and offline/RTL checks
docs/runbooks/                         Local setup, deployment, restore, pilot checks
```

Each module starts with focused `routes.js`, `service.js`, and `repository.js` files. Extract provider adapters and domain policies into named files as the tasks require. A shared directory is not permission to build a generic framework.

## Shared conventions

- IDs are UUID strings. JSON timestamps are ISO 8601 UTC strings; schools have an IANA timezone.
- `Actor = { userId: string }`; `SchoolScope = { userId: string; schoolId: string; role: 'admin' | 'teacher' | 'student' }`.
- Obtain actors from secure server sessions. `requireSchool(actor, schoolId)` resolves an active membership on the server, never from a trusted request body.
- Private API routes begin `/api/schools/:schoolId/`; return 404 for inaccessible private objects, 401 for unauthenticated requests, and 403 for a known school member lacking an allowed action.
- `ApiError = { code: string; messageKey: string; fieldErrors?: Record<string,string> }`. Browser translations resolve message keys.
- Every school-owned repository query takes `SchoolScope`; never infer school context from an object ID alone.
- Each test task follows red -> green -> focused review -> commit. Run unrelated suites again only at integration boundaries or when a change affects them.
- Root commands introduced in Task 1: `npm run dev`, `npm run build`, `npm run test -- <file>`, `npm run test:e2e -- <file>`, `npm run db:migrate`. The worker command is introduced in Task 5.
- Tests use a dedicated disposable PostgreSQL database, explicit fixtures and cleanup; never use deployment data. Unit tests use Vitest; integration tests exercise real constraints and transactions. Browser tests run the production PWA build where offline behavior matters.
- Commit only each task's named paths after checking the diff; do not stage unrelated user changes.

### Task 1: Runnable application and database foundation

**Files:** Create root `package.json`, `package-lock.json`, `vitest.config.js`, `playwright.config.js`, `.gitignore`, `.env.example`, `compose.yaml`; `backend/package.json`, `backend/src/{app,server}.js`, `backend/src/db/{pool,migrate,transaction}.js`, `frontend/{package.json,index.html,vite.config.js}`, `frontend/src/app/main.jsx`, `backend/db/migrations/001_accounts_schools.sql`, `tests/helpers/{database,fixtures}.js`, `tests/integration/foundation.test.js`, `docs/runbooks/local-development.md`.

**Interfaces:** Produce `createApp(deps: AppDeps): Express`, `withTransaction<T>(work: (client: PoolClient) => Promise<T>, pool: Pool): Promise<T>`, and shared `Actor`, `SchoolScope`, `ApiError`. `AppDeps` contains the pool, clock, and local storage adapter. Tasks 2 and 12 add the email and meeting provider adapters.

- [ ] **Step 1:** Establish workspace manifests and test runner, then write `starts_api_and_applies_migrations_twice`: `expect(health.status).toBe(200); expect(await migrationCount()).toBe(1)` after two migration runs. Add `rejects_cross_school_class_reference` against composite school foreign keys once the fixture is inserted.
- [ ] **Step 2:** Run `npm run test -- tests/integration/foundation.test.js`; expect missing app/migration behavior to fail, not an unavailable database. Document starting the test database first.
- [ ] **Step 3:** Implement the app shell, migration bookkeeping/transaction locking, account/school/membership/class tables, role constraints, and test fixtures. Set up local PostgreSQL and a private filesystem adapter for development. Choose an actively supported Node LTS compatible with tooling, record it, and lock installed dependency versions. Wire the named root scripts.
- [ ] **Step 4:** Run the focused test and `npm run build`; require passing output and a working browser shell.
- [ ] **Step 5:** Review named files and commit `chore: establish PERN application foundation`.

### Task 2: Bilingual account access and secure sessions

**Files:** Create `backend/src/modules/auth/{routes,service,repository,email}.js`, `backend/db/migrations/002_sessions_tokens.sql`, `frontend/src/app/router.jsx`, `frontend/src/app/api-client.js`, `frontend/src/features/auth/AccountPages.jsx`, `frontend/src/i18n/{provider.jsx,en.json,ar.json}`, `frontend/src/app/styles.css`, `tests/integration/auth.test.js`, `tests/e2e/accounts.spec.js`.

**Interfaces:** Consume Task 1's app/pool/clock. Produce `requireActor(req: Request): Promise<Actor>`, `register(input: RegisterInput): Promise<{userId:string}>`, and session endpoints `/api/auth/{register,login,logout,me,verify,forgot-password,reset-password}`. Email tokens are single-use; local email adapter exposes messages only in development.

- [ ] **Step 1:** Write `register_verify_login_logout` asserting a valid session resolves the actor and logout makes `/me` return 401. Write `used_reset_token_is_rejected`, `password_reset_revokes_sessions`, and `arabic_account_form_is_rtl` asserting `html[dir=rtl]`, labeled fields, and no horizontal overflow at 360px.
- [ ] **Step 2:** Run `npm run test -- tests/integration/auth.test.js` and `npm run test:e2e -- tests/e2e/accounts.spec.js`; expect missing behavior failures.
- [ ] **Step 3:** Implement password hashing, secure HttpOnly cookies, server-side sessions, CSRF protection on cookie-authenticated mutations, rate limits, neutral recovery responses, verification/recovery screens, translation switching, and keyboard-accessible forms. Production cookies require HTTPS; dev settings are explicit.
- [ ] **Step 4:** Repeat both commands; all specified assertions pass. Confirm no server secrets enter the web bundle.
- [ ] **Step 5:** Commit `feat: add bilingual accounts and secure sessions`.

### Task 3: School requests, administration, and class membership

**Files:** Create `backend/src/modules/schools/{routes,service,repository,authorization}.js`, `backend/src/modules/auth/invitations.js`, `backend/db/migrations/003_requests_invites_audit.sql`, `frontend/src/features/schools/{SchoolChooser,RequestsPage,ClassesPage}.jsx`, `tests/integration/school-access.test.js`, `tests/e2e/enrollment.spec.js`.

**Interfaces:** Produce `requireSchool(actor:Actor, schoolId:string): Promise<SchoolScope>`, `requireCourse(scope:SchoolScope, courseId:string, action:'read'|'teach'): Promise<CourseAccess>` (course relationship query completed in Task 4), `approveRequest(scope, requestId, classIds): Promise<void>`, and `suspendMembership(scope,membershipId): Promise<void>`. Public directory returns school ID/name only. Administrator request/class/invite endpoints are school-scoped.

- [ ] **Step 1:** Write `applicant_sees_status_not_roster`, `admin_approval_enables_only_assigned_class`, `teacher_invite_is_single_use`, and `suspension_denies_existing_session` with expected 200/403/404 results. Assert school A's administrator cannot modify school B and account-level roles cannot bypass membership.
- [ ] **Step 2:** Run `npm run test -- tests/integration/school-access.test.js`; expect authorization and workflow failures.
- [ ] **Step 3:** Implement operator-only school provisioning and initial-admin assignment, admin teacher invitations, student requests/decisions, class rosters, teacher-class assignments, active-school selector, and audit records. Protect operator provisioning with its own global permission; never allow public operator signup.
- [ ] **Step 4:** Run the focused test and `npm run test:e2e -- tests/e2e/enrollment.spec.js`; verify student registration through class assignment in two-school fixtures.
- [ ] **Step 5:** Commit `feat: add school enrollment and class administration`.

### Task 4: Teacher course authoring and student lesson access

**Files:** Create `backend/src/modules/courses/{routes,service,repository}.js`, `backend/db/migrations/004_courses_lessons.sql`, `packages/contracts/src/courses.js`, `frontend/src/features/courses/{CourseList,CourseEditor,LessonPage}.jsx`, `tests/integration/courses.test.js`, `tests/e2e/courses.spec.js`; complete `schools/authorization.js`.

**Interfaces:** Produce `publishCourse(scope:SchoolScope, courseId:string): Promise<{version:number}>` and `getCourseManifest(scope:SchoolScope, courseId:string): Promise<CourseManifest>`. Define `CourseManifest = {id:string; schoolId:string; version:number; title:string; sections:SectionDto[]; resources:ResourceDto[]}`; lessons have stable IDs and resource references. Authoring endpoints are teacher-only; published reads require assigned-class access.

- [ ] **Step 1:** Write `draft_hidden_from_student`, `teacher_publishes_to_assigned_classes`, `other_teacher_cannot_edit`, `publish_update_increments_version`, and `archive_preserves_existing_submissions`. Assert cross-school class-course references fail at API and database boundaries.
- [ ] **Step 2:** Run `npm run test -- tests/integration/courses.test.js`; expect failures for publishing/access policies.
- [ ] **Step 3:** Implement ordered sections/lessons, validated course text, draft preview, publish/update/archive, class assignment, student course navigation, and teacher dashboard. Treat authored rich text safely; do not execute user HTML.
- [ ] **Step 4:** Run the focused test and `npm run test:e2e -- tests/e2e/courses.spec.js`; verify author -> publish -> assigned student view.
- [ ] **Step 5:** Commit `feat: add course publishing and lesson navigation`.

### Task 5: Private materials and downloadable lesson videos

**Files:** Create `backend/src/modules/resources/{routes,service,repository}.js`, `backend/worker/src/{main,resource-jobs}.js`, `backend/db/migrations/005_resources_jobs.sql`, `packages/contracts/src/resources.js`, `frontend/src/features/courses/{ResourceUpload,VideoPlayer}.jsx`, `tests/integration/resources.test.js`, `tests/integration/video-jobs.test.js`.

**Interfaces:** Produce `ResourceDto = {id:string; version:number; name:string; mime:string; bytes:number; status:'processing'|'ready'|'failed'; renditions:VideoRendition[]}` and `VideoRendition = {id:string; bytes:number; width:number; height:number}`. `openResource(scope, resourceId, renditionId?): Promise<ResourceRead>` checks current course access. `StorageAdapter` exposes `put`, `open` with optional byte range, and `delete`; local and private object-storage implementations share the contract. Stable authenticated resource routes support GET, HEAD, and byte ranges.

- [ ] **Step 1:** Write `unauthorized_file_id_is_not_readable`, `suspension_blocks_resource_delivery`, `oversize_or_mismatched_file_rejected`, and `video_job_is_retry_safe`. Assert status stays processing until original validation and downloadable low-data MP4 preparation finish; failed work never appears ready.
- [ ] **Step 2:** Run `npm run test -- tests/integration/resources.test.js tests/integration/video-jobs.test.js`; require policy/job failures before implementation.
- [ ] **Step 3:** Implement streamed uploads with configured MIME/size limits, private delivery, immutable versions, and a durable PostgreSQL job queue with bounded retry and failed status. Run video conversion in a separate worker process with explicit CPU/time limits; produce a lower-data rendition and retain a playable source/rendition. Keep the previous ready version during replacement. Support PDF/image previews and external opening for other allowed documents.
- [ ] **Step 4:** Repeat focused tests; verify real short sample video conversion, playback, range responses, worker restart, and retry without duplicate ready records.
- [ ] **Step 5:** Commit `feat: add private resources and lesson video preparation`.

### Task 6: Assignments, submissions, and teacher grading

**Files:** Create `backend/src/modules/assignments/{routes,service,repository,policy}.js`, `backend/db/migrations/006_assignments_submissions.sql`, `packages/contracts/src/assignments.js`, `frontend/src/features/assignments/{AssignmentEditor,SubmissionPage,GradingPage}.jsx`, `tests/integration/assignments.test.js`.

**Interfaces:** Produce `submitAssignment(scope, assignmentId, input:SubmissionInput, requestKey:string): Promise<SubmissionDto>` and `gradeSubmission(scope, submissionId, input:{points:number; feedback:string}): Promise<void>`. `SubmissionInput` has text and owned attachment resource IDs; board snapshot IDs are enabled in Task 10. Allowed formats are assignment settings, not a global requirement.

- [ ] **Step 1:** Write `retry_returns_same_submission`, `late_submission_is_flagged`, `closed_assignment_rejects_submission`, `before_deadline_replacement_preserves_history`, and `grade_change_is_audited`. Assert awarded points cannot exceed maximum, another student's attachment cannot be reused, and another school's teacher cannot grade.
- [ ] **Step 2:** Run `npm run test -- tests/integration/assignments.test.js`; expect lifecycle/ownership failures.
- [ ] **Step 3:** Implement assignment authoring, due/close/reopen policies, draft versus submitted state, transactional idempotency, immutable submitted evidence, revisions, teacher points/feedback, and student results. Board format stays unavailable until Task 10. No offline submission queue.
- [ ] **Step 4:** Repeat focused tests; exercise teacher -> student -> teacher -> student through the UI against real fixtures.
- [ ] **Step 5:** Commit `feat: add assignment submission and grading`.

### Task 7: Online quizzes and recoverable timed attempts

**Files:** Create `backend/src/modules/quizzes/{routes,service,repository,scoring}.js`, `backend/db/migrations/007_quizzes_attempts.sql`, `packages/contracts/src/quizzes.js`, `frontend/src/features/quizzes/{QuizEditor,AttemptPage,QuizGradingPage}.jsx`, `tests/integration/quizzes.test.js`.

**Interfaces:** Produce `startAttempt(scope, quizId, requestKey): Promise<AttemptDto>`, `saveAnswer(scope, attemptId, input:AnswerInput): Promise<void>`, and `finishAttempt(scope, attemptId): Promise<AttemptResult>`. `AttemptDto` includes server timestamps/deadline and question DTOs without answer keys. `AttemptResult` distinguishes pending written grading from a final grade.

- [ ] **Step 1:** Write `concurrent_start_obeys_attempt_limit`, `reconnect_keeps_original_deadline`, `expired_attempt_rejects_late_answer`, `multiple_choice_requires_exact_set`, and `written_answer_waits_for_grading`. Assert time window boundaries using an injected clock, server-side scoring, and no answer-key leakage in attempt responses.
- [ ] **Step 2:** Run `npm run test -- tests/integration/quizzes.test.js`; expect policy/scoring failures.
- [ ] **Step 3:** Implement four question types, availability/time/attempt settings (default one attempt), transactional starts, saved answers, server-enforced deadlines, lazy/worker finalization after expiry, auto-scoring, manual written grading, and recovery UI. Explain online-only use and that timers continue during disconnection.
- [ ] **Step 4:** Repeat focused tests; verify interrupted/reloaded attempts and final scoring in the browser.
- [ ] **Step 5:** Commit `feat: add online quizzes and server-controlled attempts`.

### Task 8: Progress tracking and score summaries

**Files:** Create `backend/src/modules/progress/{routes,service,repository}.js`, `backend/db/migrations/008_lesson_progress.sql`, `packages/contracts/src/progress.js`, `frontend/src/features/progress/{StudentProgress,ClassProgress}.jsx`, `tests/integration/progress.test.js`.

**Interfaces:** Produce `markLessonComplete(scope, lessonId, eventId:string): Promise<void>` and `getCourseProgress(scope, courseId, studentId): Promise<CourseProgress>`. DTO separates completed/available lessons, graded earned/possible points, pending activities, and content version/as-of time.

- [ ] **Step 1:** Write `duplicate_completion_event_counts_once`, `pending_grade_is_not_zero`, `published_lesson_addition_changes_denominator`, and `zero_lessons_or_graded_points_returns_no_percentage`. Assert teachers see only taught course/class students and students only themselves.
- [ ] **Step 2:** Run `npm run test -- tests/integration/progress.test.js`; expect summary/access failures.
- [ ] **Step 3:** Implement explicit lesson completion and teacher/student views. Aggregate assignment and finalized quiz results without double-counting revisions/attempts; use the latest finalized permitted quiz attempt for the activity score, labeled in the UI. Do not infer learning from attendance, file opens, or video playback.
- [ ] **Step 4:** Repeat focused tests with exact counts and score fractions; inspect both dashboards with pending and graded work.
- [ ] **Step 5:** Commit `feat: add learning progress and grade summaries`.

### Task 9: Offline courses, materials, videos, and completion sync

**Files:** Create `frontend/src/offline/{database,downloads,media,session-partition,completion-queue,service-worker}.js`, `frontend/public/manifest.webmanifest`, `frontend/src/features/downloads/DownloadsPage.jsx`, `tests/e2e/offline-learning.spec.js`, `tests/integration/download-manifest.test.js`; modify course manifest/resource delivery and lesson UI from Tasks 4–5.

**Interfaces:** Produce `downloadCourse(input:{userId:string; schoolId:string; courseId:string; resourceIds:string[]}): Promise<void>`, `getOfflineManifest(userId,schoolId,courseId): Promise<CourseManifest|null>`, `clearAccountData(userId): Promise<void>`, and `queueCompletion(event:{id:string; schoolId:string; lessonId:string}): Promise<void>`. Namespace all caches/IndexedDB rows by account and school; expose only ready downloads.

- [ ] **Step 1:** Write `reopen_course_and_seek_video_offline` asserting a downloaded video advances to a requested timestamp after browser restart with network disabled. Add `account_b_cannot_open_account_a_download`, `logout_clears_local_account`, `failed_update_preserves_previous_version`, `evicted_file_is_reported_missing`, `quota_failure_is_recoverable`, and `revoked_membership_blocks_sync`.
- [ ] **Step 2:** Run `npm run test:e2e -- tests/e2e/offline-learning.spec.js`; expect missing offline behavior, using a production service worker rather than Vite dev mode.
- [ ] **Step 3:** Implement cached shell/routes, partitioned manifests, explicit resource selection/size display, download progress/retry/remove, complete-file validation, video byte-range serving, and atomic version replacement. Streaming a video online is not a complete offline download. Ask for persistence where supported, but handle eviction. Keep downloaded content usable offline after session expiry; require current authorization before network sync. On logout warn before clearing unsynced work, then clear the account. Reconcile revoked access and queue completion events idempotently on reconnect.
- [ ] **Step 4:** Repeat browser tests plus `npm run test -- tests/integration/download-manifest.test.js`; require actual offline file reads and playback, not only a visible cached page. Check WebKit and Chromium; document platform-specific limits.
- [ ] **Step 5:** Commit `feat: add offline learning downloads and reconnect sync`.

### Task 10: Personal whiteboard and optional assignment snapshots

**Files:** Create `packages/contracts/src/boards.js`, `backend/src/modules/boards/{routes,service,repository}.js`, `backend/db/migrations/009_boards_snapshots.sql`, `frontend/src/features/boards/{BoardCanvas,PersonalBoardPage}.jsx`, `frontend/src/features/boards/board-model.js`, `frontend/src/offline/board-store.js`, `tests/integration/personal-boards.test.js`, `tests/e2e/personal-boards.spec.js`; modify assignment answer validation/UI.

**Interfaces:** Define `BoardDocument = {id:string; revision:number; elements:BoardElement[]}` where elements have stable IDs, kind, geometry, and text/style fields. Produce `savePersonalBoard(scope, boardId, baseRevision:number, document:BoardDocument): Promise<{boardId:string; revision:number; conflictCopyId?:string}>` and `snapshotBoard(scope, boardId): Promise<{snapshotId:string; resourceId:string}>`.

- [ ] **Step 1:** Write `draw_reload_offline_preserves_work`, `stale_revision_creates_conflict_copy`, `shared_phone_board_partition`, and `submitted_snapshot_survives_later_edits`. Assert assignments reject board answers when disallowed, while text/file submission remains available when allowed.
- [ ] **Step 2:** Run `npm run test -- tests/integration/personal-boards.test.js` and `npm run test:e2e -- tests/e2e/personal-boards.spec.js`; expect persistence/attachment failures.
- [ ] **Step 3:** Implement touch/mouse drawing, text, basic shapes, erasing, own undo, local persistence, image export, revision-based sync, conflict copies, and authorized immutable snapshots. Integrate optional board attachments without making a personal board mandatory for assignments. Update logout cleanup to include board storage.
- [ ] **Step 4:** Repeat focused commands; verify student work on a phone-sized viewport with network loss and a second-device revision conflict.
- [ ] **Step 5:** Commit `feat: add offline personal whiteboards and assignment snapshots`.

### Task 11: Shared classroom whiteboard

**Files:** Create `backend/src/modules/boards/{gateway,collaboration}.js`, `backend/db/migrations/010_shared_board_events.sql`, `frontend/src/features/boards/SharedBoardPage.jsx`, `frontend/src/features/boards/shared-connection.js`, `tests/integration/shared-boards.test.js`, `tests/e2e/shared-boards.spec.js`; extend board contracts with events and grants.

**Interfaces:** `joinBoard(actor, schoolId, boardId): Promise<{document:BoardDocument; sequence:number; canEdit:boolean}>`; `applyBoardOperation(scope, boardId, input:{operationId:string; expectedEpoch:number; operation:BoardOperation}): Promise<{sequence:number}>`; `setBoardEditor(scope, boardId, studentId, canEdit): Promise<void>`. Socket events are `board:join`, `board:operation`, `board:permission`, and `board:state`; server broadcasts accepted ordered state only.

- [ ] **Step 1:** Write `viewer_cannot_send_operation`, `teacher_grant_enables_editor`, `suspension_closes_open_board_access`, `duplicate_operation_is_not_replayed`, `teacher_clear_rejects_old_epoch`, and `reconnect_loads_durable_state`. Assert an unauthorized cross-school room join cannot receive state or presence.
- [ ] **Step 2:** Run `npm run test -- tests/integration/shared-boards.test.js`; expect gateway/persistence failures with two authenticated real clients.
- [ ] **Step 3:** Implement server-authoritative permissions, transactional operation sequencing, snapshot recovery, teacher clear with epoch increment, teacher-only resource snapshot save, and disconnect/reconnect UI. Drop unsent edits on shared-board disconnect with a visible message rather than merging stale operations. Revalidate permissions per operation and on revocation; do not trust room join alone.
- [ ] **Step 4:** Repeat the integration command and `npm run test:e2e -- tests/e2e/shared-boards.spec.js`; verify teacher and student simultaneous use, restart recovery, and per-user undo.
- [ ] **Step 5:** Commit `feat: add controlled collaborative classroom whiteboards`.

### Task 12: Embedded managed meetings with teacher admission

**Files:** Create `backend/src/modules/meetings/{routes,service,repository,provider}.js`, `backend/db/migrations/011_meetings_admission.sql`, `packages/contracts/src/meetings.js`, `frontend/src/features/meetings/{SchedulePage,LobbyPage,MeetingRoom}.jsx`, `tests/integration/meetings.test.js`, `tests/e2e/meetings.spec.js`, `docs/runbooks/meeting-provider.md`.

**Interfaces:** `MeetingProvider` exposes `issueToken({room,identity,role,ttlSeconds})`, `removeParticipant(room,identity)`, and moderation operations. `requestAdmission(scope,meetingId): Promise<{status:'waiting'|'admitted'|'denied'}>` and `joinMeeting(scope,meetingId): Promise<{url:string; token:string}>`. Proposed token TTL: 300 seconds. The teacher is the host; students never receive provider administration grants.

- [ ] **Step 1:** Write `waiting_student_has_no_room_token`, `teacher_admission_enables_join`, `student_cannot_request_host_grants`, `removed_student_cannot_rejoin`, `suspension_removes_active_participant`, and `cross_class_token_is_denied`. Assert token construction includes only expected grants and secrets are absent from API responses.
- [ ] **Step 2:** Run `npm run test -- tests/integration/meetings.test.js`; expect admission/provider adapter failures. Use a deterministic provider fake for policies, not billable live meetings.
- [ ] **Step 3:** Implement scheduling, teacher start/admit/deny/remove/mute, waiting lobby outside the media room, and admission checks before token issuance. A removed/suspended participant is removed through the provider as well as denied future credentials. Add embedded SDK UI, explicit camera choice, microphone controls, screen sharing, audio-only join, reconnect status, configurable room limit, and adjacent shared-board access. Teacher mute does not remotely unmute a student's microphone. Do not add automatic recording.
- [ ] **Step 4:** Repeat integration tests and `npm run test:e2e -- tests/e2e/meetings.spec.js` with simulated media. When credentials are supplied, perform a labeled real-provider smoke check with two authorized test users, including removed-token rejoin; do not report live video verified until this passes.
- [ ] **Step 5:** Commit `feat: add embedded managed classroom meetings`.

### Task 13: Complete phone, Arabic, and outage workflows

**Files:** Create `tests/e2e/{learning-journey,arabic-mobile,access-revocation}.spec.js`, `docs/runbooks/acceptance.md`; modify affected feature UI and translation dictionaries only where checks reveal gaps.

**Interfaces:** Consume existing browser routes/API contracts; introduce no replacement authorization or calculation paths.

- [ ] **Step 1:** Add the complete teacher/student workflow test: approve student, publish lesson/video, download, reopen offline, mark complete, reconnect, submit assignment, take quiz, grade, inspect progress, and enter authorized meeting/board. Add Arabic tests at 360px and laptop width, mixed Arabic/English names, an `Asia/Hebron` deadline crossing a date boundary, keyboard focus, and labeled canvas controls.
- [ ] **Step 2:** Run `npm run test:e2e -- tests/e2e/learning-journey.spec.js tests/e2e/arabic-mobile.spec.js tests/e2e/access-revocation.spec.js`; record real failures rather than weaken assertions.
- [ ] **Step 3:** Fix the owning modules: translation completeness, logical CSS, touch target usability, loading/error states, expired sessions, live connection loss, and scope refresh. Ensure assignments and instructions remain usable without relying exclusively on a canvas. Reconcile archived/deleted resources without deleting historical submissions.
- [ ] **Step 4:** Run affected focused tests, then `npm run build`, `npm run test`, and `npm run test:e2e`. Require green output and record any external-provider checks still pending separately.
- [ ] **Step 5:** Review code, tests, and documentation for accuracy and commit `fix: complete bilingual mobile learning workflows`.

### Task 14: Deployment package and measured pilot

**Files:** Create `Dockerfile`, `.dockerignore`, `.github/workflows/checks.yml`, `backend/src/modules/operations/{routes,service}.js`, `docs/runbooks/{deployment,backup-restore,pilot}.md`, `tests/integration/readiness.test.js`, `tests/load/pilot.js`; update environment examples and local/deployment instructions.

**Interfaces:** `/api/health` reports liveness; `/api/ready` reports application readiness without secrets. Deployment separates web/API and video worker processes; migrations run as an explicit release step. Job cleanup and readiness reuse Task 1/5 database/storage abstractions.

- [ ] **Step 1:** Write `readiness_fails_without_database` asserting 503 and `readiness_omits_credentials`. Add checks that archived/failed resource cleanup cannot remove current attachments or versions retained by historical submissions.
- [ ] **Step 2:** Run `npm run test -- tests/integration/readiness.test.js`; expect missing readiness/cleanup behavior.
- [ ] **Step 3:** Implement deployment image, CI checks, environment validation, HTTPS/session settings, health/readiness, redacted logs, database backups/restore instructions, and bounded resource cleanup. Keep emails, file delivery, meetings, and worker status observable. Document local substitutes clearly; do not label them production integrations.
- [ ] **Step 4:** Run focused and full checks, build the image, apply migrations on a clean pilot database, restore a backup into a separate database, and verify known records. Before provisioning paid resources, obtain hosting/account configuration and an agreed pilot size/budget. Run the pilot load script at that agreed size, report measured results and bottlenecks, then perform the full acceptance checklist on the deployed HTTPS app. Document browser versions used and remaining platform limits.
- [ ] **Step 5:** Commit `chore: package and verify pilot deployment`. Production publication requires user authorization; local implementation and a deployable package do not imply a paid deployment was completed.

## Plan self-review

- Scope coverage: account/school/class isolation (1–3), course publishing (4), private materials and video preparation (5), assignments/grades (6), quizzes (7), progress (8), offline downloads (9), personal and shared boards (10–11), meetings (12), bilingual/mobile behavior and integration (2, 13), deployment and measured capacity (14).
- Review focus: all five failure classes are assigned explicit tests in their owning tasks.
- Contract consistency: membership authorization precedes course/resource/assessment/board/meeting access; offline data uses the same account-school IDs; submissions attach immutable resource/snapshot IDs.
- No capacity, cost, provider account, or successful live integration is assumed. Package versions are verified and locked at execution rather than invented in this plan.
- Proposed design additions remain visible for user review. No product code, tests, dependencies, or cloud resources were created while writing this plan.

## Primary technical references

- Vite setup and runtime prerequisites: https://vite.dev/guide/
- PWA offline behavior: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation
- Offline video download and byte-range handling: https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video
- LiveKit token grants: https://docs.livekit.io/frontends/reference/tokens-grants/
- LiveKit participant moderation: https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/

Check the referenced SDK documentation again when implementing integrations; this plan defines application contracts rather than claiming specific upstream method signatures.
