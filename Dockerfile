# syntax=docker/dockerfile:1
FROM node:20-alpine AS builder

RUN apk add --no-cache openssl

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build

RUN npm config set fetch-retries 5 && npm install -g pnpm@9.15.4

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY patches ./patches/
COPY scripts/patch-page-flip.mjs ./scripts/patch-page-flip.mjs
COPY prisma ./prisma/
COPY prisma.config.ts ./
COPY src/lib/database-url.ts ./src/lib/database-url.ts

RUN --mount=type=cache,id=storybook-pnpm,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && pnpm install --frozen-lockfile

COPY . .

RUN pnpm build
RUN pnpm prune --prod

FROM node:20-alpine AS runner

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NODE_ENV=production
ENV PERSISTENT_STORAGE_PATH=/storage

RUN npm config set fetch-retries 5 && npm install -g pnpm@9.15.4

COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/next.config.mjs /app/prisma.config.ts ./
COPY --from=builder /app/src/lib/database-url.ts ./src/lib/database-url.ts
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/start.sh ./start.sh
COPY --from=builder /app/docker-entrypoint.sh ./docker-entrypoint.sh
COPY --from=builder /app/scripts ./scripts
RUN chmod +x ./start.sh ./docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["pnpm", "start"]
