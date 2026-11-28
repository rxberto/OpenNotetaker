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
