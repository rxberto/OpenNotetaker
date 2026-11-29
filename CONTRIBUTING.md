# Contributing to OpenNotetaker

Thanks for helping! OpenNotetaker is a self-hosted, privacy-first project. Please keep that spirit in every change. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

New here? Look for issues labelled [`good first issue`](https://github.com/rxberto/OpenNotetaker/labels/good%20first%20issue). Translations are a great first contribution: copy `apps/web/messages/en.json` to a new file (e.g. `fr.json`), add the code to `UI_LOCALES` and `intlLocale` in `packages/report/src/format.ts`, and extend the parity test in `apps/web/src/lib/messages.test.ts`.

## Getting started

Requires Node 22+, pnpm (`corepack enable`) and ffmpeg (`brew install ffmpeg` / `apt install ffmpeg`) for the worker. Set `AI_PROVIDERS=fixtures` and `STORAGE_DIR=./.data` in `.env` to develop without API keys.

```bash
git clone https://github.com/rxberto/OpenNotetaker.git opennotetaker && cd opennotetaker
pnpm install
cp .env.example .env   # for local dev: DATABASE_URL=postgres://ont:ont@localhost:5432/opennotetaker
pnpm db:up             # Postgres in Docker, on 127.0.0.1:5432
pnpm db:migrate
pnpm dev               # web on http://localhost:3000 + worker
```

## Ground rules

- Read [CLAUDE.md](CLAUDE.md): it is the source of truth for architecture rules and conventions (for humans too).
- New AI/storage/source integrations go in `packages/providers` behind the existing interfaces.
- No telemetry, no content in logs, no LLM-generated HTML rendered in the UI.
- Tests must not call real APIs; use recorded fixtures.
- Use Conventional Commits. One topic per PR.
- UI text always goes through `apps/web/messages/es.json` **and** `en.json`.

## Tests

- `pnpm test`: unit tests (Vitest). Provider adapters use recorded/documented fixtures, never real APIs.
- `pnpm e2e`: end-to-end smoke test against the Docker stack in `AI_PROVIDERS=fixtures` mode (also runs in CI).
- `pnpm screenshots`: regenerates the README images from the real app (see `docs/assets/README.md`).

## Good first contributions

- New transcription providers (Groq, AssemblyAI, local Whisper)
- Translations (`apps/web/messages/*.json`)
- Analysis templates for specific meeting types
- Docs and deployment guides for other platforms

## Reporting bugs

Open an issue with steps to reproduce, your deployment type and logs **with all personal content removed**. For security issues, see [SECURITY.md](SECURITY.md).

## Releases

Versions follow [SemVer](https://semver.org). Pushing a tag `vX.Y.Z` runs `.github/workflows/release.yml`:
multi-arch images (`linux/amd64`, `linux/arm64`) for web and worker go to
`ghcr.io/rxberto/opennotetaker-{web,worker}` tagged `X.Y.Z`, `X.Y` (and `X` from 1.0, `latest` for
stable releases), with SBOM and build provenance, and a GitHub release with generated notes.
