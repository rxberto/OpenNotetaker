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
- **Audit log.** Every change (who, what, when, never the value) is recorded and shown in Settings.
- **Spend cap.** An optional monthly budget pauses processing instead of spending more.
- **Rotation.** `NEW_APP_ENCRYPTION_KEY=… docker compose run --rm -e NEW_APP_ENCRYPTION_KEY worker node --import tsx src/rotate-key.ts`
  re-encrypts everything; then switch `APP_ENCRYPTION_KEY` and restart.

**Limit (true for any self-hosted app):** someone who fully compromises the server (database
_and_ master key) can decrypt the keys. Keep the master key in a Docker secret, restrict access
to the host, set spend limits in each provider's console and rotate keys if you suspect a leak.
