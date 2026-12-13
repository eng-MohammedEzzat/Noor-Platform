# Noor Learning Platform

<img src="frontend/public/noor-mark-v2.svg" width="64" height="64" alt="Noor Learning Platform mark">

Noor is a learning workspace for one school or learning center. Teachers can prepare lessons, assess work, and run live classes. Students can follow courses on a phone or laptop and save course content for times when their connection is weak.

**[Open the live demo](https://noor-platform-pied.vercel.app/login)**

## Demo accounts

The live demo contains a sample school, one class, and published mathematics, science, and Arabic courses. Use either shared account below to explore the corresponding view.

| Role | Email | Password |
| --- | --- | --- |
| Student | `student-b42d6c4b@noor.demo.test` | `8vBWpglH_gY_GLu5Xgh84UudKOCIDHIi` |
| Teacher | `teacher-b42d6c4b@noor.demo.test` | `Jb9dyO2ntV0THDj_i7z9aHCZzqrF5MbY` |

These accounts are public and shared. The teacher account can change demo content, so what you see may differ between visits. Please use fictional information only. The `.demo.test` addresses cannot receive email or password reset messages. If the credentials are rotated, this table must be updated.

## Features

- **Courses and lessons:** Teachers create drafts, organize sections and lessons, attach resources, assign classes, and publish updates. Students browse the published course content.
- **Assessment and progress:** Assignments, submissions, quizzes, grading, lesson completion, and progress views for students and teachers.
- **Live learning:** In-browser meetings use LiveKit. Personal and classroom whiteboards support individual work and shared class work.
- **Learning with limited connectivity:** Students can save selected course content and files for offline access. The interface supports mobile screens, Arabic with right-to-left layout, and English.
- **School access:** Accounts can register and request access to the configured school. Teachers and school administrators have separate permissions.

The demo courses currently contain text lessons. Uploads, video processing, email, and live meetings depend on their configured external services.

## Technology

| Layer | Implementation |
| --- | --- |
| Web | React, Vite, JavaScript |
| API | Node.js, Express, JavaScript |
| Data | PostgreSQL, Prisma Client |
| Video meetings | LiveKit |
| File storage | Private S3-compatible storage in production; local storage in development |
| Deployment | Vercel for the web app; Coolify and Docker Compose for the API and video worker |

The frontend and backend live in separate workspaces. Shared request contracts are in `packages/contracts`.

## Run locally

Use Node.js 24.2 or later in the 24.x series, npm, and Docker Compose.

```bash
npm ci
cp .env.example .env
docker compose up -d --wait
npm run db:migrate
```

Set `PLATFORM_SCHOOL_ID=b42d6c4b-6aae-47b6-ad1a-d72ae5819f1d` in `.env`, then run:

```bash
npm run db:seed:demo
npm run dev
```

Open the URL printed by Vite. The public demo credentials above are for the hosted site; local seed credentials are listed in the [local development guide](docs/runbooks/local-development.md). The local demo seed refuses production and remote databases.

## Project layout

| Path | Purpose |
| --- | --- |
| `frontend/` | React UI, translations, and offline features |
| `backend/src/` | Express API and application modules |
| `backend/worker/` | Lesson video processing worker |
| `backend/prisma/` | Prisma schema |
| `packages/contracts/` | Shared request and validation contracts |
| `docs/runbooks/` | Local setup, deployment, and operations guides |

For production configuration and required services, see the [deployment guide](docs/runbooks/deployment.md). Keep API keys, database credentials, and private storage settings out of Git.
