<div align="center">

**English** · [Español](README.es.md)

<img src="docs/assets/hero.png" alt="OpenNotetaker: your meetings, transcribed, summarized and searchable, on your own server" width="100%">

<sub><i>Real screenshot of the recording view, with the sample meeting from <code>AI_PROVIDERS=fixtures</code>.</i></sub>

# OpenNotetaker

### The open-source, self-hosted AI notetaker. No subscription.

Turn any recording (from a Plaud device, your phone or any audio file) into a transcript with speakers,<br>
a summary, action items, deadlines and a chat that answers questions about **all** your meetings.

[![CI](https://github.com/rxberto/OpenNotetaker/actions/workflows/ci.yml/badge.svg)](https://github.com/rxberto/OpenNotetaker/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Self-hosted](https://img.shields.io/badge/self--hosted-docker%20compose-2496ED?logo=docker&logoColor=white)](docs/DEPLOY.md)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](tsconfig.base.json)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[**Video**](#-see-it-in-30-seconds) · [**Quick start**](#-quick-start) · [**Features**](#-features) · [**How it works**](#-how-it-works) · [**Costs**](#-what-does-it-cost) · [**Roadmap**](#-roadmap) · [**FAQ**](#-faq)

</div>

---

> [!TIP]
> **Ready to self-host.** Upload audio (web, iOS Shortcut or API) and get speaker-labelled transcripts, an executive summary, tasks, "For you" blocks, an infographic, conversation analytics and a branded PDF report, with push notifications when it's done. Works with Claude, Mistral Voxtral and ElevenLabs Scribe. **Connect your Plaud once and recordings arrive on their own** (record → Plaud cloud → your server → push notification). Ask questions across all your meetings, or just the ones you pick, and track every task in one place. ⭐ Star the repo to follow along.

## 🎬 See it in 30 seconds

<a href="docs/assets/opennotetaker-tour.mp4"><img src="docs/assets/video-poster.jpg" alt="Watch the 30-second tour: record with Plaud, it syncs on its own, transcript, summary, questions with the exact minute, Google Calendar and more" width="100%"></a>

<sub><i>Real app, real screens (narrated in Spanish, 0:30). Plaud syncs on its own → speaker-labelled transcript → summary and key figures → ask with the exact minute → Google Calendar, only when you confirm → and much more.</i></sub>

## 🤔 Why OpenNotetaker?

AI voice recorders are great hardware, but the software behind them usually means **a monthly subscription, minute caps and your conversations on someone else's servers**. OpenNotetaker is the software half, open source, running on **your** server:

|                  | Typical AI recorder subscription            | **OpenNotetaker**                                                                                 |
| ---------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 💸 Price         | Monthly or yearly fee, on top of the device | **Free software.** You pay the AI provider only for what you use (≈ €1–3/month for 10 h of audio) |
| ⏱️ Limits        | Minutes per month depending on your plan    | **No caps**, only your provider's spending limit                                                  |
| 🔐 Your data     | Stored in the vendor's cloud                | **Your Postgres, your Drive.** No telemetry, no accounts with us                                  |
| 🧠 AI models     | Whatever the vendor picked                  | **Your choice.** Mistral Voxtral + Claude by default; providers are pluggable                     |
| 🔎 Search & chat | Per recording, if at all                    | **Across all your meetings**, with citations to the exact minute                                  |
| 🧩 Extensible    | Closed                                      | **AGPL open source.** Add providers, templates and integrations                                   |

## ✨ Features

|     | Feature                                                                                                                                                                                                                                                                                                                                                                                                   | Status     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 🎙️  | **Any audio source**: web upload, iOS Shortcut (share from the Plaud app or Voice Memos), API token                                                                                                                                                                                                                                                                                                       | ✅ Phase 1 |
| 📝  | **Transcription with speakers and timestamps** (Mistral Voxtral by default, or ElevenLabs Scribe), long audio chunked automatically                                                                                                                                                                                                                                                                       | ✅ Phase 1 |
| 🧠  | **Structured analysis**: TL;DR, decisions, action items with owner and due date, deadlines, commitments, people, amounts                                                                                                                                                                                                                                                                                  | ✅ Phase 1 |
| 📊  | **Infographic + analytics**: talk time per speaker, topics timeline, key figures (rendered from JSON, never LLM HTML)                                                                                                                                                                                                                                                                                     | ✅ Phase 1 |
| ✨  | **"For you" blocks that adapt to each conversation**: a follow-up email after a sales call, a candidate scorecard after an interview, study questions after a class, risks, key quotes…                                                                                                                                                                                                                   | ✅         |
| 💬  | **Chat with each recording**: answers cite the exact minute (click to jump); select any text and **"Ask about this"** ([screenshot](docs/assets/screenshots/recording-chat.png))                                                                                                                                                                                                                          | ✅         |
| 🎧  | **Listen anywhere in the app**: playback keeps going while you browse, mini-player (pill on mobile), lock-screen / headset controls, resumes where you left off, 1×–2×                                                                                                                                                                                                                                    | ✅         |
| 📄  | **Branded PDF of the whole conversation**: summary, figures, tasks, deadlines, "for you" blocks, talk time and full transcript ([see an example](docs/assets/examples/informe-ejemplo.pdf))                                                                                                                                                                                                               | ✅         |
| 🎯  | **It adapts to you**: student, executive, sales, lots of phone calls, professional with clients… plus your context and glossary                                                                                                                                                                                                                                                                           | ✅         |
| 🔔  | **Push notifications** (installed PWA, iPhone too) when a recording is ready                                                                                                                                                                                                                                                                                                                              | ✅         |
| 🔄  | **Automatic import from Plaud**: sign in to Plaud once (OAuth, no password stored); new recordings are fetched every 5 min, processed and pushed to your phone, or, if you turn off automatic processing, kept until you tap "Generate" ([screenshot](docs/assets/screenshots/plaud-connect.png)). Uses Plaud's official sign-in; tested end-to-end against a simulated Plaud, real-account check pending | ✅ beta    |
| 💬  | **Chat across all your meetings**: answers link to the recording and the exact minute; ask all of them or pick some ([screenshot](docs/assets/screenshots/chat-global.png))                                                                                                                                                                                                                               | ✅         |
| 🔎  | **Search everything** (⌘K): accent-insensitive, finds word variants, shows the exact moments highlighted and jumps to that minute ([screenshot](docs/assets/screenshots/search.png))                                                                                                                                                                                                                      | ✅         |
| ✅  | **Tasks & deadlines board**: every task from every recording, by urgency, filter by owner ([screenshot](docs/assets/screenshots/tasks.png))                                                                                                                                                                                                                                                               | ✅         |
| 📅  | **Deadlines in your calendar**: add any deadline to Google/Apple/Outlook in one tap, or subscribe once with a private, revocable link and they appear on their own (no Google permissions needed)                                                                                                                                                                                                         | ✅         |
| 📁  | **Google Drive archive** (optional, off by default): each finished recording lands in `OpenNotetaker/YYYY-MM-DD – Title/` with the audio, a Markdown note and the PDF. Only the `drive.file` permission; never deletes anything ([screenshot](docs/assets/screenshots/drive-archive.png))                                                                                                                 | ✅         |
| 🗓️  | **Google Calendar, only when you confirm**: one tap on a task or deadline, check the event, "Add". It goes into its own "OpenNotetaker" calendar; your other calendars are never touched ([screenshot](docs/assets/screenshots/calendar-confirm.png))                                                                                                                                                     | ✅         |
| 💾  | **Nightly encrypted backups**: `pg_dump` encrypted with AES-256-GCM before it touches the disk, 14 daily + 8 weekly, optionally to your Drive; one-command restore tested in CI ([screenshot](docs/assets/screenshots/backups.png))                                                                                                                                                                       | ✅         |
| 📱  | **Installable PWA** for iPhone/Android, light & dark UI that follows your system                                                                                                                                                                                                                                                                                                                          | ✅ Done    |
| 🔐  | **Google login + allow-list**, encrypted tokens, strict headers, no content in logs                                                                                                                                                                                                                                                                                                                       | ✅ Done    |
| 🛡️  | **API keys managed in Settings, hardened**: envelope encryption, write-only keys, admins + recent sign-in, tamper-proof audit log, push alerts, strict CSP ([SECURITY.md](SECURITY.md))                                                                                                                                                                                                                   | ✅         |
| 💰  | **Cost ledger**: see what each recording cost you                                                                                                                                                                                                                                                                                                                                                         | ✅ Phase 1 |
| 📈  | **Spend dashboard**: monthly cap with a live gauge, daily and monthly charts, cost per audio hour, by provider ([screenshot](docs/assets/screenshots/usage.png))                                                                                                                                                                                                                                          | ✅         |

## 📸 Screenshots

<img src="docs/assets/demo.gif" alt="Demo: home, a recording, For you, asking a question, tasks and adding one to Google Calendar with confirmation" width="100%">
<sub>From the recording to your calendar: summary, "For you", a question answered with the exact minute, and a task added to Google Calendar after you confirm it</sub>

**Real screenshots** of the current build: the sample meeting shown here is what you get with `AI_PROVIDERS=fixtures` (no API keys needed). Light and dark mode follow your system. The UI is available in **English and Spanish** (it follows your browser, or pick it in Settings); the sample meeting in these screenshots is in Spanish.

<img src="docs/assets/screenshots/recording-summary.png" alt="Recording view: player, TL;DR, key points, decisions, key figures">
<sub>Recording view: player with clickable timestamps everywhere, TL;DR, key points, decisions and key figures</sub>

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/recording-infographic.png" alt="Infographic generated from the analysis"></td>
    <td width="50%"><img src="docs/assets/screenshots/recording-tasks.png" alt="Tasks with owners, due dates, deadlines and commitments"></td>
  </tr>
  <tr>
    <td><sub><b>Infographic</b>: headline, key figures, highlights, next steps, topics and who spoke (drawn from validated JSON)</sub></td>
    <td><sub><b>Tasks</b>: owner, due date (overdue / soon), deadlines and who promised what to whom. Tick them off</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/recording-insights.png" alt="For you: adaptive blocks such as a ready-to-send follow-up email"></td>
    <td><a href="docs/assets/examples/informe-ejemplo.pdf"><img src="docs/assets/screenshots/recording-mobile.png" alt="Recording on mobile" width="60%"></a></td>
  </tr>
  <tr>
    <td><sub><b>For you</b>: blocks chosen for this conversation (here: a follow-up email ready to send, what the client asked for, risks, key quotes)</sub></td>
    <td><sub><b>Mobile</b>, ChatGPT-style. Every recording also exports to a <a href="docs/assets/examples/informe-ejemplo.pdf">branded PDF</a></sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/recording-transcript.png" alt="Transcript with speakers and search"></td>
    <td><img src="docs/assets/screenshots/recording-analytics.png" alt="Talk time, turns, topics and sentiment"></td>
  </tr>
  <tr>
    <td><sub><b>Transcript</b> by speaker, searchable; click any sentence to jump there in the audio</sub></td>
    <td><sub><b>Analytics</b>: talk time and turns per person (computed locally), topics and tone</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="64%"><img src="docs/assets/screenshots/home.png" alt="Home: upload composer and your recordings"></td>
    <td width="18%"><img src="docs/assets/screenshots/recording-mobile.png" alt="Recording on mobile"></td>
    <td width="18%"><img src="docs/assets/screenshots/home-mobile.png" alt="Home on mobile, light mode"></td>
  </tr>
  <tr>
    <td><sub>Home: drop an audio anywhere on the page, follow its progress live</sub></td>
    <td colspan="2"><sub>Mobile / installed PWA, dark and light</sub></td>
  </tr>
</table>

### 🔌 Integrations

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/drive-archive.png" alt="Google Drive archive settings"></td>
    <td width="50%"><img src="docs/assets/screenshots/calendar-confirm.png" alt="Confirm before adding a task to Google Calendar"></td>
  </tr>
  <tr>
    <td><sub><b>Google Drive</b>: optional archive of every recording (audio + Markdown + PDF), only the <code>drive.file</code> permission</sub></td>
    <td><sub><b>Google Calendar</b>: nothing is added until you confirm it, event by event</sub></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/backups.png" alt="Encrypted nightly backups"></td>
    <td><img src="docs/assets/screenshots/plaud-connect.png" alt="Connect Plaud"></td>
  </tr>
  <tr>
    <td><sub><b>Backups</b>: encrypted every night, rotated, optionally in your Drive</sub></td>
    <td><sub><b>Plaud</b>: sign in once, recordings arrive on their own</sub></td>
  </tr>
</table>

<details>
<summary><b>Login screen</b></summary>
<br>
<img src="docs/assets/screenshots/login.png" alt="Login with Google">
</details>

### 💬 Chat across meetings

<img src="docs/assets/screenshots/chat-global.png" alt="Chat across all meetings with citations to the exact minute">
<sub><b>Chat across meetings</b>: every answer links to the recording and the exact minute</sub>

## 🧭 How it works

```mermaid
flowchart LR
    subgraph IN["🎙️ Audio in"]
        P["Plaud device<br/>→ Plaud cloud"]
        S["iOS Shortcut<br/>(share sheet)"]
        U["Web upload<br/>(drag & drop)"]
    end

    subgraph SRV["🖥️ Your server · docker compose"]
        W["Worker<br/>pg-boss queue · ffmpeg"]
        DB[("Postgres<br/>transcripts · analyses · chats")]
        WEB["Web app<br/>Next.js PWA"]
    end

    subgraph AI["🤖 Your AI keys"]
        STT["Transcription<br/>Mistral Voxtral"]
        LLM["Analysis & chat<br/>Claude"]
    end

    ST[("📁 Your storage<br/>Drive · disk · S3")]

    P --> W
    S --> WEB
    U --> WEB
    WEB --> DB
    W <--> DB
    W --> STT
    W --> LLM
    W --> ST
    WEB --> YOU(("📱 You"))
```

Every recording moves through an **idempotent pipeline**: each step can be retried without paying twice or duplicating data. If your provider quota runs out, the recording waits in `quota_blocked` and resumes when it resets.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> discovered
    discovered --> downloading
    downloading --> stored
    stored --> transcribing
    transcribing --> transcribed
    transcribed --> analyzing
    analyzing --> done
    done --> analyzing: new prompt version
    transcribing --> quota_blocked: 402 / quota
    quota_blocked --> transcribing: quota resets
    analyzing --> failed: fatal error
    failed --> analyzing: retry
```

## 💶 What does it cost?

OpenNotetaker is free. You only pay the AI providers you choose, directly, at their API prices. Estimate for **~10 hours of audio per month**:

| Item                                                          | Cost                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Server                                                        | €0 extra if you already have one (2 vCPU / 2–4 GB is plenty; no local AI by default) |
| Transcription (Mistral Voxtral Small 3, $0.004/min ≈ €0.22/h) | ≈ €2.20, often covered by Mistral's included monthly allowance                       |
| Analysis + chat (Claude, ≈ €0.05–0.15 per hour of audio)      | ≈ €1–3                                                                               |
| **Total**                                                     | **≈ €1–3 / month**                                                                   |

Set a spending cap in each provider's console and OpenNotetaker can never surprise you. Each recording's cost is recorded in the app.

## 🚀 Quick start

**You need:** a Linux server (or your computer) with Docker, a Google OAuth client for login, and API keys for [Mistral](https://console.mistral.ai) and [Anthropic](https://console.anthropic.com) (you add them later in **Settings**, encrypted at rest).

**One command** (published multi-arch images, amd64 + arm64):

```bash
curl -fsSL https://raw.githubusercontent.com/rxberto/OpenNotetaker/main/install.sh -o install.sh
less install.sh            # it's short: read it first
bash install.sh --domain notes.example.com --emails you@gmail.com
```

It writes `.env` with fresh random secrets (never overwrites yours), pulls the images and starts the stack.

**Or from source:**

```bash
git clone https://github.com/rxberto/OpenNotetaker.git opennotetaker && cd opennotetaker
cp .env.example .env        # fill in the secrets (each variable is documented inside)
docker compose up -d --build
```

Open `http://localhost:3100` (or put it behind your reverse proxy) and sign in with Google. The database migrates itself on first boot.

> [!TIP]
> **Try it before adding API keys:** set `AI_PROVIDERS=fixtures` in `.env`. Every audio you upload returns a sample meeting, so you can see the whole flow for free. Switch to `live` when you're ready.

📖 **Full guide:** [docs/DEPLOY.md](docs/DEPLOY.md). It covers the server, Google Cloud, Nginx/Caddy/Traefik, HTTPS, the iOS Shortcut, installing the PWA, backups and updates.

🖥️ **No domain? Sharing a VPS with another app?** [docs/DEPLOY-VPS.md](docs/DEPLOY-VPS.md) is how the author runs it: a small VPS that already hosts another app, Tailscale Funnel for HTTPS without opening ports, and a free Vercel URL in front (EU region). Extra cost: €0. _(Guide in Spanish.)_

<details>
<summary><b>🔑 Generate the secrets</b></summary>

```bash
openssl rand -base64 32   # APP_ENCRYPTION_KEY (encrypts OAuth tokens at rest)
openssl rand -base64 32   # AUTH_SECRET
openssl rand -hex 24      # POSTGRES_PASSWORD (also put it inside DATABASE_URL)
```
</details>

## 🧳 Bring your own everything

OpenNotetaker is **only the code**. There is no hosted service, no account with us and no shared keys.

- 🖥️ **Your server**: any VPS or home server with Docker. Postgres is never exposed outside Docker.
- 🗝️ **Your keys**: Mistral and Anthropic bill you directly. Swap providers behind clean interfaces.
- 📁 **Your storage**: your Google Drive, local disk or S3.
- 🙈 **Zero telemetry**: your recordings never touch the maintainers' infrastructure.

## 🔒 Privacy & security

- **No content in logs, ever.** Only IDs, durations, statuses and costs. Content fields are also redacted automatically.
- **Secrets encrypted at rest** (AES-256-GCM). Login restricted to an email allow-list.
- **LLM output is never rendered as HTML.** The infographic is drawn by our own components from validated JSON.
- **Nothing with external effects happens by default.** Calendar events and deleting audio from Plaud need your explicit confirmation.
- Recording other people has legal implications. Read [docs/PRIVACY.md](docs/PRIVACY.md) (GDPR notes included).

Found a vulnerability? See [SECURITY.md](SECURITY.md).

## 📍 Roadmap

| Phase                 | What you get                                                                                                                        | Status   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------- |
| **0 · Foundation**    | Monorepo, DB schema, Google login, job queue, Docker, CI, app shell                                                                 | ✅ Done  |
| **1 · Core pipeline** | Upload → transcription → analysis → recording view + infographic + costs                                                            | ✅ Built |
| **2 · Plaud import**  | Automatic import from Plaud cloud (iOS Shortcut as plan B)                                                                          | ✅ beta  |
| **3 · Chat & search** | Chat per recording and across all meetings (or the ones you pick), full-text search with ⌘K, citations                              | ✅       |
| **4 · Integrations**  | Google Drive archive, Google Calendar (with confirmation), web push, encrypted nightly backups                                      | ✅       |
| **5 · Launch**        | English UI, one-command installer, GHCR images (amd64 + arm64), docs and demo                                                       | ✅       |
| **Later**             | Local Whisper (100% offline), more providers (Groq, OpenAI-compatible, Ollama), multi-user, semantic search, Notion/Obsidian export | 💡       |

Details: [docs/PLAN.md](docs/PLAN.md).

## 🛠️ Tech stack

| Layer        | Tech                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------ |
| Web          | Next.js 16 (App Router, RSC) · React 19 · Tailwind v4 · shadcn/ui · next-intl · PWA        |
| Auth         | Auth.js v5 (Google) + email allow-list                                                     |
| Worker       | Node 22 · pg-boss (queue on Postgres, no Redis) · ffmpeg                                   |
| Data         | Postgres 16 · Drizzle ORM · `tsvector` full-text search                                    |
| AI (default) | Mistral Voxtral or ElevenLabs Scribe (speech-to-text) · Anthropic Claude (analysis & chat) |
| Quality      | TypeScript strict · Zod at every boundary · Biome · Vitest · GitHub Actions                |

Architecture deep dive: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Prompts and analysis schema: [docs/PROMPTS.md](docs/PROMPTS.md).

## 🧑‍💻 Development

```bash
corepack enable                 # pnpm
pnpm install
cp .env.example .env            # DATABASE_URL=postgres://ont:ont@localhost:5432/opennotetaker
pnpm db:up && pnpm db:migrate   # Postgres in Docker
pnpm dev                        # web on http://localhost:3000 + worker
pnpm lint && pnpm typecheck && pnpm test
```

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [CLAUDE.md](CLAUDE.md) (the project's ground rules). Good first contributions: new transcription providers, translations, analysis templates, deployment guides.

## ❓ FAQ

<details>
<summary><b>Do I need a Plaud device?</b></summary>

No. Any audio file works: phone voice memos, a Zoom export, any recorder. Plaud is supported because many people already own one and want to keep using it without the subscription.
</details>

<details>
<summary><b>Is this affiliated with Plaud?</b></summary>

No. OpenNotetaker is an independent open-source project, **not affiliated with, endorsed by or sponsored by Plaud Inc.** "Plaud" is a trademark of its owner and is only used to describe compatibility.
</details>

<details>
<summary><b>Can it run 100% offline?</b></summary>

Not yet. Transcription and analysis use cloud APIs by default because they are cheap and accurate. A local Whisper provider and local LLMs (Ollama) are on the roadmap. The provider interfaces are already in place.
</details>

<details>
<summary><b>Which languages does it support?</b></summary>

Transcription and analysis work in many languages (Voxtral and Claude are multilingual). The UI is in English and Spanish (it follows your browser, or pick it in Settings). Translations to other languages are welcome: add a file to `apps/web/messages/`.
</details>

<details>
<summary><b>Can my team use it?</b></summary>

Today it is designed for one person (or a few allow-listed accounts) per instance. Multi-user workspaces are on the roadmap.
</details>

## 📄 License

[AGPL-3.0](LICENSE). Use, modify and self-host it freely. If you offer a modified version as a network service, you must publish your changes.

<div align="center">
<br>
<sub>Built in the open. If OpenNotetaker saves you a subscription, consider giving it a ⭐</sub>
</div>
