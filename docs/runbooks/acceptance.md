# First release acceptance

This checklist covers the local bilingual learning workflows. Use a disposable PostgreSQL database for browser and integration fixtures. Do not point `TEST_DATABASE_URL` at the development or production database.

## Automated checks

On Windows, set `TEST_DATABASE_URL`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, `FFMPEG_PATH`, and `FFPROBE_PATH`, then run:

```powershell
npm run build
npm test -- --maxWorkers=1 --no-file-parallelism
npm run test:e2e -- --workers=1
```

The `learning-journey` browser test exercises a published lesson update, video preparation and download, offline reopening, queued lesson completion and sync, assignment submission and grading, quiz scoring, progress, meeting admission, and authorized shared-board access. The student fixture already belongs to the class; registration and school approval are covered by `enrollment.spec.js`. The separate `offline-learning.spec.js` tests browser restart and offline media seeking.

The `arabic-mobile` test checks 360 px and laptop layouts, mixed Arabic and English names, a deadline crossing the UTC date boundary in `Asia/Hebron`, language controls, and a keyboard path for placing board text. The `access-revocation` test checks that an archived course is removed from downloaded content after reconnection while an earlier submission remains stored. Other focused browser and integration tests cover class isolation, board permissions, meeting removal, quiz recovery and manual grading, and resource authorization.

On 2026-12-04, the serial local run passed 64/64 integration tests and 31/31 enabled browser tests in Chrome. Two WebKit offline tests were intentionally skipped because `RUN_WEBKIT_OFFLINE` was unset; the existing Windows WebKit runtime limitation is documented in their test skip messages. After that run, the board text control was moved outside its input label and the affected Arabic/board browser tests passed again. The final production build passed.

## Manual checks before a pilot

- On an actual low-end phone, switch Arabic and English, use registration and school request forms, open a long lesson and assessment, and check that all primary controls remain visible and touchable without horizontal scrolling.
- With a slow or interrupted connection, download a PDF and a small video, stop and resume the app, play and seek the downloaded video offline, then reconnect and confirm the progress queue syncs once.
- On two real devices, join the same managed meeting, verify audio and video delivery, camera choice, screen sharing, reconnect behavior, admission and removal, and access to the classroom board. The automated media tests use fake devices; the live Cloud smoke test verifies a teacher and student connection and a subscribed audio track only.
- Suspend or remove a learner's school/class access while their device is offline. After reconnection, check that cached course access is removed. Files exported outside the app cannot be recalled.
- Use a keyboard and screen reader to navigate account forms, assignments, quizzes, and board tools. The board's text tool has a keyboard button; freehand drawing still requires a pointer.

Record device model, OS, browser version, network conditions, and failures for each manual check. Task 14 covers deployment and measured pilot capacity; local success is not a deployed acceptance result.
