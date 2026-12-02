# syntax=docker/dockerfile:1
# Multi-stage build for the Next.js standalone server. Docker Engine on Linux (no Docker Desktop).
#
# Networks with TLS inspection: pass the inspecting CA as a build secret (never stored in the image):
#   docker compose build --secret id=build_ca,src=/path/ca.crt   (see docs/deployment.md)
FROM node:22-alpine AS base
RUN --mount=type=secret,id=build_ca,required=false \
    if [ -s /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN --mount=type=secret,id=build_ca,required=false \
    if [ -s /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# `next build` imports the Prisma client module, which needs a URL but never connects: give the
# build step a placeholder (not kept in the image — the real one comes from .env at run time)
RUN pnpm prisma generate && DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 TZ=Asia/Bangkok
# node:22-alpine already has busybox wget (health check) and Node resolves TZ through ICU: no apk needed
RUN addgroup -S app && adduser -S app -G app
# standalone server + static assets
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
# `prisma migrate deploy` runs at start-up: it needs the CLI, schema, migrations and config
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/prisma.config.ts ./prisma.config.ts
# first-install seeding runs inside the image: `tsx prisma/seed-base.ts` needs the sources and paths
COPY --from=build --chown=app:app /app/src ./src
COPY --from=build --chown=app:app /app/tsconfig.json ./tsconfig.json
COPY --from=build --chown=app:app /app/scripts ./scripts
COPY --from=build --chown=app:app /app/package.json ./package.json
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --chown=app:app docker/entrypoint.sh ./entrypoint.sh
RUN mkdir -p /app/data/uploads && chown -R app:app /app/data
USER app
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
ENTRYPOINT ["sh", "./entrypoint.sh"]
