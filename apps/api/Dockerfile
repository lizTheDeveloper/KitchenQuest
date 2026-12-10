# Kitchen Quest API (Fastify, run from TypeScript with tsx). Build context: the repo root (docker-compose.prod.yml).
# At boot it applies the migrations and syncs the canon recipes (both idempotent), then serves on PORT.
# It reads data/, content/, recipes/ and docs/compliance/ (notices, processors.json) at boot.
FROM node:22-bookworm-slim
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 NODE_ENV=production PORT=3000
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/game/package.json apps/game/
COPY apps/api/package.json apps/api/
COPY apps/voice/package.json apps/voice/
COPY packages/core/package.json packages/core/
# tsx (a devDependency) runs the server, so the full install.
RUN npm ci --ignore-scripts --include=dev
COPY . .
# Read-only at runtime: the code stays root-owned, the server runs as node.
USER node
WORKDIR /repo/apps/api
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "node --import tsx scripts/migrate.ts && node --import tsx src/recipes/sync-cli.ts && exec node --import tsx src/server.ts"]
