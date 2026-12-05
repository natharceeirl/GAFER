# syntax=docker/dockerfile:1
# Imagen de producción del worker (BullMQ + pdfkit). Contexto: la RAÍZ del monorepo.
#   docker build -f apps/worker/Dockerfile -t gafer-worker .
# El worker depende de @gafer/api (base de datos y almacenamiento) y de @gafer/contracts.
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install -g pnpm@11.20.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/contracts/package.json packages/contracts/

FROM base AS build
RUN pnpm install --frozen-lockfile --filter @gafer/worker...
COPY packages/contracts packages/contracts
COPY apps/api apps/api
COPY apps/worker apps/worker
RUN pnpm --filter @gafer/contracts build && pnpm --filter @gafer/api build && pnpm --filter @gafer/worker build

FROM base AS deps
RUN pnpm install --frozen-lockfile --prod --filter @gafer/worker...

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps --chown=node:node /app/apps/worker/node_modules ./apps/worker/node_modules
COPY --from=deps --chown=node:node /app/packages/contracts/node_modules ./packages/contracts/node_modules
COPY --from=build --chown=node:node /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build --chown=node:node /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=build --chown=node:node /app/apps/worker/package.json ./apps/worker/package.json
COPY --from=build --chown=node:node /app/apps/worker/dist ./apps/worker/dist
# Logo de GAFER para el membrete de los PDF: dist/pdf lo busca en ../../assets.
COPY --from=build --chown=node:node /app/apps/worker/assets ./apps/worker/assets
USER node
WORKDIR /app/apps/worker
# Sin servidor HTTP: el worker reescribe un archivo de latido mientras escucha la cola y Redis responde
# (src/salud/latido.ts). Sano = latido de menos de 60 s.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "dist/salud/latido.js"]
CMD ["node", "dist/main.js"]
