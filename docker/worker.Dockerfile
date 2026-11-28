# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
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
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter @opennotetaker/worker...

FROM base AS runner
ENV NODE_ENV=production
COPY --from=deps /app /app
COPY packages packages
COPY apps/worker apps/worker
RUN mkdir -p /tmp/opennotetaker && chown node:node /tmp/opennotetaker
USER node
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/index.ts"]
