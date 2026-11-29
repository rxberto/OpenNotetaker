## What and why

<!-- What does this change and why? Link the issue: Closes #123 -->

## How I tested it

<!-- Commands you ran, screenshots for UI changes (light and dark, mobile if relevant). -->

## Checklist

- [ ] `pnpm lint && pnpm typecheck && pnpm test` pass (and `pnpm e2e` for pipeline/UI changes)
- [ ] New logic has tests; adapters use recorded fixtures (no real API calls in CI)
- [ ] Migrations generated and committed (if the schema changed)
- [ ] Docs updated (`docs/ARCHITECTURE.md`, `docs/DEPLOY.md`, `.env.example`) if behaviour or config changed
- [ ] UI text goes through `messages/es.json` **and** `messages/en.json`
- [ ] No secrets, transcripts or personal data in the diff, logs or screenshots
- [ ] Nothing with external effects happens without explicit user confirmation or an opt-in setting
