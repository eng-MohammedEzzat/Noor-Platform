# Noor interface improvements

Applied the installed `frontend-design`, `ui-ux-pro-max`, and `web-design-guidelines` skills to the existing interface. The implementation keeps Noor's navy and teal identity and locally bundled IBM Plex Sans Arabic. It adds no font downloads or UI packages.

## Design decisions

- Shared tokens for readable text, muted text, borders, focus, backgrounds, and destructive actions.
- Shared page headers and empty states; existing domain components and business logic stay in their feature modules.
- Consistent 44px minimum action targets, clear field borders, visible focus, wrapped long content, logical RTL properties, and reduced-motion support.
- One primary action per action group, separate styling for destructive actions, and contextual descriptions on detail pages.
- The skill's initial education recommendation leaned toward a children's application. A narrower school administration query produced the more suitable restrained application layout. The implementation follows that structure while preserving Noor's existing brand and Arabic font.

## Coverage

| Area | Changes |
| --- | --- |
| Home and account forms | Clearer text contrast, feature icons instead of misleading numbered steps, password toggle state, email spellcheck disabled, focus on sign-in errors without clearing inputs |
| Workspace | Navigation icons, current section in the header, skip link, scrollable desktop sidebar, responsive layouts, visible offline notice with a downloads link |
| Account | Separate name and email, learning workspace action, secondary sign-out action |
| School administration | Clear empty states for classes and requests, consistent form controls, primary approval and separate rejection action |
| Courses | Search stored in the URL, result counts, whole-card links, loading placeholders, retry and empty states |
| Course editor | Consistent page heading, field hierarchy, responsive nested sections, separate save/publish and archive groups; save bar no longer covers focused fields |
| Lessons | Position within the sequence, readable article surface, current lesson navigation, named next-lesson link, useful empty state |
| Assignments and submissions | Consistent headings, metadata lists, creation/submission forms, error retry, empty grading state |
| Quizzes and attempts | Consistent headings and question controls, visible selected answers, timer treatment, attempt-history empty state, responsive editor |
| Progress | Semantic summary metrics with actual completion/grade/pending values, labeled progress bar, readable timestamps and explanations |
| Downloads | Account-aware empty states, responsive saved-course cards, distinct remove action |
| Personal and classroom boards | Contextual page headings, creation actions, empty states, responsive toolbars and text-entry area; shared BoardCanvas styling applies to both |
| Meeting schedule and lobby | Contextual headings, schedule cards, empty state, preparation controls, primary join action, localized date rendering |

## Verification

Run the frontend-only checks with:

```powershell
npm run test:ui
npm run build
```

The UI suite starts Vite on port 4175 and uses fictional API responses. Install the matching Playwright browser, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an existing compatible Chromium executable.

The suite checks 24 page types in Arabic and English at 360px and 1440px (96 page visits), runtime errors, horizontal overflow, course search persistence, loading, recovery, empty states, keyboard skipping, offline notices, teacher quiz/grading layouts, and sign-in error focus. Representative screenshots are written under `output/interface-*.png`.

These checks validate frontend behavior with fixtures. They do not validate live video, websocket collaboration, uploads, authentication against the real server, or a complete accessibility conformance claim. The existing integration suite requires a local disposable PostgreSQL server via `TEST_DATABASE_URL`; it cannot run successfully without that configuration.
