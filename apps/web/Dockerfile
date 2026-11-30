# syntax=docker/dockerfile:1
# Web estática servida por Caddy (HTTPS automático). Contexto: la RAÍZ del monorepo.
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
COPY --from=build /app/apps/web/dist /srv
COPY infra/prod/caddy/Caddyfile /etc/caddy/Caddyfile
EXPOSE 80 443
