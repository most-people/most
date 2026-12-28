FROM node:24-bookworm AS build
# Not /app: Vite reads /app/src/x as a path below the project root, so a page's
# file would be taken from the phone app's app/src/x when both exist.
WORKDIR /build

COPY package.json package-lock.json ./
COPY scripts/patch-unixfs-runtime.mjs scripts/patch-hyperswarm-runtime.mjs scripts/patch-hyperdht-runtime.mjs ./scripts/
RUN npm ci

COPY . .
RUN npm run build

FROM node:24-bookworm AS deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY scripts/patch-unixfs-runtime.mjs scripts/patch-hyperswarm-runtime.mjs scripts/patch-hyperdht-runtime.mjs scripts/prune-prebuilds.mjs ./scripts/
# The pages are already built into out/, so the packages used only to build
# them stay out of the image; the server does not import them.
RUN npm ci --omit=dev \
  && npm uninstall --no-save --omit=dev \
    @scalar/api-reference-react \
    @tanstack/react-router \
    @tanstack/react-start \
    @tanstack/react-table \
    jszip \
  && node scripts/prune-prebuilds.mjs

FROM node:24-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV HOME=/data

COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /build/out ./out
COPY --from=build /build/public ./public
COPY --from=build /build/server ./server

RUN mkdir -p /data

COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh

EXPOSE 1976
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server/cli.js", "--host", "0.0.0.0"]
