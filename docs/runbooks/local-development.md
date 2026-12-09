# Local development

Use Node.js 24.2 or later in the 24.x series and npm. Run commands from the repository root. On Windows, use `npm.cmd` if PowerShell blocks the npm script.

1. Run `npm ci`.
2. Copy `.env.example` to `.env`. For PowerShell, run `Copy-Item .env.example .env`.
3. Run `docker compose up -d --wait` to start local development and test PostgreSQL servers. With native PostgreSQL, set `DATABASE_URL` and `TEST_DATABASE_URL` to your local equivalents. Use separate test credentials with permission to create databases.
4. Run `npm run db:migrate` to apply the numbered schema migrations.
5. Set `PLATFORM_SCHOOL_ID=b42d6c4b-6aae-47b6-ad1a-d72ae5819f1d` in `.env` for the local demo school, then run `npm run db:seed:demo`.
6. Run `npm run dev` and open the URL printed by Vite.

`npm run dev:web` and `npm run dev:api` start the two applications separately. The Vite server forwards `/api` requests to the local Express server. `/api/health` checks process liveness; `/api/ready` checks PostgreSQL and resource storage availability.

Run the checks with these commands:

```text
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

`npm run build` bundles the React frontend. The Express server, migrations, and video worker run as JavaScript directly in Node.js.

The API and worker use Prisma Client through `backend/src/db/prisma.js`. Its models are defined in `backend/prisma/schema.prisma`. Installation generates the client. After changing the Prisma schema, run `npm run db:generate`. The existing migration command keeps the numbered SQL migration history and database constraints.

`npm test` reads `TEST_DATABASE_URL` from the environment or `.env`. It creates a randomly named database on the local test server and deletes that database at the end. For Playwright, optionally set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an installed Chromium browser executable.

The backend stores lesson uploads privately under `.local/resources/` by default.

## Try account access

### Demo school

Run `npm run db:seed:demo` from the project root to create **مدرسة النور التجريبية** in the local development database. It uses Prisma and the existing application services, preserves existing demo records on reruns, and does not reset account passwords or delete user changes. The script requires local resource storage; it adds sample media when FFmpeg/FFprobe are available and skips only media otherwise. It refuses production and remote databases.

Open `http://127.0.0.1:5173/login`. All demo accounts start with password `NoorDemo2026!`:

| Role | Email |
| --- | --- |
| School administrator | `admin@noor.demo.test` |
| Mathematics/Arabic teacher | `teacher@noor.demo.test` |
| Science teacher | `science@noor.demo.test` |
| Student with graded work | `student@noor.demo.test` |
| Student with a pending submission | `student3@noor.demo.test` |
| Student with an assignment draft | `student4@noor.demo.test` |
| Pending school applicant | `applicant@noor.demo.test` |

The school includes two classes, two teachers, six enrolled students, two pending enrollment requests, three published courses with eight lessons, three assignments, three quizzes, submissions, grades, completion records, and real sample PNG/MP4 resources. The sample videos contain a test pattern for checking playback, seeking and downloads. Sign in separately with each role to explore its interfaces. Offline service worker testing uses the production preview instructions below.

With PostgreSQL running and migrations applied, open `http://127.0.0.1:5173/register`. Use a test email such as `learner@example.test` and a password of at least 12 characters. Each verification or password reset request writes a JSON message under `.local/mail/`. Open the newest file for the test email and paste its `link` value into the browser. The mailbox is available only with a loopback development API.

To change the development port, set `WEB_ORIGIN` in `.env` and restart both apps. Vite and the mailbox use that port. Allow a moment for a recovery or resend message to arrive in the mailbox.

Production registration and email links use the configured SMTP sender. The bundled server enables the file mailbox only in loopback development. HTTPS is required for production session cookies. See [deployment.md](deployment.md) for the separate web, API and video worker images, environment checks, backups, and release order.

## Try school enrollment

1. Register and verify a student account using the local mailbox under `.local/mail/`.
2. Sign in, open **My school**, and request access to the configured school.
3. Sign in as `admin@noor.demo.test`, open **Enrollment requests**, select a class, and approve the request.
4. Reload **My school** as the student to see the assigned class.

To add a teacher, use **Invite teacher** as the administrator. Open the matching `teacher-invite` message in `.local/mail/`, then sign in with the verified account for that email and accept the invitation. The administrator can assign the teacher from the class roster.

## Try lesson materials and video

1. Run `npm run db:migrate`. Install FFmpeg and FFprobe with H.264 encoding support, and make both executables available on PATH or set their absolute paths using `FFMPEG_PATH` and `FFPROBE_PATH`.
2. Run `npm run dev` in one terminal and `npm run worker:video` in another. Both read the root `.env` and must use the same database and storage.
3. Sign in as a teacher, save a lesson in the course editor, and open **Manage lesson materials** beneath it. Upload a PDF, JPG, PNG, DOCX, MP4, or WebM file. A file on a published lesson becomes visible when it is ready. Other lessons and their files become visible when you publish the course update. A previous ready file remains available while its replacement is processing.
4. Open the published lesson as an assigned student to preview images, open PDFs in the browser, or play and download videos. Downloaded files can be opened on the device. Documents default to 20 MiB and videos to 250 MiB. Configure the limits in bytes with `RESOURCE_MAX_DOCUMENT_BYTES` and `RESOURCE_MAX_VIDEO_BYTES`.

Use `RESOURCE_LOCAL_DIRECTORY` for an absolute path to shared private disk storage, or configure a private S3 bucket with `RESOURCE_S3_BUCKET` and `AWS_REGION`. The API and worker use the AWS SDK credential chain. Grant the service identities access to the `lesson-resources/` prefix and configure the bucket to abort incomplete multipart uploads. For an S3-compatible provider, set `RESOURCE_S3_ENDPOINT` and use an endpoint that supports conditional single and multipart writes. Leave public bucket access disabled.

Set `FFMPEG_PATH` and `FFPROBE_PATH` in the test environment to include the real conversion check in `npm test`.

## Try assignment submission and grading

1. Run `npm run db:generate` and `npm run db:migrate`. On Windows, stop the API and video worker before regenerating Prisma Client.
2. Sign in as a teacher and open **Assignments** from a course you own. Set the instructions, maximum points, answer formats, and optional deadline. The deadline uses the school's time zone.
3. In a separate browser profile, sign in as a student assigned to that published course. Open the assignment, save a draft if needed, and submit an answer.
4. Reopen the assignment as the teacher, choose **Grade submission**, and save points and feedback. Reload the assignment as the student to see the result.

## Try an online quiz

1. After generating Prisma Client and applying migrations, open **Quizzes** from a course you own. Create a quiz and choose its optional availability dates, optional time limit, and maximum attempts.
2. In the assigned student's browser profile, open the published course and start the quiz. Answer a question, wait for it to save, then reload to confirm that the same attempt and deadline are restored.
3. Submit the attempt. The server scores choice and true/false questions. Open the attempt as the teacher to grade written answers, then reload the student result.

## Try progress and results

Open a published lesson as a student and choose **Mark lesson complete**. Open **Progress and results** to see lesson completion, individually graded activities, and pending work. The teacher can open the same link from the course editor to view students in the teacher's assigned classes. Quiz activity scores use the latest fully graded attempt. Assignment activity scores use the latest submission, and its grade stays pending until corrected.

## Try offline learning (Task 9)

The service worker runs in the production build. Set `WEB_ORIGIN=http://127.0.0.1:5174` in `.env` and start or restart the API with `npm run dev:api` so its origin check accepts requests. Run `npm run build` followed by `npm run preview`, and open `http://127.0.0.1:5174`. Stop the development web server before this sequence because changing `WEB_ORIGIN` also changes its port. Restore `WEB_ORIGIN=http://127.0.0.1:5173` when returning to `npm run dev`. Production requires HTTPS; loopback HTTP is supported locally.

Open a published course, expand **Download course**, choose the files, and select **Save selected files**. Wait for **Available offline**, then open **Downloads**. Only the chosen files are saved; videos use the smallest prepared MP4 rendition. Reopen a saved course after disabling the network to read lessons, open materials, play videos, and mark lessons complete. Pending completion events synchronize on reconnect with a current authorized session. Quizzes and assignment submissions require a connection.

Downloads belong to the current account and school. Removing a download preserves pending completion events. Sign-out warns about unsynced work, then deletes the account's local downloads and pending events. During an outage it clears local access immediately and retries server sign-out on reconnect or before the next sign-in. Downloaded content remains readable offline after the server session expires; synchronization requires signing in again.

The browser may evict stored files or refuse additional storage. Missing files are reported and can be downloaded again; an interrupted update or quota failure retains the previous complete version. Storage persistence is requested where the browser supports it. Large downloads require device memory while the file is collected, so select files that fit the device.

Run `npm run test:e2e -- tests/e2e/offline-learning.spec.js --workers=1` with `TEST_DATABASE_URL`, `FFMPEG_PATH`, and `FFPROBE_PATH` configured. Install browser engines using `npx playwright install chromium webkit`. Use serial database tests (`npm test -- --maxWorkers=1 --no-file-parallelism`) on memory-constrained machines because password hashing uses substantial memory.

Chromium verification includes actual saved PDF bytes and MP4 playback/seeking after browser restart and server-session expiry on a phone-sized viewport. Set `RUN_WEBKIT_OFFLINE=1` to run WebKit checks on a supported host. On this Windows machine the bundled WebKit runtime failed before the app loaded: persistent launch exited with code `3221225501` (`0xC000001D`), and ordinary launch closed during page creation. WebKit/Safari compatibility is therefore unverified, including iOS storage eviction and media behavior; test on a supported WebKit host and real target devices before release.

Task 9 verification (2026-12-03): production build passed; 39 integration tests passed serially; eight offline Chromium scenarios passed. The broader browser regression run could not complete: the assignment scenario's student page failed to load `main.jsx` and Vite client resources with Chrome `net::ERR_INSUFFICIENT_RESOURCES`, reproduced with a 60-second traced run. This host limitation remains unresolved; rerun the full browser suite on a host with available resources before release.

Review corrections: `AccountPages.jsx` and `api-client.js` now clear offline account data immediately and reconcile server logout before any later API access; `offline/downloads.js` preserves unsynced completion events when removing files; `useSchoolData.js` displays meaningful offline storage and download errors. Test review confirmed real PostgreSQL, complete file reads, actual MP4 seeking, browser restart, and network/storage fault boundaries.

clean-code-guard: 3 fixed, 0 flagged for author

After development, run `docker compose down` to stop the local services. The development database volume is retained.

## Try personal and shared whiteboards (Tasks 10–11)

After `npm run db:generate` and `npm run db:migrate`, open a school and choose **Personal whiteboards**. Create a board, draw with mouse or touch, add text/shapes, erase, undo and export an image. Personal edits save on this device and synchronize when online; a stale server revision creates a separate conflict copy. Offline access uses the production preview described above. Sign-out clears local personal-board data with the other account downloads.

Teachers can enable board answers on an assignment. Students may then attach an immutable snapshot of their own synchronized board; later edits do not change submitted evidence. Text and file answer choices remain controlled separately by the assignment settings.

Open **Shared whiteboards** within a school. As a teacher, create a board for a course. Open the same board as an assigned student in a separate browser profile. Students initially view; the teacher grants or removes editing from the participant list. Each accepted action is authorized by the server and durably ordered. Undo affects the user's own action; clearing the board starts a new epoch so stale actions cannot restore old content. Teachers can save a shared board as a lesson resource. Shared boards require an active connection; disconnected edits are discarded with a visible message and reconnect reloads server state.

Live state uses authenticated Server-Sent Events and HTTP writes. Deployment proxies must allow streaming responses. Session and membership are rechecked while the stream is open.
