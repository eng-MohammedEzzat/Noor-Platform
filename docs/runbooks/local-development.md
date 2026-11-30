# Local development

Use Node.js 24.2 or later in the 24.x series and npm. Run commands from the repository root. On Windows, use `npm.cmd` if PowerShell blocks the npm script.

1. Run `npm ci`.
2. Copy `.env.example` to `.env`. For PowerShell, run `Copy-Item .env.example .env`.
3. Run `docker compose up -d --wait` to start local development and test PostgreSQL servers. With native PostgreSQL, set `DATABASE_URL` and `TEST_DATABASE_URL` to your local equivalents. Use separate test credentials with permission to create databases.
4. Run `npm run db:migrate` to create the initial tables.
5. Run `npm run dev` and open the URL printed by Vite. The home screen displays the API connection status.

`npm run dev:web` and `npm run dev:api` start the two applications separately. The Vite server forwards `/api` requests to the local Express server. The health endpoint checks that Express can serve requests. Database connectivity and schema are checked separately by the integration suite.

Run the checks with these commands:

```text
npm run typecheck
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

`npm test` reads `TEST_DATABASE_URL` from the environment or `.env`. It creates a randomly named database on the local test server and deletes that database at the end. For Playwright, optionally set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an installed Chromium browser executable.

The backend's local storage adapter writes files under `.local/resources/` when called. Task 5 will connect it to lesson uploads and add the video worker.

## Try account access

With PostgreSQL running and migrations applied, open `http://127.0.0.1:5173/register`. Use a test email such as `learner@example.test` and a password of at least 12 characters. Each verification or password reset request writes a JSON message under `.local/mail/`. Open the newest file for the test email and paste its `link` value into the browser. The mailbox is available only with a loopback development API.

To change the development port, set `WEB_ORIGIN` in `.env` and restart both apps. Vite and the mailbox use that port. Allow a moment for a recovery or resend message to arrive in the mailbox.

Production registration and email link requests require a real sender supplied as `sendAccountEmail` to `createApp`. The bundled server enables the file mailbox only in local development. HTTPS is required for production session cookies.

After development, run `docker compose down` to stop the local services. The development database volume is retained.
