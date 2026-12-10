# Deployment

## Coolify on the VPS

Use the GitHub repository `https://github.com/eng-MohammedEzzat/Noor-Platform` as a **Git-based Docker Compose Application** in Coolify. Select branch `main`, Base Directory `/`, and Docker Compose Location `/compose.coolify.yaml`. This file builds the `api` and `worker` targets from the root Dockerfile. It exposes only the API through Coolify's proxy; the worker has no public domain or host port.

In Coolify's Domains section, add `https://noor.gazagate.store:3001` to the **api** service. The `:3001` suffix selects the internal container port; visitors still use HTTPS on the normal public port. Point the DNS record for `noor.gazagate.store` to the VPS. Do not attach this hostname to the Vercel frontend project.

Set the Compose variables in Coolify's Environment Variables screen: `DATABASE_URL`, `PLATFORM_SCHOOL_ID`, `RESOURCE_S3_BUCKET`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`. Set `RESOURCE_S3_ENDPOINT` only for a compatible storage provider outside AWS. Keep credential values secret and runtime-only; Coolify's Developer view supports `# coolify: buildtime=false` immediately before a variable. `WEB_ORIGIN` is fixed to `https://noor-platform-pied.vercel.app` in the Compose file; change it if the frontend address changes. The API health check uses `/api/health` for process liveness, while `/api/ready` must be checked after migrations for database and storage readiness.

Deploy the stack, then run the migration once from the API container terminal: `node backend/src/db/migrate.js`. Set up the first school administrator using the bootstrap procedure below. Keep the Vercel deployment protected until `https://noor.gazagate.store/api/ready` returns `ready` and the acceptance checks pass. Production deployment requires PostgreSQL with backups, private object storage, LiveKit, and SMTP; Coolify provides the container deployment and HTTPS proxy, not these application credentials.

## Vercel frontend and VPS API/worker

This split deployment serves the Vite frontend from Vercel and runs the API, shared-board SSE streams, and video worker on the VPS. Create the Vercel project from the repository root; `vercel.json` builds the npm workspace and publishes `frontend/dist`. It rewrites application page routes to `index.html` while leaving `/api` out of that fallback.

The API uses `https://noor.gazagate.store` on the VPS. The first rewrite in `vercel.json` forwards `/api/:path*` to `https://noor.gazagate.store/api/:path*`; the page fallback comes after it. If the API hostname changes, update this rewrite before deploying the frontend.

Authentication, course data, uploads, and shared boards need this API route. Keep the public API hostname behind a TLS reverse proxy. On the VPS, `compose.vps.yaml` binds the API to `127.0.0.1:3001` and runs one video worker. Set `.env.production` on the VPS only (never commit it), using `.env.example` and the production requirements below. The reverse proxy forwards `/api/` to `http://127.0.0.1:3001` without buffering SSE responses and with long read timeouts. Set `WEB_ORIGIN=https://noor-platform-pied.vercel.app`. Use that same domain consistently for login and email links.

Build and start the VPS services with `docker compose -f compose.vps.yaml up -d --build`. Run database migrations once before first traffic with `docker compose -f compose.vps.yaml run --rm api node backend/src/db/migrate.js`; bootstrap the school as described below. Keep the Vercel frontend protected until `https://noor.gazagate.store/api/ready` reports `ready`. Verify login, an uploaded file, a meeting join, and a shared board on the public frontend URL before opening access. The VPS must also reach PostgreSQL, private S3 storage, LiveKit, and SMTP. The local `.env` and demo credentials are not production settings.

For an all-Docker deployment instead, deploy the `web`, `api`, and `worker` targets as separate processes. Put HTTPS termination in front of `web`, route `/api/` to the API through the web proxy, and expose no API or worker port directly to the public internet. Set `API_UPSTREAM=http://api:3001` on the web container where `api` resolves to the private API service. The API listens on `0.0.0.0:3001` in its image.

## One school or learning center

Set `PLATFORM_SCHOOL_ID` to a newly chosen stable UUID on the API. Production API startup refuses a missing or invalid value. The API lists only this school, rejects direct access to other school IDs, and disables the old school-provisioning route. Existing records for other schools remain in PostgreSQL but are unavailable while this setting is active. Keep the same UUID across releases and backups.

After migrations, create the first administrator account through the normal register and email verification flow while ingress access is limited to the operator. Then run `npm run db:bootstrap-school` once as a release job with `DATABASE_URL`, `PLATFORM_SCHOOL_ID`, `SCHOOL_NAME`, `SCHOOL_ADMIN_EMAIL`, and optional `SCHOOL_TIMEZONE` (default `Asia/Hebron`). The command requires a verified administrator account, creates the school and admin membership transactionally, and is safe to rerun. It refuses a demo email in production. Remove the temporary ingress restriction only after the administrator can sign in and `/api/schools/directory` returns that school.

Do not run `db:seed:demo` in production. The demo seed is restricted to a local database and a non-production process; its shared demo password is only for local UI review.

To create two demonstration logins, run `node backend/scripts/provision-production-demo.js` once inside the API container. If the configured school does not exist, this command creates **مدرسة النور التجريبية** using `PLATFORM_SCHOOL_ID`. It creates a separate demo class with one teacher and one student, and prints distinct random passwords only to the interactive terminal. It does not create an administrator or use production email delivery. The `.demo.test` addresses cannot receive password reset mail; run the command with `--rotate` to replace both passwords and revoke their sessions. Running it again without `--rotate` only lists the account addresses. If credentials are intentionally published for a shared demo, update the root README whenever they are rotated, and never use the demo class for real student records.

## Required production services

- PostgreSQL with TLS and automated backups. Set `DATABASE_URL` to its private connection string.
- Private S3 compatible object storage with `RESOURCE_S3_BUCKET` and `AWS_REGION`; set endpoint and credentials through the provider's usual environment or workload identity. The API and worker must use the same bucket. Public bucket access must be disabled.
- Managed LiveKit Cloud. Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`; the URL must be `wss://...livekit.cloud`.
- SMTP with `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`. Port 465 uses implicit TLS; other ports require STARTTLS. Set `WEB_ORIGIN` to the exact public HTTPS origin, without a path.

Keep all secrets in the host's secret store. Use the sample in [`.env.example`](../../.env.example) only as a template. Do not put a populated `.env` into an image or repository. Set `NODE_ENV=production` on the API and worker. The API refuses to start if production configuration is missing. Run one worker replica initially to avoid capacity surprises; the API can scale separately once shared storage and session behavior are verified.

## Release procedure

1. Build immutable images: `docker build --target api -t learning-api:<version> .`, and likewise `worker` and `web`. Publish to the chosen registry.
2. Take a database backup and verify its completion. Pause new writes during a major schema change.
3. Run migrations once, as an explicit release job using the API image with the production `DATABASE_URL`: `node backend/src/db/migrate.js`. Run the school bootstrap job described above for a first installation. Do not start a migration inside every API replica.
4. Roll out API and worker using the same image version. Roll out web with matching frontend assets. Configure ingress HTTPS and private network routes.
5. Probe `GET /api/health` for process liveness and `GET /api/ready` for database and object storage availability. Readiness returns only `ready` or `unavailable`; it never returns connection details. Route traffic only to ready replicas.
6. Exercise the acceptance checklist in [acceptance.md](acceptance.md): account email, access request and approval for the configured school, file upload/download, video conversion, assignment, quiz, progress, meetings and both boards, Arabic/mobile/offline access. Watch 5xx rates, request latency, queue age, worker errors, mail delivery, meeting API failures, storage usage and database connections.
7. If release checks fail, roll back web/API/worker images together. Restore the database only after assessing migration compatibility and following [backup-restore.md](backup-restore.md).

The API uses secure `__Host-` session cookies in production. HTTPS termination must preserve the browser's secure connection. Restrict VPS ingress to the API hostname; set `WEB_ORIGIN` to the browser-facing Vercel hostname. Account email and invitation links carry tokens in URL fragments to avoid sending the token in HTTP requests. Logs omit tokens, credentials and request bodies. Readiness errors are intentionally generic. Cleanup scans at most 25 failed video outputs each hour, protects referenced resources and attachments, and never deletes archival submissions.

## Local substitutes and limits

Loopback development writes account emails into `.local/mail`; it does not send them. Local resource storage is for one-machine development, not multi-replica deployment. A missing LiveKit configuration disables live media joins. Docker image builds require a running Docker engine. This project has no automatic production rollout or alert provider; configure host alerts before a pilot.
