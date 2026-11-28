# OpenNotetaker

**Self-hosted AI meeting notes. Bring your own recorder, your own keys, your own server.**

> 🚧 **Status: early development.** The design and roadmap are ready ([docs/PLAN.md](docs/PLAN.md)); the code is being built. Star/watch the repo to follow along, and contributions are welcome.

> OpenNotetaker is an independent open-source project. It is **not affiliated with, endorsed by or sponsored by Plaud Inc.** "Plaud" is a trademark of its owner and is used here only to describe compatibility.

OpenNotetaker turns recordings (from a Plaud device, your phone, or any audio file) into:

- Accurate transcripts with speakers and timestamps
- Summaries, decisions, action items and deadlines
- A visual infographic and conversation analytics (talk time, topics, sentiment)
- A chat to ask questions about one meeting — or across all of them
- Audio archived in **your** Google Drive (or local disk / S3)

Everything runs on your own server. No subscription. You only pay the AI providers for what you use (typically **< €0.50 per hour of audio**), or nothing at all if you stay inside their free monthly allowances.

## How it works

```
Recorder ─► Plaud cloud / iOS Shortcut / Web upload
                    │
                    ▼
            ┌───────────────┐
            │  OpenNotetaker worker  │  detects new audio, normalizes it (ffmpeg)
            └───────┬───────┘
                    ├─► Transcription provider (Mistral Voxtral by default)
                    ├─► LLM provider (Anthropic Claude by default) → structured analysis
                    ├─► Storage (Google Drive / local / S3)
                    └─► Postgres (transcripts, analyses, chats)
                                  │
                                  ▼
                        OpenNotetaker web (Next.js PWA)
```

## Features (roadmap)

| Status   | Feature                                                           |
| -------- | ----------------------------------------------------------------- |
| 🟡 MVP   | Upload audio (web, iOS Shortcut, API token)                       |
| 🟡 MVP   | Transcription with diarization (Mistral Voxtral)                  |
| 🟡 MVP   | Analysis: summary, action items, deadlines, people, topics        |
| 🟡 MVP   | Infographic rendered from structured data (no LLM-generated HTML) |
| ⚪ Next  | Automatic import from Plaud cloud                                 |
| ⚪ Next  | Chat per recording + global search across meetings                |
| ⚪ Next  | Google Drive archive, Google Calendar for deadlines, web push     |
| ⚪ Later | Local Whisper provider (fully offline), multi-user, vector search |

## Quick start (self-host)

```bash
git clone https://github.com/rxberto/OpenNotetaker.git opennotetaker && cd opennotetaker
cp .env.example .env        # fill in your keys
docker compose up -d --build
```

Full guide: [docs/DEPLOY.md](docs/DEPLOY.md).

## Bring your own everything

OpenNotetaker is **only the code**. There is no hosted service, no account with us and no shared keys. Each person who uses it brings:

- **Their own server** (any VPS or home server with Docker)
- **Their own transcription key** (Mistral by default) — billed by the provider to them
- **Their own LLM key** (Anthropic Claude by default) — billed by the provider to them
- **Their own storage** (their Google Drive, local disk or S3)

Your recordings never touch the OpenNotetaker maintainers' infrastructure.

## Requirements

- A Linux server with Docker (2 vCPU / 2 GB RAM is plenty; OpenNotetaker does not run AI models locally by default)
- A Mistral API key (transcription) and an Anthropic API key (analysis) — providers are pluggable
- Optional: a Google Cloud OAuth client (login, Drive, Calendar)

## Privacy

Your recordings contain other people's voices. Read [docs/PRIVACY.md](docs/PRIVACY.md) before recording anyone. OpenNotetaker sends no telemetry.

## Docs

- [docs/PLAN.md](docs/PLAN.md) — roadmap and phases
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — components, data model, pipeline
- [docs/DEPLOY.md](docs/DEPLOY.md) — deployment
- [docs/PROMPTS.md](docs/PROMPTS.md) — analysis schema and prompts
- [docs/PRIVACY.md](docs/PRIVACY.md) — privacy and GDPR notes
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md)

## License

[AGPL-3.0](LICENSE). You can use, modify and self-host OpenNotetaker freely. If you offer a modified version as a network service, you must publish your changes.
