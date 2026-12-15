FROM node:22-alpine AS base
RUN npm install -g pnpm

# ── Dépendances de prod (structure complète du workspace) ──
FROM base AS deps
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY backend/package.json ./backend/
COPY packages/documents/package.json ./packages/documents/
RUN pnpm install --frozen-lockfile --prod --filter @school/backend... --ignore-scripts

# ── Build (deps complètes incl. dev, puis compile documents → backend) ──
FROM base AS builder
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY tsconfig.base.json ./
COPY backend/package.json ./backend/
COPY packages/documents/package.json ./packages/documents/
RUN pnpm install --frozen-lockfile --filter @school/backend... --ignore-scripts
COPY packages/documents/ ./packages/documents/
COPY backend/ ./backend/
RUN pnpm --filter @school-hub/documents build
RUN pnpm --filter @school/backend build

# ── Production ────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

COPY --from=deps    /app/node_modules                       ./node_modules
COPY --from=deps    /app/backend/node_modules                ./backend/node_modules
COPY --from=deps    /app/packages/documents/node_modules     ./packages/documents/node_modules
COPY --from=builder /app/packages/documents/dist             ./packages/documents/dist
COPY --from=builder /app/packages/documents/fonts            ./packages/documents/fonts
COPY --from=builder /app/packages/documents/package.json     ./packages/documents/package.json
COPY --from=builder /app/backend/dist                         ./backend/dist
COPY --from=builder /app/backend/src/db/migrations            ./backend/migrations
COPY --from=builder /app/backend/package.json                 ./backend/package.json

WORKDIR /app/backend

EXPOSE 3000

# Migrations run before the server accepts traffic. drizzle-kit is a dev
# dependency and absent from this image, so this uses drizzle-orm's own
# migrator. A failing migration aborts startup instead of serving code against
# a schema that does not match it.
CMD ["sh", "-c", "node dist/db/migrate.js && node dist/index.js"]