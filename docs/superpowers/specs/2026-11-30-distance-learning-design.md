# PERN distance learning system design

Status: draft for user approval. No product implementation is authorized by this document alone.

Only the Confirmed requirements section records user-confirmed scope. Additional behavior elsewhere is a proposed default for review, not an existing capability or a previously agreed requirement.

## Intent

Help school students continue education when attending school is difficult or education has been suspended. Support live teaching and lessons students can access at their own pace, especially on phones with weak internet. Serve multiple schools with separate teachers, students, and classes.

## Confirmed requirements

- PostgreSQL, Express, React, and Node.js (PERN).
- Multiple schools, each with its own teachers, students, and classes.
- Students register themselves and request access to a school.
- Teachers create and publish their own courses.
- Courses, educational materials, lesson videos, assignments, quizzes, grading, and progress tracking.
- Live video meetings attended inside the application, using managed video infrastructure.
- Shared whiteboards for teachers and students, plus personal student whiteboards.
- Whiteboard work can be an assignment answer, but is optional and not appropriate for every assignment.
- Arabic and English interfaces, including right-to-left Arabic layouts.
- Phones are the primary devices; laptops are also supported.
- Offline browsing of downloaded courses and materials, and playback of downloaded videos.

## Proposed decisions for approval

These are design choices, not requirements already confirmed by the user.

- Deliver a mobile-first installable progressive web app (PWA), with one modular Express backend and PostgreSQL database.
- Add school administrator and platform operator roles alongside teacher and student roles. Administrators approve student requests and manage their school's memberships and classes. Operators provision schools and their first administrators.
- School administrators invite teachers; teacher self-registration and public school creation are outside the first release.
- Teachers assign their published courses to classes in their school. Students see courses assigned to their classes rather than a public course marketplace.
- A single account may hold memberships in multiple schools. The interface has one active school at a time; requests and role permissions belong to a school, not globally to an account.
- Use LiveKit Cloud as the initial managed meeting provider, subject to account setup and budget confirmation before deployment. Keep room authorization behind the backend so provider-specific code is contained.
- Use online assignment submission, quizzes, grading, and live collaboration in the first release. Offline assignment drafts and queued submissions were discussed as possibilities, but were not confirmed and are not first-release requirements.
- Personal whiteboard practice works offline, saves locally, and syncs on reconnection. Shared whiteboards require a connection.
- Teachers control shared-board editing; students start with viewing permission. Teachers may save a shared-board snapshot as a lesson resource.
- Live meetings support microphone/camera controls, teacher admission, removal, screen sharing, and audio-only participation. Recording meetings is outside the first release; uploaded lesson videos are a separate feature.

## Goals and boundaries

Success means an approved student can find their class courses on a phone, download selected resources, use those resources offline, attend a meeting when connected, and complete assessed activities. Teachers can create and deliver a course and see student learning progress. School staff can manage access without seeing another school's records.

The first release does not include payments, parent accounts, public course sales, direct messaging, AI tutoring, certificates, native app-store apps, automatic meeting recording, or offline quiz attempts. These are scope boundaries proposed to keep the agreed learning workflows achievable.

Failure conditions include requiring video attendance to access course content, hiding essential actions on phones, trusting a client-supplied school ID as authorization, exposing another school's records, or promising that browser downloads can never be lost.

## Approaches

### Selected: PERN PWA with managed video

Build the school's learning workflows, downloads, and whiteboards in the application. Use a managed WebRTC service for video transport, with its client embedded in the React application. This keeps students inside the system while reducing video infrastructure maintenance. Costs depend on meeting usage, and availability depends partly on the provider. The user selected this approach.

### Considered: PERN PWA with self-hosted video

Use the same learning application but operate video servers ourselves. This offers more hosting control, but adds networking, scaling, monitoring, and meeting availability work. It was not selected.

Both options use the same PERN stack. Separate native applications and microservices are unnecessary for the initial scope.

## Application structure

Keep the React application in `frontend/` and the Express API, PostgreSQL migrations, and video worker in `backend/`. Keep shared API types and validation in `packages/contracts/` within the same repository.

- React frontend: authentication, school selection, course learning, teacher authoring, assessment, downloads, meetings, whiteboards, and administration.
- Express backend modules: accounts, school memberships, classes, courses, resources, assessments, progress, meeting authorization, and whiteboard persistence.
- PostgreSQL: durable application records and access relationships.
- Private object storage: uploaded materials, lesson videos, and exported board images. Store metadata and object references in PostgreSQL rather than large video binaries.
- Background jobs: video preparation, resource cleanup, and other slow file operations. Deploy a worker only where required; keep the codebase modular rather than splitting into independent services.
- Managed meeting service: live audio, video, and screen sharing. It does not replace application membership checks.
- Authenticated real-time channel: shared-board operations and presence. Persist board state independently from meeting media.
- Browser storage and service worker: offline application shell, selected course metadata, downloaded resources, and personal boards.

## Roles and school isolation

Platform operators create schools and appoint administrators. Routine operator workflows show school setup data, not student submissions or grades.

School administrators manage teacher and student memberships, decide pending access requests, organize classes, and assign teachers. Teachers manage courses they own, assigned classes, assessments, meetings, and grades for those courses. Students access assigned course content, their own submissions and grades, and authorized meetings.

Every school-owned record carries a school relationship. Backend queries check authenticated membership, role, course/class access, and record ownership. Real-time rooms, file access, downloads, and meeting token issuance follow the same checks. Database constraints and indexes reinforce school scoping. UI filtering alone is insufficient.

Students can browse a minimal school directory to request access. Until approved and assigned to a class, they see their request status rather than educational records. Administrators can reject, approve, or suspend memberships. Do not expose student lists to applicants.

## Learning structure and course publishing

Hierarchy: school -> classes -> assigned courses -> sections -> lessons. A class represents a student group; courses can be assigned to several classes within the same school. A lesson can contain text, attached resources, videos, and links to activities. Teachers create drafts, preview them, and publish them. Published updates increment a content version so students can identify outdated downloads.

Students see a course list, lesson sequence, resource download controls, upcoming meetings, assigned work, and their progress. Teachers see their courses, class membership relevant to teaching, submitted work, grading tasks, and course progress summaries.

The first release supports teacher-uploaded PDFs, images, and common document attachments, plus playable downloadable lesson videos. Unsupported document previews can fall back to opening a downloaded file in a compatible application. Limit file types and sizes through configuration.

## Assignments, quizzes, and grades

Assignments have instructions, an optional due date, maximum points, and teacher-selected allowed answer formats. Initial formats are text and file attachments; teachers can additionally allow a whiteboard snapshot. Students explicitly choose whether to attach whiteboard work. Submit a snapshot copy so later edits to a personal board do not alter submitted evidence.

Draft and submitted states are distinct. Teachers award points and feedback. Keep a record of grade changes. Proposed first-release policy: allow replacing a submission before the deadline; after the deadline, accept a submission flagged late unless the teacher closes the assignment. Closed submissions require the teacher to reopen them.

Initial quizzes support single-choice, multiple-choice, true/false, and short written answers. Choice questions can be automatically scored; written answers require teacher grading. Multiple-choice scoring is all-or-nothing for the initial release. Teachers set available dates, an optional time limit, and the attempt limit, defaulting to one attempt. Timed attempts use server time. Save answers while online, recover a reconnecting attempt, and explain that an outage does not stop its timer. Offline quiz-taking is excluded.

Show assignment and quiz scores individually. Course summaries use total earned points divided by total possible points for graded activities; ungraded activities remain pending and do not count as zero. Weighted categories, formal report cards, and school-wide academic transcripts are outside the first release.

## Progress tracking

Track lesson completion, submitted work, graded results, and quiz attempts separately. Students explicitly mark lessons complete; opening a file or joining a meeting does not prove learning. Course completion is completed published lessons divided by available published lessons, with the date/version of that view recorded. Teachers see these measures per course and class, and students see their own progress.

Offline lesson completion marks are queued and merged idempotently after reconnecting. Grade and assessment changes remain server-controlled. Adding or removing published lessons can change the completion percentage; the interface explains the current lesson count.

## Offline access and weak connections

Students choose which courses/resources to download; downloading course information does not silently download every video. Display file sizes, download progress, failures, available storage where supported, and an explicit available-offline state. Offer smaller video versions and audio-only live participation. Text summaries are encouraged but not automatically generated.

Downloaded metadata and files must open without a network request after the application has been initialized online. Downloaded content remains usable when an online session expires; require authentication again before syncing or fetching more content. Offline state is scoped to the account and school. Explicit logout clears that account's local educational data and personal boards, with a warning if unsynced work would be lost.

After reconnecting, verify membership before syncing or downloading. Remove revoked local course access and associated cached content then. A device that remains offline cannot receive an immediate access revocation; downloaded files may also have been exported outside the app. The design does not promise remote deletion of such copies.

Use content versions to detect updates. Preserve a usable existing download until its replacement finishes. Resume interrupted transfers where the storage/delivery implementation supports it; otherwise retry that resource with a clear status. Handle quota failures and browser storage eviction by showing missing resources and allowing re-download. Do not imply that browser storage is permanent.

## Live meetings

Teachers schedule course meetings with title, start time, and intended class audience. Backend-issued short-lived room credentials require current membership and course access. A teacher starts the room and controls admission; students cannot elevate themselves to host or join another class by changing a room identifier. Recheck access on rejoin.

Offer audio-only entry and explicit camera activation, device selection, reconnect status, and teacher screen sharing. The application cannot guarantee a usable call when connectivity is insufficient. Lesson resources remain separately available so a missed meeting does not block course access.

Live meeting media uses the managed provider. Uploaded lesson videos use the resource pipeline. Do not automatically record participants or interpret a meeting recording as an uploaded video requirement.

## Whiteboards

Shared board: freehand drawing, text, eraser, basic shapes, undo for the user's own recent actions, and teacher-controlled clearing. Keep images and advanced document annotation outside the initial release. Support touch and mouse input and readable controls on phones.

Store a durable board snapshot plus ordered operations or equivalent recoverable collaboration state. Reconnecting clients load the latest shared state; do not silently replay stale offline edits into a live classroom board. Prevent unauthorized writers from submitting operations on the server, not just through disabled controls.

Personal board: editable without joining a meeting, with local saves and online account sync. If the same board changes offline on two devices, preserve a conflict copy rather than overwriting work. Export as an image; attach an immutable snapshot to an assignment only when that assignment allows it. Shared-board snapshots saved by a teacher become course resources and follow course access permissions.

## Arabic, English, and accessibility

Use translation keys for interface text, a visible language switch, and right-to-left layouts for Arabic. User-authored course text retains its original language; the application does not automatically translate lessons. Use logical layout properties, local date/number presentation, and stable stored timestamps. Display deadlines in the school's configured timezone with a clear timezone label.

Support keyboard navigation, labeled controls, sufficient contrast, and touch-friendly targets. Provide text alternatives for important learning instructions; the whiteboard must not be the only way to read assignment requirements or submit an answer.

## Core data model

Accounts; schools and school settings; school memberships and access requests; classes; class student memberships and teacher assignments; courses, course ownership and course-class assignments; sections and lessons; resource metadata and resource versions; assignments, submissions, attachments, and grades; quizzes, questions, attempts, answers, and grades; lesson completion events; meetings and participant permissions; personal/shared boards, snapshots, and collaboration state; audit events for membership and grade changes.

Uniqueness and foreign-key rules should prevent cross-school class/course assignment and duplicate active membership. Design deletion behavior explicitly: archive educational records by default rather than cascading away submitted work.

## Deployment and configuration

Serve the PWA and API over HTTPS. Use secure session handling, password hashing, authorization checks, validated uploads, and rate limits on registration and access requests. Keep provider secrets server-side; serve private resources through authorized delivery mechanisms. Avoid personal data in application logs and use access-controlled operational logs.

Deployment requires a managed PostgreSQL instance or equivalent database hosting, application hosting, private file storage, the meeting service account, and an email sender for account verification/recovery and teacher invitations. Provision none of these paid resources before the user chooses hosting and supplies account configuration. Development should provide documented environment variables and local substitutes where possible.

Establish an initial deployment capacity and usage budget before production rollout; no school count or meeting concurrency target was supplied. Keep room participant limits, upload limits, and download rendition choices configurable. Load testing must report measured capacity rather than claim an unverified scale.

## Verification required before release

- School isolation tests across API reads/writes, resource access, board rooms, and meeting token issuance.
- Registration -> school request -> approval -> class assignment -> course access.
- Teacher draft -> publish -> student view -> versioned resource update.
- Phone-sized Arabic and English workflows, including forms, meeting controls, and board tools.
- Download materials and a video, disconnect, restart the app, then browse and play them offline.
- Interrupted download, storage exhaustion/eviction, logout cleanup, and reconnect after access revocation.
- Online assignment submission, optional board attachment, grading feedback, and late/closed policies.
- Quiz answer recovery, attempt/time limits, server scoring, and pending manual grading.
- Shared-board teacher permissions and reconnect recovery; offline personal-board saves and conflict copies.
- Embedded meeting admission, microphone/camera controls, screen sharing, audio-only entry, and access denial.
- Progress counts and score summaries match their documented definitions.

## Choices left to the builder

Choose compatible current tool versions, JavaScript conventions, React routing and styling, schema/query tooling, test runners, collaboration primitives, storage adapters, and deployment packaging. Prefer maintained libraries and the simplest implementation that meets the above behavior. These choices may not remove confirmed features or silently add paid services.

Create the implementation plan only after user approval of this design. Plan vertical milestones that eventually deliver all confirmed features; a partial milestone is not completion of the first-version scope.

## Design review

A fresh software-engineering builder review found no important unanswered questions preventing an implementation plan. Deployment capacity, hosting accounts, and budget remain rollout decisions rather than assumed guarantees.

## Reference checks

- PWA offline operation: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation
- Browser storage constraints: https://web.dev/learn/pwa/assets-and-data
- Managed versus self-hosted meetings: https://docs.livekit.io/transport/self-hosting/
- Self-hosting networking requirements: https://docs.livekit.io/transport/self-hosting/deployment/
