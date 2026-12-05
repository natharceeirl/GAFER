# syntax=docker/dockerfile:1
# Web estática servida por Caddy. Contexto: la RAÍZ del monorepo.
# Por defecto Caddy es además el proxy de borde con HTTPS automático (infra/prod/docker-compose.yml); con
# --build-arg CADDYFILE=infra/prod/caddy/Caddyfile.dokploy solo sirve la SPA en :80 (Dokploy/Traefik).
#   docker build -f apps/web/Dockerfile -t gafer-web .
# VITE_API_URL vacío = la web llama a /api en su mismo origen (Caddy enruta /api hacia la API).
ARG NODE_IMAGE=node:22-bookworm-slim
ARG CADDY_IMAGE=caddy:2

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@11.20.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile --filter @gafer/web...
COPY packages/contracts packages/contracts
COPY apps/web apps/web
ARG VITE_API_URL=
ENV VITE_API_URL=${VITE_API_URL}
RUN pnpm --filter @gafer/contracts build && pnpm --filter @gafer/web build

FROM ${CADDY_IMAGE} AS runtime
# CADDYFILE elige la configuración: la de borde con HTTPS (por defecto) o la de Dokploy, que solo sirve la SPA en :80.
ARG CADDYFILE=infra/prod/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
COPY ${CADDYFILE} /etc/caddy/Caddyfile
EXPOSE 80 443
