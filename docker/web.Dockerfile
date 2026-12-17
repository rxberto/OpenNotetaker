# syntax=docker/dockerfile:1
FROM node:22-alpine3.24 AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/config/package.json packages/config/
COPY packages/db/package.json packages/db/
COPY packages/providers/package.json packages/providers/
COPY packages/prompts/package.json packages/prompts/
COPY packages/audio/package.json packages/audio/
COPY packages/report/package.json packages/report/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter @opennotetaker/web...
COPY packages packages
COPY apps/web apps/web
RUN pnpm --filter @opennotetaker/web build

FROM node:22-alpine3.24 AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# ffprobe validates the real format of every upload.
RUN apk add --no-cache ffmpeg && mkdir -p /data && chown node:node /data
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
