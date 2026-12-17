# syntax=docker/dockerfile:1
# Alpine pinned: 3.25 dropped postgresql16-client (pg_dump must match the Postgres 16 server).
FROM node:22-alpine3.24 AS base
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
# "Recognise my voice" (opt-in): WeSpeaker ResNet34 speaker-embedding model, Apache-2.0,
# https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34 — pinned by checksum.
ARG VOICE_MODEL_URL=https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34/resolve/main/voxceleb_resnet34.onnx
ARG VOICE_MODEL_SHA256=9fea6516d7ad6bf0a76c7689f5a49b65d330fad6dde96c91bb4435ffbfe056a1
RUN mkdir -p /app/models \
  && wget -q -O /app/models/voxceleb_resnet34.onnx "$VOICE_MODEL_URL" \
  && echo "$VOICE_MODEL_SHA256  /app/models/voxceleb_resnet34.onnx" | sha256sum -c -
COPY --from=deps /app /app
COPY packages packages
COPY apps/worker apps/worker
RUN mkdir -p /tmp/opennotetaker /data /backups && chown node:node /tmp/opennotetaker /data /backups && chmod 700 /backups
USER node
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/index.ts"]
