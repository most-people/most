FROM node:24-bookworm AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY scripts/patch-unixfs-runtime.mjs scripts/patch-hyperswarm-runtime.mjs scripts/patch-hyperdht-runtime.mjs ./scripts/
RUN npm ci

COPY . .
RUN npm run build

FROM node:24-bookworm AS deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY scripts/patch-unixfs-runtime.mjs scripts/patch-hyperswarm-runtime.mjs scripts/patch-hyperdht-runtime.mjs scripts/prune-prebuilds.mjs ./scripts/
RUN npm ci --omit=dev && node scripts/prune-prebuilds.mjs

FROM node:24-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOME=/data

COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/out ./out
COPY --from=build /app/public ./public
COPY --from=build /app/server ./server

RUN mkdir -p /data

EXPOSE 1976
CMD ["node", "server/cli.js", "--host", "0.0.0.0"]
