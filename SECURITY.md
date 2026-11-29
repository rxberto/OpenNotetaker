# Security Policy

OpenNotetaker stores private conversations, so we take security reports seriously.

## Reporting a vulnerability

**Do not open a public issue.** Use GitHub's private vulnerability reporting ("Security" tab → "Report a vulnerability"). We aim to acknowledge reports within 72 hours and to publish a fix or mitigation within 30 days for confirmed issues.

## Scope

- Authentication/authorization bypass
- Access to another user's recordings, transcripts or chats
- Secret leakage (API keys, OAuth tokens) in logs, responses or images
- Injection via audio metadata, filenames, transcripts or LLM output (XSS, SSRF, command injection through ffmpeg)

## Supported versions

Only the latest minor release receives security fixes until 1.0.

## How API keys are protected

API keys added in **Settings → AI providers** are protected like this:

- **Envelope encryption (AES-256-GCM).** Each key gets its own random data key; the data key is
  wrapped with the master key (`APP_ENCRYPTION_KEY`, or a Docker secret via
  `APP_ENCRYPTION_KEY_FILE`). The master key never touches the database, so a database dump or
  backup only contains ciphertext.
- **Bound to its context.** Both layers use authenticated data (`provider:<name>`): a sealed key
  can't be copied to another provider row or tampered with undetected.
- **Write-only.** Keys never go back to the browser; the UI only shows the last 4 characters and
  whether the provider accepted the key. They are decrypted in memory only when a job needs them
  and are never logged.
- **Admins only + step-up.** Only `ADMIN_EMAILS` (or the first user) can manage providers, and
  changing them requires a Google sign-in within the last 10 minutes.
- **Tamper-proof audit log.** Every change (who, what, when, never the value) is recorded and
  shown in Settings. A database trigger makes the log append-only (no UPDATE, DELETE or
  TRUNCATE, even from the app); the only allowed change is pseudonymising an entry when its
  user is deleted (GDPR erasure).
- **Security alerts.** Every admin gets a push notification whenever a key or the providers
  change, so an unexpected change is noticed at once.
- **Rate limits.** At most 10 sensitive changes per 10 minutes per admin; key tests are limited too.
- **Spend cap.** An optional monthly budget pauses processing instead of spending more.
- **Rotation.** `NEW_APP_ENCRYPTION_KEY=… docker compose run --rm -e NEW_APP_ENCRYPTION_KEY worker node --import tsx src/rotate-key.ts`
  re-encrypts everything; then switch `APP_ENCRYPTION_KEY` and restart.

## Plaud connection

- **No password, ever.** You sign in on Plaud's own page (OAuth 2.1 + PKCE S256, via the
  authorization server of Plaud's official MCP server). Each instance registers itself as a
  public client; there is no shared secret to leak.
- **Tokens sealed per user.** Access and refresh tokens are envelope-encrypted like API keys and
  bound to `integration:plaud:<userId>`: a row copied to another user doesn't decrypt. They are
  re-sealed on master key rotation.
- **OAuth state** (PKCE verifier + state) travels in a 10-minute, encrypted, httpOnly cookie bound
  to the signed-in user; the callback rejects a wrong state, user or expiry.
- **SSRF guard.** The audio URL comes from Plaud's response, so the worker only downloads over
  https from Plaud's storage hosts (`*.amazonaws.com`, `*.plaud.ai`), refuses redirects, enforces
  the size limit while streaming and validates the real format with ffprobe.
- **Read-only.** OpenNotetaker only lists and downloads; it never deletes anything from your Plaud
  cloud. Connect, reconnect and disconnect are recorded in the audit log.
- **Expired sign-in** → the integration shows "Reconnect" and you get a push; nothing is lost.

## Supply chain

- Release images are built by GitHub Actions only after the full CI passes on the tag (lint,
  typecheck, tests, `pnpm audit`, secret scanning, installer dry run and e2e).
- Every third-party action is pinned to a commit SHA (Dependabot proposes updates).
- Images ship with an SBOM and a signed build provenance attestation:
  `gh attestation verify oci://ghcr.io/rxberto/opennotetaker-web:<version> --owner rxberto`.
- `install.sh` validates every input, writes `.env` atomically with mode 600 and never overwrites
  an existing one. Read it before running it.

## Google Drive connection

- **Separate, minimal grant.** Signing in only asks for `openid email profile`. Drive is an
  opt-in connection in Settings with its own consent and only the non-sensitive `drive.file`
  scope: OpenNotetaker can see exclusively the files it created, never the rest of your Drive. If
  Google's granular consent comes back without that scope, the connection is refused.
- **Tokens sealed** (AES-256-GCM, context `integration:google:<userId>`), opened only in memory
  by the worker to refresh them. A revoked or expired grant (`invalid_grant`) sets the connection
  to "Reconnect" and sends one push notification; nothing is retried in a loop.
- **OAuth state** (PKCE S256 verifier + state) travels in a 10-minute encrypted, httpOnly cookie
  bound to the user, scoped to `/api/integrations/google`.
- **Upload sessions pinned.** The resumable-upload URL returned by Google must be on
  `https://www.googleapis.com`; redirects are refused, so the access token never leaves Google.
- **Never purges.** Disconnecting deletes the sealed tokens and revokes the grant at Google;
  files already archived stay in your Drive. The only thing OpenNotetaker ever removes is its own
  old backups (rotation), and it moves them to the Drive **trash** (restorable for 30 days).
- **No content in logs.** Only IDs, counts and HTTP status codes; never file names, titles or tokens.

## Google Calendar

- **Only on explicit confirmation.** Nothing is ever written to a calendar automatically: each
  task/deadline is added from a confirmation dialog. The server rebuilds the event from the
  user's own data (it checks ownership); the browser only sends an opaque item id.
- **Smallest scope available:** `calendar.app.created` — the app can only see and edit the
  secondary "OpenNotetaker" calendar it created, never the user's other calendars.
- Deterministic event ids: retries and repeated clicks update one event, never duplicate it.

## Backups

- **Encrypted before they touch the disk:** `pg_dump` output is streamed through AES-256-GCM
  (key derived with HKDF-SHA256 from `APP_ENCRYPTION_KEY`, or a dedicated
  `BACKUP_ENCRYPTION_KEY`, with a random salt per file). The file in the `backups` volume and the
  copy in Drive are ciphertext only.
- **Integrity-checked restores:** the plaintext is used only after the GCM tag verifies, and a
  file encrypted with another key is rejected with a clear message. `pg_restore` runs in a
  single transaction.
- **Database credentials** are passed to `pg_dump`/`pg_restore` through libpq environment
  variables, never as process arguments.
- **Admins only:** the backups volume is mounted only in the worker; uploading to Drive is an
  admin setting, re-checked by the worker. Old copies go to the Drive trash, never purged.

## Calendar subscription

The optional calendar feed (`/api/calendar/<token>.ics`) can't use your session, because calendar
apps don't sign in: the random token in the URL is the credential. Only its SHA-256 is stored, it
is shown once, and you can rotate or disable it in Settings (audited). The feed is read-only and
only contains titles, dates and links (never transcripts). Your calendar provider will download
it, and a reverse proxy may log the URL: keep access logs private, or don't enable the feed.

## Web hardening

- **Strict Content-Security-Policy** with a per-request nonce and `'strict-dynamic'`: only our own
  scripts run, so injected markup can't execute code or act with your session.
  `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`.
- **Isolation headers:** COOP/CORP same-origin, HSTS, `X-Frame-Options: DENY`, `nosniff`,
  strict referrer and permissions policies.
- **Sessions:** HTTP-only cookies, 7-day lifetime refreshed daily; Google login restricted to
  `ALLOWED_EMAILS`. Server actions are protected against CSRF by Next.js origin checks.
- **Supply chain:** CI runs `pnpm audit` (fails on high/critical) and gitleaks on every push, so a
  vulnerable dependency or a committed secret blocks the build.

**Limit (true for any self-hosted app):** someone who fully compromises the server (database
_and_ master key) can decrypt the keys. Keep the master key in a Docker secret, restrict access
to the host, set spend limits in each provider's console and rotate keys if you suspect a leak.
