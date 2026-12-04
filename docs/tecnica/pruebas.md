# Pruebas

## Todo el monorepo

```bash
pnpm test         # pruebas unitarias de todos los paquetes (pretest compila contracts y api)
pnpm typecheck    # tipos de web, mobile y worker (pretypecheck compila contracts y api)
pnpm lint         # ESLint; hoy solo apps/web define "lint"
pnpm test:e2e     # pruebas e2e de la API (requiere PostgreSQL)
```

## Por paquete

| Paquete | Comando | Herramienta | Notas |
|---|---|---|---|
| `@gafer/contracts` | `pnpm --filter @gafer/contracts test` | Vitest | — |
| `@gafer/api` (unitarias) | `pnpm --filter @gafer/api test` | Jest | Requiere `@gafer/contracts` compilado |
| `@gafer/api` (e2e) | `pnpm --filter @gafer/api test:e2e` | Jest + Supertest | Base `*_test` real; ver abajo |
| `@gafer/api` (e2e con cobertura) | `pnpm --filter @gafer/api test:e2e:cov` | Jest | Reporte en `apps/api/coverage-e2e/` |
| `@gafer/api` (estrés) | `pnpm --filter @gafer/api test:stress` | Jest | Concurrencia; no corre en CI y algunos casos pueden fallar a propósito (documentan problemas abiertos) |
| `@gafer/worker` | `pnpm --filter @gafer/worker test` | Jest | Requiere `@gafer/contracts` y `@gafer/api` compilados |
| `@gafer/web` | `pnpm --filter @gafer/web test` | Vitest + Testing Library (jsdom) | — |
| `@gafer/mobile` | `pnpm --filter @gafer/mobile test` | Vitest | — |

Antes de correr un paquete aislado:

```bash
pnpm --filter @gafer/contracts build && pnpm --filter @gafer/api build
```

## Pruebas e2e de la API

Usan la aplicación Nest real contra un PostgreSQL real. La cola de PDF y el almacenamiento se reemplazan por implementaciones en memoria: **no necesitan Redis ni MinIO**.

- Base: `TEST_DATABASE_URL`, por defecto `postgresql://gafer:gafer@localhost:5432/gafer_test`.
- Por seguridad, el nombre de la base **debe terminar en `_test`**; las pruebas borran todos sus datos.
- La preparación global (`apps/api/test/support/global-setup.ts`) crea la base si no existe y le aplica todas las migraciones.
- `JWT_SECRET` lo fija la propia suite; no hace falta `.env`.
- Los archivos corren en serie (`maxWorkers: 1`).

### Con la infraestructura de desarrollo

```bash
pnpm infra:up
pnpm test:e2e
```

### Con un PostgreSQL desechable

No toca la base de desarrollo y sirve aunque el 5432 esté ocupado:

```bash
docker run -d --rm --name gafer-e2e-pg \
  -e POSTGRES_USER=gafer -e POSTGRES_PASSWORD=gafer -e POSTGRES_DB=gafer_test \
  -p 55433:5432 postgres:16-alpine
until docker exec gafer-e2e-pg pg_isready -U gafer -d gafer_test >/dev/null 2>&1; do sleep 1; done
sleep 2   # el contenedor reinicia PostgreSQL al terminar su inicialización

pnpm --filter @gafer/contracts build
TEST_DATABASE_URL=postgresql://gafer:gafer@localhost:55433/gafer_test pnpm test:e2e

docker stop gafer-e2e-pg   # --rm lo elimina con sus datos
```

## Simulacro de copias de seguridad

`bash infra/prod/backup/drill.sh` prueba backup y restore con contenedores desechables. Ver [Operación](./operacion.md#simulacro).

## Integración continua

Workflow `.github/workflows/qa.yml` («QA»). Se ejecuta en cada pull request y en cada push a `main`; un push nuevo cancela la ejecución anterior de la misma rama.

| Paso | Comando |
|---|---|
| Servicio | PostgreSQL 16 con base `gafer_test` (`TEST_DATABASE_URL=postgresql://gafer:gafer@localhost:5432/gafer_test`) |
| Node | 22, pnpm vía `corepack enable` |
| Instalar | `pnpm install --frozen-lockfile` |
| Lint | `pnpm lint` |
| Unitarias | `pnpm test` |
| Tipos | `pnpm typecheck` |
| e2e con cobertura | `pnpm --filter @gafer/api test:e2e:cov` |
| Reporte | Resumen de cobertura en la ejecución y artefacto `cobertura-e2e` (30 días) |

Las pruebas de estrés y el simulacro de backup no corren en CI.
