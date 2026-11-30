# syntax=docker/dockerfile:1
# Imagen de producción de la API. Contexto de construcción: la RAÍZ del monorepo.
#   docker build -f apps/api/Dockerfile -t gafer-api .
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
RUN pnpm install --frozen-lockfile --filter @gafer/api...
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN pnpm --filter @gafer/contracts build && pnpm --filter @gafer/api build

FROM base AS deps
RUN pnpm install --frozen-lockfile --prod --filter @gafer/api...

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps --chown=node:node /app/packages/contracts/node_modules ./packages/contracts/node_modules
COPY --from=build --chown=node:node /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build --chown=node:node /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/dist ./apps/api/dist
# El migrador resuelve ../../../../infra/migrations desde apps/api/dist/database
COPY --chown=node:node infra/migrations ./infra/migrations
USER node
WORKDIR /app/apps/api
EXPOSE 3000
# Cualquier respuesta HTTP < 500 (la API exige JWT, así que 401 cuenta como "viva").
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/',r=>process.exit(r.statusCode<500?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "dist/main.js"]
