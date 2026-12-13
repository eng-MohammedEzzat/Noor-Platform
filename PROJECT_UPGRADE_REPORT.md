# Noor modernization report · 12 December 2026

## Outcome

The upgrade keeps the existing single-school workflows, bilingual design, URLs, data model and providers. Work started from the local working tree, including existing uncommitted screens and branding. Changes were made in place without a repository reset, deployment, remote push or changes to existing databases. Tests used a separate loopback PostgreSQL 18 cluster with generated fixtures. No dependency or lockfile changes were required.

## Measurements

| Check | Initial | After |
| --- | --- | --- |
| Integration and regression tests | 71 passed in 18 files | 75 passed in 19 files |
| Fixture UI tests | 15 passed | 19 passed |
| Summary repository calls | 390 | 5 |
| Main entry, minified | 334.63 kB | 319.72 kB |
| Meeting lobby, minified | 618.22 kB | 5.13 kB |

The repeatable call-count test uses 30 authorized students, five quizzes, no assignments and empty results. It counts Prisma method invocations, excluding authorization and roster selection. Assignments add one bulk submission read. This does not estimate server latency. Query data volume still grows with class size and attempt history. Prisma may deduplicate selected submissions in memory.

The room remains a separate 613.81 kB chunk used when joining. The generated worker includes the lobby and excludes the media entry. The size reduction concerns initial loading and offline installation. Joining still requires downloading the media SDK.

## Decisions and file inventory

Paths below are relative to the project root. Only the described changes are attributable to this upgrade.

- **Progress.** In backend/src/modules/progress/{repository,service}.js, retained permission checks and the serializable transaction, replaced repeated student queries with filtered sets, grouped rows by user and restricted quiz expiry to authorized students. Selected grading fields omit submission text and feedback. Kept latest-revision assignment scoring and latest-final quiz scoring with a separate pending flag.
- **Configuration and HTTP.** backend/src/modules/operations/config.js rejects embedded credentials in production web origins. frontend/src/app/api-client.js preserves aborts, bounds requests with caller signals, handles 204 and rejects malformed JSON. frontend/src/offline/downloads.js documents the progress callback shape for JS type checking and translates browser storage failures into actionable feedback.
- **Navigation and accounts.** frontend/src/app/router.jsx adds a localized page failure boundary. Under frontend/src/features, auth/AccountPages.jsx keeps local sign-out available when profile lookup fails. schools/{invitation.js,SchoolChooser.jsx} separates the session preference from the dashboard so public forms no longer load the school screen. schools/useSchoolData.js exposes refresh state.
- **Learning screens.** Under frontend/src/features, progress/{ClassProgress,StudentProgress,ProgressSummary}.jsx separates shared presentation, removes circular component imports, shows grading help once, and adds keyboard-accessible name filtering, isolated count direction, localized percentages and refresh feedback. boards/PersonalBoardPage.jsx can open the active device partition on a network failure without falling back on HTTP denials. meetings/LobbyPage.jsx defers the SDK until join, distinguishes polling and action errors and offers reload if the room module fails. frontend/vite.config.js controls offline inclusion. frontend/src/app/interface.css and frontend/src/i18n/{ar,en}.json support both languages and compact phone tools.
- **QA.** tests/integration/{api-client,progress,runtime-config}.test.js cover API errors and aborts, batching, roster isolation and production configuration. playwright.ui.config.js includes tests/e2e/upgrade.spec.js. Under tests/e2e, personal-boards.spec.js and shared-boards.spec.js scope save and connection assertions to main content, with canvas visibility checks for pointer input. progress.spec.js targets course links and the actual lesson metric. offline-learning.spec.js waits for the signed-in profile before leaving the account page and checks both quota and unknown write errors before retrying. PROJECT_UPGRADE_PLAN.md records priorities and rollback.

## Verification and limits

- The initial full Playwright run reported 36 passed, nine failed and two optional WebKit skips. A focused run of ten Chromium scenarios including all nine failures passed. The expanded UI run passed all 19 including four new cases. Together these cover 49 distinct Chromium tests across runs. There was no single final 49-case run. An interim rerun from a hidden build folder failed because the fixture could not serve that path. The successful rerun used the normal project root.
- Tested school enrollment, lessons, assignments, timed quizzes, grading, progress, offline media and revocation, personal and shared boards and meeting permissions. Meeting controls used a test media adapter. The UI matrix visited 24 routes in Arabic and English at 360 and 1440 px. Reviewed Arabic roster screenshots at 360, 768 and 1440 px and the mobile canvas. Checked keyboard actions, error recovery and focus restoration. Real devices and screen readers remain unverified.
- Prisma validation and git diff --check passed. esbuild parsed 161 JS/JSX modules without warnings. Both locale dictionaries have the same 525 keys. The repository has no configured type-check or lint command. A local TypeScript 6 checkJs run with Node types and strict mode off passed for the progress service and repository, runtime configuration, API client and invitation helper and their imported JS. A strict exploratory check exposed existing implicit-any debt. Syntax checks do not substitute for a lint suite.
- Existing migrations, provider configuration and operational runbooks remain in place. Live email delivery, external media, production storage, load capacity and disaster recovery were not exercised. Test with real services in staging before release. Page recovery can require a reload, which may discard unsaved input. No critical issue was confirmed in the reviewed paths. This is not a production certification.

### WebKit and next steps

Both opt-in WebKit tests failed before completing the offline journey, including after an explicit wait for authenticated profile controls. One run showed a sign-in prompt after navigation. A separate WebKit session reached the lesson and returned HTTP 200 for the account, but even an isolated IndexedDB Blob write returned UnknownError. This does not establish a single cause for both failures. Reproduce on a supported WebKit host and iOS device before claiming Safari support. Check session continuity, persistent storage and byte-for-byte document reopening separately.

For future work, add a project-owned incremental JS type and lint configuration, measure database latency and memory with real class sizes, and keep production builds serial in browser tests that share frontend/dist. Vite still reports a mixed static/dynamic downloads import and a large online-only media bundle. Moving more offline code requires preserving worker startup and account cleanup.

## Final verification · 13 December 2026

The final npm production build passed in 2.03 s, compared with 9.36 s for the initial build. These were individual runs under different host conditions, so no build speedup is inferred. All 34 shell files exist. The lobby is cached and the room is excluded. The final three Chromium offline checks passed, covering video seeking after restart, offline logout, and recovery from both quota and unknown storage errors. The disposable PostgreSQL cluster was stopped. Git whitespace validation passed.
