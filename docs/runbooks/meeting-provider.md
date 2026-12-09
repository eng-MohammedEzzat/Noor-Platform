# Managed classroom meetings

Meetings use the pinned official LiveKit server and browser SDKs. The teacher schedules and starts a published course's meeting; students request admission in the application lobby. The lobby never receives a media token. Only the course teacher can admit, deny, remove, or mute a student. Host actions use authenticated application endpoints; browser tokens have no room administration grants.

## Configuration

Set `LIVEKIT_URL=wss://YOUR-PROJECT.livekit.cloud`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` on the API server only. Restart the API after changing these values. Do not put keys or secrets in frontend/Vite variables. The adapter deliberately rejects self-hosted endpoints because strict removal requires Cloud token revocation. An unset provider still permits scheduling and lobby requests; starting/joining media returns `meetingProviderUnavailable`.

`MEETING_CAPACITY` defaults to 30 and accepts integers from 2 through 100, including the teacher. Admission reserves one host place; LiveKit receives the same room limit. This is a configured ceiling, not a measured capacity claim. Existing meetings retain the limit saved when scheduled.

Use HTTPS for the web application outside localhost. Browser camera, microphone, and screen capture require explicit browser permission. Students can join with camera disabled, or with both microphone and camera disabled. Teacher mute only sends `muted: true` for audio tracks and never remotely unmutes a student. No recording or egress is configured.

## Admission and revocation

Credentials last 300 seconds and grant room join, media publication, and subscription only. Data publication and participant metadata updates are disabled. Tokens identify a random meeting participant identity, scoped to a unique room; client-provided host claims are ignored. Tokens are returned only after current school/course authorization and an admitted status check.

LiveKit Cloud's default removal cutoff has a one-minute buffer that can allow a recently issued token to rejoin. The adapter instead supplies `revokeTokenTs` with the next Unix second, rejecting same-second tokens too. API and provider clocks should stay synchronized. Denial/removal is committed before the provider call, so an outage cannot permit new credentials. A failed provider call returns a redacted 503 and remains pending for retry.

The API process checks issued participants every two seconds while running. It rechecks school membership, published course/class visibility, archived state, and the web session bound to the issued credential. Invalid participants are durably removed and sent to Cloud removal. Each participant failure is isolated so other removals continue. Pending removals retry until acknowledged, even after a long outage. After the first successful removal, reconciliation repeats revocation for 11 minutes to cover Cloud's automatically refreshed tokens (up to 10 minutes). These checks run without a lobby or room page polling. An API/provider outage can delay active-media disconnection; authorization still denies future application credentials. Monitor the API's redacted reconciliation failure messages.

Application policy does not readmit denied or removed identities. Schedule a new meeting if a mistakenly removed student must return. A teacher must start the meeting before any join; this does not require that the teacher remain continuously connected.

## Verification

Run against a disposable local PostgreSQL server:

```powershell
$env:TEST_DATABASE_URL='postgres://learning@127.0.0.1:55440/postgres'
npm run test -- tests/integration/meetings.test.js tests/integration/meeting-provider.test.js
npm run test:e2e -- tests/e2e/meetings.spec.js
```

Policy tests use real PostgreSQL and a deterministic fake at the external provider boundary. SDK adapter tests inspect actual signed token claims and explicit removal timestamps without contacting Cloud. Browser tests simulate media and provider signaling. These tests do not verify live video delivery, firewall traversal, browser/device interoperability, or Cloud token revocation.

The configured LiveKit Cloud endpoint accepted an authenticated room listing, and a temporary room was created and deleted successfully. It also accepted revocation for an identity that had not connected. An optional live browser smoke test connected a teacher and student to the same Cloud room with Chrome's fake media devices, verified the student's remote audio track was live, then deleted the room. Run it against disposable PostgreSQL after `npm run build` with `TEST_DATABASE_URL` set:

```powershell
npm run test:meeting-live
```

The regular automated browser tests use simulated media. Real devices, video delivery, and network conditions still need checks. For a broader live check, use two authorized test accounts on HTTPS and record browser versions and results:

1. Teacher schedules/starts; student waits without any media credentials. Confirm a different class cannot enter.
2. Admit the student and connect both browsers. Confirm microphone, explicit camera choice, audio-only participation, screen sharing, reconnection, and adjacent shared board access.
3. Decode a student token locally and verify 300-second lifetime, correct room/identity, media-only grants, and no secrets in API responses.
4. Retain that token privately, remove the student, and attempt direct SDK rejoin with the exact old token immediately, after a network reconnect, and after 10 minutes. All attempts must be rejected. Repeat after Cloud has refreshed a connected token. Do not paste tokens into logs or external decoder sites.
5. Suspend a participant, remove their class assignment, archive their course, and expire/log out their web session in separate cases; confirm the running API removes live access without requiring browser polling.
6. Simulate provider unavailability during removal; new credentials stay denied, and recovery triggers the pending removal. Check configured capacity and confirm teacher mute cannot unmute.

Official references checked during implementation: [server SDK](https://docs.livekit.io/reference/server-sdk-js/), [token lifecycle and Cloud revocation](https://docs.livekit.io/frontends/reference/tokens-grants/), [participant removal and explicit cutoff](https://docs.livekit.io/intro/basics/rooms-participants-tracks/participants/), and [RoomServiceClient API](https://docs.livekit.io/reference/server-sdk-js/classes/RoomServiceClient.html).
