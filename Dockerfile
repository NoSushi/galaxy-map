# --- Build stage: full toolchain, dev dependencies, Vite + esbuild -----------
FROM node:24.22.1-bookworm AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build \
 && npm prune --omit=dev --no-audit --no-fund

# --- Runtime stage: only what the server needs to run ------------------------
FROM node:24.22.1-bookworm-slim

# ImageMagick converts uploaded map overlays to WebP (server/image-conversion.ts).
RUN apt-get update \
 && apt-get install -y --no-install-recommends imagemagick \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
WORKDIR /app

COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist

# Mount point for editor uploads (see docker-compose.yml).
RUN mkdir -p /app/uploads && chown node:node /app/uploads

# Don't run as root inside the container.
USER node

EXPOSE 5000

CMD ["node", "dist/index.cjs"]
