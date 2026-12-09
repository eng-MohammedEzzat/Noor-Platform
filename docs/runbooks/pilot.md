# Measured pilot

Agree on the school count, concurrent students/teachers, expected video quality, meeting size, hosting region, cost ceiling, and duration before ordering paid infrastructure or running traffic against a shared deployment. Obtain permission for the target URL and a maintenance window. Run the [acceptance checklist](acceptance.md) with test accounts and private demo materials before inviting students.

The bounded synthetic script `tests/load/pilot.js` measures only anonymous home/liveness/readiness responses. Example: `PILOT_BASE_URL=https://pilot.example PILOT_USERS=20 PILOT_DURATION_SECONDS=120 node tests/load/pilot.js`. It caps users at 1000 and duration at 15 minutes and rejects non-HTTPS remote targets. Record p50/p95/p99, failure count, CPU, memory, database connections, storage errors and network egress. Increase load in agreed steps, with a quiet period between steps. Stop if error rate rises or sessions become unusable.

Then use representative teacher/student accounts for the human workflow: publish a lesson, download a video, reopen offline, sync progress, submit and grade work, take a quiz, join a managed meeting and use the shared board. Measure video conversion time, upload/download speed on weak mobile connections, LiveKit join reliability, email delivery time, and worker backlog separately. The synthetic script does not establish capacity for these actions.

Record browser and OS versions on 360px phones and laptops, Arabic and English, keyboard navigation, and one reconnect after offline use. Mark provider-dependent checks as pending until they have been run against actual accounts and services. Report measured limits, bottlenecks and the agreed next pilot size; do not claim production capacity from a local smoke test.
