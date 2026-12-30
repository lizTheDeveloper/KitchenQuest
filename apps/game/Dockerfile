# Kitchen Quest web: the built game behind nginx, served at https://play.multiversegames.ai/kitchen-quest/.
# Build context: the repo root (docker-compose.prod.yml). The build compiles content/, recipes/, art/ and data/.
FROM node:22-bookworm-slim AS build
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/game/package.json apps/game/
COPY apps/api/package.json apps/api/
COPY apps/voice/package.json apps/voice/
COPY packages/core/package.json packages/core/
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build -w @kitchenquest/game

FROM nginx:1.27-alpine
COPY apps/game/deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/game/deploy/security-headers.conf apps/game/deploy/common-headers.conf apps/game/deploy/app-headers.conf apps/game/deploy/mode-headers.conf /etc/nginx/kq/
COPY apps/game/deploy/not-in-list.html /usr/share/nginx/kq-mode/
COPY --from=build /repo/apps/game/dist /usr/share/nginx/html
# Classroom mode edits these two strings in the page as it is served (nginx.conf): a build that no longer has them must not ship.
RUN grep -qF '<html lang="en">' /usr/share/nginx/html/index.html && grep -qF 'rel="manifest"' /usr/share/nginx/html/index.html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -qO /dev/null http://127.0.0.1/kitchen-quest/ || exit 1
