# Desarrollo local

Todos los comandos se ejecutan desde la raíz del repositorio salvo que se indique otra cosa.

## Requisitos

- Node.js 22 y pnpm 11.20.0 (`corepack enable` activa la versión fijada en `package.json`).
- Docker con Compose v2 (`docker compose version`).
- Para la app móvil: Expo Go en un teléfono Android, o Android Studio con un emulador. Para compilar con `expo run:android` se necesita además Android SDK y JDK 17.

## 1. Instalar

```bash
pnpm install
pnpm --filter @gafer/contracts build
pnpm --filter @gafer/api build
```

- `@gafer/contracts` se consume compilado (`packages/contracts/dist`); sin él fallan la API, los seeds y `crear-usuario`.
- `@gafer/api` compilado (`apps/api/dist`) lo necesita el worker, que importa la base y el almacenamiento desde ese paquete.

## 2. Levantar la infraestructura

```bash
pnpm infra:up      # PostgreSQL 16 (5432), Redis 7 (6379), MinIO (9000 API S3, 9001 consola)
pnpm infra:down    # apagar (los datos quedan en volúmenes Docker)
```

Credenciales de desarrollo definidas en `infra/docker-compose.yml` (solo locales):

| Servicio | Dirección | Usuario / clave |
|---|---|---|
| PostgreSQL | `localhost:5432`, base `gafer` | `gafer` / `gafer` |
| Redis | `localhost:6379` | sin clave |
| MinIO consola | `http://localhost:9001` | `gafer` / `gafersecret` |

**Si el puerto 5432 está ocupado**, publique PostgreSQL en otro puerto y apunte la API a él:

```bash
POSTGRES_PORT=55432 pnpm infra:up
# en apps/api/.env y apps/worker/.env:
# DATABASE_URL=postgresql://gafer:gafer@localhost:55432/gafer
```

Sin ese cambio la API se conectaría a la otra base que ocupa el 5432.

## 3. Variables de entorno

Cada aplicación lee su propio `.env` (la API y el worker con `dotenv`, desde su carpeta). Copie los ejemplos:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env
cp apps/web/.env.example apps/web/.env
cp apps/mobile/.env.example apps/mobile/.env
```

Variables que el código lee realmente:

| Variable | App | Obligatoria | Valor por defecto / ejemplo | Uso |
|---|---|---|---|---|
| `JWT_SECRET` | api | Sí | Sin valor por defecto. Mínimo 32 caracteres; no puede empezar con `CAMBIAR_` | Firma de los tokens de sesión (8 h). Generar con `openssl rand -hex 32` |
| `PORT` | api | No | `3000` | Puerto HTTP |
| `DATABASE_URL` | api, worker, seeds | Para seeds, sí | `postgresql://gafer:gafer@localhost:5432/gafer` | Conexión a PostgreSQL. Si está definida, tiene prioridad sobre las `POSTGRES_*`. Los seeds se niegan a correr sin ella |
| `POSTGRES_HOST` | api, worker | No | `localhost` | Conexión cuando no hay `DATABASE_URL` |
| `POSTGRES_PORT` | api, worker | No | `5432` | Ídem |
| `POSTGRES_USER` | api, worker | No | `gafer` | Ídem |
| `POSTGRES_PASSWORD` | api, worker | No | `gafer` | Ídem |
| `POSTGRES_DB` | api, worker | No | `gafer` | Ídem |
| `REDIS_URL` | api, worker | No | `redis://localhost:6379` | Cola BullMQ de PDF |
| `REDIS_ENCOLAR_TIEMPO_MS` | api | No | `5000` | Tiempo máximo para encolar un PDF en Redis |
| `MINIO_ENDPOINT` | api, worker | No | `http://localhost:9000` | URL completa (con `http://` o `https://`) del S3. La API no arranca si no es una URL |
| `MINIO_ROOT_USER` | api, worker | No | `gafer` | Access key S3 |
| `MINIO_ROOT_PASSWORD` | api, worker | No | `gafersecret` | Secret key S3 |
| `MINIO_BUCKET` | api, worker | No | `gafer-docs` | Bucket de documentos. La API lo crea al arrancar si no existe |
| `WORKER_PDF_CONCURRENCY` | worker | No | `2` | PDF generados en paralelo |
| `PDF_ANEXOS_MAX_MB` | worker | No | `40` | Tope de la suma de anexos (fichas técnicas, MSDS) unidos a cada PDF |
| `GAFER_MODO_OPERACION` | api | Solo con `NODE_ENV=production` | — | `produccion` o `demo`. En desarrollo y pruebas es opcional; con `produccion` exige los datos oficiales de «Empresa y firma» para aprobar |
| `NODE_ENV` | api, seeds | No | — | Con `production`, los seeds de ejemplo se niegan a correr |
| `VITE_API_URL` | web | Para `pnpm build` | `http://localhost:3000` | Origen de la API (sin `/api`). También es el destino del proxy `/api` de Vite. Vacío en las imágenes de `infra/prod` = mismo origen. `pnpm dev:web` no la necesita; la compilación de producción falla si no está definida (use `VITE_API_URL=http://localhost:3000 pnpm --filter @gafer/web build`) |
| `EXPO_PUBLIC_API_URL` | mobile | Sí en la práctica | `http://<IP-de-su-PC>:3000` | Origen de la API (sin `/api`). Se incrusta al compilar. Ver «Problemas frecuentes» |

Variables solo de scripts:

| Variable | Script | Uso |
|---|---|---|
| `GAFER_CLAVE`, `GAFER_USUARIO`, `GAFER_CARGO`, `GAFER_DNI`, `GAFER_NOMBRES`, `GAFER_APELLIDOS`, `GAFER_TELEFONO` | `db:crear-usuario` | Datos del usuario; la clave solo se acepta por `GAFER_CLAVE` o por consola |
| `GAFER_API_URL` | `db:seed:operacion` | Por defecto `http://localhost:3000/api` |
| `GAFER_SEED_CLAVE` | `db:seed:demo`, `db:seed:operacion` | Clave única (12 a 128 caracteres) para todos los usuarios del seed; en `db:seed:operacion` es el valor por defecto de las cinco `GAFER_DEMO_CLAVE_*` |
| `GAFER_DEMO_CLAVE_ADMIN`, `_SUPERVISOR`, `_TECNICO1`, `_TECNICO2`, `_TECNICO3` | `db:seed:operacion` | Claves de los usuarios del seed (las imprime `db:seed:demo`); tienen prioridad sobre `GAFER_SEED_CLAVE` |
| `GAFER_DEMO_USUARIO_ADMIN`, `_SUPERVISOR`, `_TECNICO1` … `_TECNICO3` | `db:seed:operacion` | Opcional; por defecto `admin`, `supervisor`, `tecnico1..3` |
| `TEST_DATABASE_URL` | pruebas e2e | Ver [Pruebas](./pruebas.md) |

Nunca suba un `.env` al repositorio (está en `.gitignore`).

## 4. Migrar la base

```bash
pnpm db:migrate
```

Aplica en orden todas las migraciones de `infra/migrations/` (son idempotentes; se reaplican en cada ejecución). Detalle en [Base de datos](./base-de-datos.md).

> `pnpm db:rollback` **no** revierte solo la última migración: ejecuta **todas** las `.down.sql` en orden inverso y deja la base vacía. Úselo solo en una base de desarrollo descartable.

## 5. Datos de ejemplo (opcional)

Son datos **ficticios**; no se cargan en producción.

```bash
# DATABASE_URL debe estar en apps/api/.env o en el entorno
pnpm db:seed:demo
```

- Crea clientes, sedes, servicios, insumos, equipos y cinco usuarios: `admin`, `supervisor`, `tecnico1` a `tecnico3`.
- El repositorio no guarda ninguna clave. El seed genera una clave aleatoria para cada usuario nuevo y la imprime **una sola vez** en la consola; con `GAFER_SEED_CLAVE=<clave>` (12 a 128 caracteres) todos usan esa misma clave, y `pnpm db:seed:operacion` la toma de la misma variable.
- Si pierde las claves: `pnpm db:seed:demo --regenerar-claves`.
- Quitar los datos de ejemplo: `pnpm db:seed:demo --limpiar`.
- Destino que no sea `localhost`/`127.0.0.1`: agregar `--confirmar-destino-remoto`.

Operación de ejemplo (inspecciones, documentos con PDF, mapa murino, inventario) sobre esos datos. Requiere API, worker, PostgreSQL, Redis y MinIO en marcha:

```bash
GAFER_DEMO_CLAVE_ADMIN='...' GAFER_DEMO_CLAVE_SUPERVISOR='...' \
GAFER_DEMO_CLAVE_TECNICO1='...' GAFER_DEMO_CLAVE_TECNICO2='...' GAFER_DEMO_CLAVE_TECNICO3='...' \
pnpm db:seed:operacion
```

Se puede repetir sin duplicar; no admite `--limpiar` (escribe en tablas de solo inserción).

Para crear un usuario real (por ejemplo, el primer Administrador) use `pnpm db:crear-usuario`; ver [Operación](./operacion.md#crear-usuarios-administradores).

## 6. Ejecutar las aplicaciones

Una terminal por proceso:

```bash
pnpm dev:api      # http://localhost:3000/api — docs en http://localhost:3000/docs
pnpm dev:worker   # procesa la cola de PDF
pnpm dev:web      # http://localhost:5173
pnpm dev:mobile   # Metro (Expo); escanear el QR con Expo Go
```

Roles: el Técnico Operador solo inicia sesión desde la app móvil; la web lo rechaza con 403 (decisión C10). Administrador y Supervisor entran por web y móvil.

App móvil en emulador o compilada localmente: `pnpm --filter @gafer/mobile android` (`expo run:android`).

## Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| El worker no arranca: no encuentra `@gafer/api` o `dist/index.js` | El worker importa `@gafer/api` compilado | `pnpm --filter @gafer/contracts build && pnpm --filter @gafer/api build` |
| El worker falla después de que `pnpm dev:api` recompila | `nest start --watch` borra `apps/api/dist` (`deleteOutDir: true` en `nest-cli.json`) en cada recompilación, y el worker puede leerlo a medio generar | Volver a ejecutar `pnpm --filter @gafer/api build` y reiniciar el worker |
| `Cannot find module '@gafer/contracts'` o exports indefinidos | `packages/contracts/dist` no existe o está desactualizado | `pnpm --filter @gafer/contracts build` |
| La API termina con «Falta la variable de entorno JWT_SECRET» | No hay `JWT_SECRET` o tiene menos de 32 caracteres | Agregar `JWT_SECRET` a `apps/api/.env` |
| `MINIO_ENDPOINT debe ser una URL completa…` | Valor sin protocolo, p. ej. `localhost:9000` | Usar `http://localhost:9000` |
| Los seeds dicen «Falta DATABASE_URL» | Los seeds no usan las `POSTGRES_*` | Definir `DATABASE_URL` |
| La API ve otra base de datos | El 5432 lo usa otra instancia | Ver «Si el puerto 5432 está ocupado» |
| La app móvil no llega a la API | El teléfono no alcanza la PC, o `EXPO_PUBLIC_API_URL` apunta a `localhost`/`10.0.2.2`: `apps/mobile/src/shared/api/api-client.ts` reemplaza esos valores por una IP fija de desarrollo | Usar la IP de la PC en la red local (misma Wi-Fi) en `EXPO_PUBLIC_API_URL` y reiniciar Metro |
| La imagen de MinIO no descarga | Las imágenes oficiales ya no son públicas | El compose usa la compilación comunitaria fijada por huella; no cambiarla |
