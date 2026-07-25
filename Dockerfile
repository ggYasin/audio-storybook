FROM node:20-alpine AS builder

RUN apk add --no-cache openssl python3 make g++ || (sleep 2 && apk add --no-cache openssl python3 make g++)

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm config set fetch-retries 5 && npm install -g pnpm@9.15.4

COPY package.json pnpm-lock.yaml ./
COPY prisma ./prisma/
COPY prisma.config.ts ./

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NODE_ENV=production
ENV PERSISTENT_STORAGE_PATH=/storage

RUN npm config set fetch-retries 5 && npm install -g pnpm@9.15.4

COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/next.config.mjs /app/prisma.config.ts ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/start.sh ./start.sh
COPY --from=builder /app/docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./start.sh ./docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["pnpm", "start"]
