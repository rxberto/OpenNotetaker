# syntax=docker/dockerfile:1
FROM node:26-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/worker/package.json apps/worker/
COPY packages/core/package.json packages/core/
COPY packages/config/package.json packages/config/
COPY packages/db/package.json packages/db/
COPY packages/providers/package.json packages/providers/
COPY packages/prompts/package.json packages/prompts/
COPY packages/audio/package.json packages/audio/
COPY packages/report/package.json packages/report/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter @opennotetaker/worker...

FROM base AS runner
ENV NODE_ENV=production
# ffmpeg/ffprobe: probe, normalize and chunk audio before transcription.
# postgresql16-client: pg_dump/pg_restore for the nightly encrypted backups (same major as the db).
RUN apk add --no-cache ffmpeg postgresql16-client
COPY --from=deps /app /app
COPY packages packages
COPY apps/worker apps/worker
RUN mkdir -p /tmp/opennotetaker /data /backups && chown node:node /tmp/opennotetaker /data /backups && chmod 700 /backups
USER node
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/index.ts"]
