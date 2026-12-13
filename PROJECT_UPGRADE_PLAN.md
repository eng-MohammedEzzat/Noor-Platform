# Noor upgrade plan · 12 December 2026

## Assessment and scope

React/Vite PWA with English and Arabic, IndexedDB and a generated offline shell. Express modules authorize school and course operations inside Prisma transactions. PostgreSQL stores records, a separate worker converts video, and LiveKit provides media. Single-school production and legacy multi-school fixtures both matter. Existing uncommitted branding, screens, fixtures, scripts and documentation form the baseline. No AGENTS.md found.

## Ordered findings and acceptance

- [x] Inventory workspaces, runbooks, existing changes and test harness. Use disposable local PostgreSQL and Chromium with fixture media. Baseline production build 9.36 s.
- Critical — none confirmed in reviewed paths.
- [x] High — progress/service.js repeats a full summary per student inside a 10 s transaction. Batch scoped queries, select only grading fields and preserve latest revision, latest final quiz, pending and expiration rules. Compare call counts and test multiple students with distinct results.
- [x] High — api-client.js treats a malformed success body as null, allowing false success and stalled screens. Preserve 204, server errors and caller cancellation. Require valid JSON and bound requests with caller signals. Verify with simulated responses.
- [x] Medium — production WEB_ORIGIN accepts embedded credentials. Reject these before email links are generated. Test production and worker configuration.
- [x] Medium — lobby loads 618.22 kB including media before admission. Defer the room and provide accessible loading and recoverable failure UI. Preserve offline learning and omit only the dynamic room entry from shell caching and verify actual chunk sizes and meeting controls.
- [x] Medium — repeated class progress details and unannounced refresh complicate scanning. Improve RTL and keyboard use, responsive presentation and refresh feedback. Verify phone, tablet and desktop with fixtures.
- [x] Low — no dedicated lint or type scripts. Use syntax checks, Prisma validation and available test tooling. Record limits and rerun build, integration and browser journeys.

## Risks and rollback

Keep roster authorization upstream of batching. Never broaden expiry updates to unassigned users. Verify the production shell after code splitting. Keep SDKs, API shapes, schema, provider and runtime unchanged. Review diffs against the starting working tree. Reverse only upgrade hunks, rebuild the previous frontend and restore its matching service worker if needed. No database rollback required. Avoid checkout or reset of user work.

Checkpoint · 74 integration tests passed. Thirty simulated students with five quizzes and no assignments required 390 repository calls before batching and 5 after. Browser journeys in progress.

Visual review · Arabic count order corrected with an isolated fraction. Keyboard checks cover grade help, filtering, clearing and focus restoration. Direct fetch users of useSchoolData still require the hook timeout.

- [x] High — offline logout test reached a profile error with no sign-out. Allow local cleanup on failed lookup without displaying cached details. Retest cleanup and server revocation.
- [x] Medium — board tests matched both connectivity and save announcements. Scope the existing status assertions to main content and repeat the full board suite.

## Final verification

- [x] Expanded integration suite passed 75 tests. The 19-test UI suite and 10 focused browser reruns passed. All nine initial Chromium failures were retested successfully.
- [x] Removed the account page import of the entire school dashboard by isolating invitation state. Confirmed all 34 offline shell entries exist and the room stays out of the shell.
- [x] Scoped non-strict JS type check, schema validation, syntax and bilingual key parity checks. Documented strict-mode debt and absent lint tooling.
- [ ] WebKit offline certification remains blocked. Both optional cases timed out. The course view sometimes requested sign-in, and a standalone IndexedDB Blob write returned UnknownError. Repeat on a supported WebKit host with persistent storage. Keep account and file authorization checks intact.
- [ ] Production-only checks remain outside this local upgrade. Follow docs/runbooks/acceptance.md and pilot.md with a dedicated environment and authorized service credentials.

## Final verification · 13 December 2026

The final npm production build passed in 2.03 s, compared with 9.36 s for the initial build. These were individual runs under different host conditions, so no build speedup is inferred. All 34 shell files exist. The lobby is cached and the room is excluded. The final three Chromium offline checks passed, covering video seeking after restart, offline logout, and recovery from both quota and unknown storage errors. The disposable PostgreSQL cluster was stopped. Git whitespace validation passed.
