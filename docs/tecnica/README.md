# Documentación técnica de GAFER

Documentación de entrega del sistema GAFER (código fuente, infraestructura y operación). Está dirigida al equipo técnico que mantendrá el sistema. Los manuales de uso por rol están en [`docs/manuales/`](../manuales/README.md) y las decisiones de arquitectura en [`docs/ARQUITECTURA.md`](../ARQUITECTURA.md).

| Documento | Contenido |
|---|---|
| [Desarrollo local](./desarrollo-local.md) | Requisitos, instalación, variables de entorno, migraciones, datos de ejemplo y problemas frecuentes |
| [Despliegue](./despliegue.md) | Producción con `infra/prod`: HTTPS, dominios, almacenamiento, migraciones, APK y vuelta atrás |
| [Operación](./operacion.md) | Copias de seguridad, restauración, logs, salud, rotación del JWT, usuarios y auditoría |
| [Base de datos](./base-de-datos.md) | Migraciones 001–023, tablas de solo inserción y cómo agregar una migración |
| [Pruebas](./pruebas.md) | Pruebas unitarias y e2e por paquete, base desechable y CI |
| [Accesos](./accesos.md) | Plantilla de credenciales y accesos a entregar |

## Componentes

| Componente | Ruta | Tecnología | Función |
|---|---|---|---|
| API | `apps/api` | NestJS 10, Kysely, `pg` | API REST bajo `/api`, autenticación JWT, casos de uso, migraciones y seeds. Documentación interactiva en `/docs` (Scalar) y OpenAPI en `/docs-json` |
| Worker | `apps/worker` | NestJS 10, BullMQ, pdfkit, pdf-lib | Consume la cola de Redis y genera los PDF de los documentos; reutiliza la base y el almacenamiento de `@gafer/api` |
| Web | `apps/web` | React 18, Vite 5, TanStack Query, Zustand | Backoffice para Administrador y Supervisor |
| Móvil | `apps/mobile` | Expo SDK 57, React Native 0.86, React 19, expo-sqlite | App Android de campo para el Técnico Operador, offline-first con cola de salida (outbox) |
| Contratos | `packages/contracts` | Zod | Esquemas y tipos compartidos por api, worker, web y móvil |
| Base de datos | — | PostgreSQL 16 | Fuente de verdad del servidor |
| Cola | — | Redis 7 | Cola BullMQ de generación de PDF |
| Almacenamiento | — | S3 (MinIO) | PDF, fotos, firmas, fichas técnicas e imágenes de planos. Producción usa MinIO propio en `infra/prod`; Cloudflare R2 u otro S3 es una alternativa no verificada (ver [Despliegue](./despliegue.md#almacenamiento)) |
| Proxy HTTPS | `infra/prod/caddy` | Caddy 2 | Único punto de entrada en producción; sirve la web y enruta `/api/*` y el dominio de almacenamiento |

## Cómo se comunican

```mermaid
flowchart LR
  subgraph Clientes
    WEB[Navegador<br/>apps/web]
    APP[App Android<br/>apps/mobile<br/>SQLite local]
  end

  subgraph Servidor["Servidor (infra/prod)"]
    CADDY[Caddy<br/>:80 / :443]
    API[API NestJS<br/>:3000 /api]
    WORKER[Worker BullMQ]
    PG[(PostgreSQL 16)]
    REDIS[(Redis 7)]
    S3[(MinIO S3<br/>bucket gafer-docs)]
  end

  WEB -- "HTTPS DOMAIN" --> CADDY
  APP -- "HTTPS DOMAIN/api" --> CADDY
  CADDY -- "/api/*" --> API
  CADDY -- "STORAGE_DOMAIN" --> S3
  WEB -. "PUT/GET con URL prefirmada" .-> CADDY
  APP -. "PUT con URL prefirmada" .-> CADDY
  API -- SQL --> PG
  API -- "encola PDF" --> REDIS
  API -- "firma URLs, HEAD" --> S3
  REDIS -- "jobs" --> WORKER
  WORKER -- SQL --> PG
  WORKER -- "guarda PDF" --> S3
```

- La web y la app llaman a la API con `Authorization: Bearer <token>`. Solo son públicos `POST /api/auth/login`, `/docs` y `/docs-json`.
- Los archivos no pasan por la API: la API firma una URL y el cliente sube o descarga directamente del almacenamiento.
- La API no genera PDF: encola un trabajo en Redis y el worker lo procesa.
- La app móvil guarda todo en SQLite y sincroniza con la API mediante operaciones idempotentes (`operation_id`).

## Estructura del repositorio

```text
.
├── apps/
│   ├── api/            # NestJS: módulos de dominio, src/database (migrador, seeds, crear-usuario), test/ (e2e, estrés)
│   ├── worker/         # NestJS + BullMQ: generación de PDF
│   ├── web/            # React + Vite (FSD)
│   └── mobile/         # Expo / React Native (FSD)
├── packages/
│   └── contracts/      # Esquemas Zod compartidos
├── infra/
│   ├── docker-compose.yml   # Infraestructura de desarrollo: PostgreSQL, Redis, MinIO
│   ├── migrations/          # NNN_nombre.up.sql / .down.sql
│   └── prod/                # Producción: compose, Caddyfile, env.example, backup/
├── docs/               # Arquitectura, manuales de usuario, documentación técnica
├── openspec/           # Especificaciones SDD por cambio
└── .github/workflows/qa.yml # CI
```

## Versiones

| Herramienta | Versión | Dónde se fija |
|---|---|---|
| Node.js | 22 | `node:22-bookworm-slim` en los Dockerfile; `node-version: 22` en CI. No hay `.nvmrc` ni `engines` |
| pnpm | 11.20.0 | `packageManager` en `package.json`; Dockerfile |
| TypeScript | ^5.5.4 | `package.json` de cada paquete |
| PostgreSQL | 16 (`postgres:16-alpine`) | `infra/docker-compose.yml`, `infra/prod/docker-compose.yml`, CI |
| Redis | 7 (`redis:7-alpine`) | Ambos compose |
| MinIO | `RELEASE.2025-10-15` (compilación comunitaria de coollabsio, fijada por huella) | Ambos compose |
| Caddy | 2 (`caddy:2`) | `apps/web/Dockerfile` |
| Expo SDK | 57 | `apps/mobile/package.json` |
