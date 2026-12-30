# Despliegue en producción

El despliegue usa `infra/prod/` y sirve para cualquier servidor Linux con Docker; no depende de un proveedor. La guía original de esa carpeta es [`infra/prod/LEEME.md`](../../infra/prod/LEEME.md).

> **Estado:** a la fecha de esta entrega no hay servidor, dominio ni DNS en producción. Lo marcado «a definir con GAFER» requiere una decisión del cliente.

## Arquitectura de producción

`infra/prod/docker-compose.yml` levanta seis contenedores (proyecto Compose `gafer`):

| Servicio | Contenedor | Imagen | Red | Puertos publicados |
|---|---|---|---|---|
| caddy | `gafer-caddy` | `gafer-web:${GAFER_VERSION}` (web compilada + Caddyfile) | `edge`, `backend` | 80, 443, 443/udp |
| api | `gafer-api` | `gafer-api:${GAFER_VERSION}` | `backend` | — |
| worker | `gafer-worker` | `gafer-worker:${GAFER_VERSION}` | `backend` | — |
| postgres | `gafer-postgres` | `postgres:16-alpine` | `backend` | — |
| redis | `gafer-redis` | `redis:7-alpine` con AOF | `backend` | — |
| minio | `gafer-minio` | MinIO comunitario fijado por huella | `backend` | — |

- La red `backend` es interna (sin salida a Internet). Solo Caddy publica puertos.
- Caddy sirve la web en `DOMAIN`, enruta `DOMAIN/api/*` a la API y `STORAGE_DOMAIN` a la API S3 de MinIO. La consola de MinIO (9001) no se publica.
- La web se compila con `VITE_API_URL` vacío: llama a `/api` en su mismo origen. En Vercel es obligatoria y debe ser `https://`: si falta o no es válida, la compilación falla (`apps/web/src/shared/api/url-api-compilacion.ts`).

## Requisitos del servidor

- Linux x86_64, Docker Engine 24+ y Compose v2.
- Mínimo recomendado: 2 vCPU, 4 GB de RAM, 40 GB de disco.
- Puertos 80 y 443 abiertos (el 80 lo usa el desafío ACME de Let's Encrypt).
- Reloj sincronizado (NTP).
- Dos registros DNS A/AAAA hacia la IP del servidor: `DOMAIN` (aplicación) y `STORAGE_DOMAIN` (archivos).

## Primer despliegue

```bash
git clone <url-del-repositorio> /opt/gafer
cd /opt/gafer/infra/prod
cp env.example .env && chmod 600 .env
```

Complete `.env` (los secretos vienen vacíos a propósito):

| Variable | Valor |
|---|---|
| `DOMAIN` | Dominio de la aplicación, sin `https://` — a definir con GAFER |
| `STORAGE_DOMAIN` | Dominio de archivos, p. ej. `archivos.<dominio>` — a definir con GAFER |
| `ACME_EMAIL` | Correo para avisos de Let's Encrypt (opcional) |
| `JWT_SECRET` | `openssl rand -hex 32` |
| `GAFER_MODO_OPERACION` | `produccion` en el servidor real; `demo` solo en uno de demostración (permite aprobar informes con datos ficticios). Obligatoria |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `MINIO_ROOT_USER` | Usuario raíz de MinIO |
| `MINIO_ROOT_PASSWORD` | `openssl rand -hex 24` (mínimo 8 caracteres) |
| `MINIO_BUCKET` | `gafer-docs` (por defecto) |
| `WORKER_PDF_CONCURRENCY`, `PDF_ANEXOS_MAX_MB` | `2` y `40` por defecto |
| `GAFER_VERSION` | Etiqueta de las imágenes, p. ej. la etiqueta Git que se despliega |

Valide, construya y arranque:

```bash
docker compose config -q                 # se detiene e indica qué variable falta
docker compose up -d --build
docker compose ps                        # todos "healthy" / "running"
docker compose run --rm api node dist/database/migrator.js up
```

Luego cree el primer Administrador (ver [Operación](./operacion.md#crear-usuarios-administradores)) y active las copias de seguridad (ver [Operación](./operacion.md#copias-de-seguridad)).

## HTTPS y dominio

- Caddy obtiene y renueva los certificados de Let's Encrypt de forma automática para `DOMAIN` y `STORAGE_DOMAIN`. Requiere que el DNS ya apunte al servidor y que los puertos 80/443 estén abiertos.
- Los certificados se guardan en el volumen `caddy_data`; no lo borre.
- Cabeceras de seguridad (HSTS, `nosniff`, `X-Frame-Options: DENY`) en `infra/prod/caddy/Caddyfile`.
- Registrador del dominio y proveedor de DNS: a definir con GAFER.

## Almacenamiento

**Configuración actual:** MinIO en el mismo servidor (volumen `minio_data`), expuesto por Caddy en `https://STORAGE_DOMAIN`. La API y el worker firman las URLs con ese nombre; dentro de la red interna, un alias de red hace que `STORAGE_DOMAIN` resuelva hacia Caddy. La API crea el bucket `MINIO_BUCKET` al arrancar si no existe.

**Cloudflare R2 u otro S3 (alternativa, no implementada ni probada):** el cliente S3 de la API (`apps/api/src/shared/infrastructure/storage/s3-storage.service.ts`) usa `MINIO_ENDPOINT`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` y `MINIO_BUCKET`, con estilo de ruta y región `us-east-1`. Para usar R2 habría que, como mínimo:

1. Crear el bucket y un token de API S3 con permisos de lectura y escritura sobre él.
2. Configurar CORS del bucket para el origen `https://DOMAIN` (PUT y GET).
3. Cambiar en `docker-compose.yml` `MINIO_ENDPOINT` de la api y el worker por el endpoint S3 de R2 y pasar las credenciales del token.
4. Adaptar `backup/backup.sh` y `restore.sh`, que hoy respaldan el bucket desde el contenedor `gafer-minio`.

Proveedor definitivo de almacenamiento, bucket y credenciales: a definir con GAFER.

## Redis

Redis corre solo en la red interna, sin contraseña, con persistencia AOF (`--appendonly yes`) para no perder la cola de PDF ante un reinicio. Datos en el volumen `redis_data`. No requiere configuración adicional.

## Migraciones en cada despliegue

Las migraciones van incluidas en la imagen de la API (`/app/infra/migrations`). Ejecútelas después de cada actualización:

```bash
docker compose run --rm api node dist/database/migrator.js up
```

El migrador reaplica todas las migraciones en orden; por eso cada una debe ser idempotente. No use `down` en producción: revierte **todas** las migraciones.

## Actualizar a una nueva versión

```bash
cd /opt/gafer/infra/prod
backup/backup.sh                          # copia manual antes de actualizar
cd /opt/gafer && git fetch --tags && git checkout <etiqueta-nueva>
cd infra/prod
sed -i 's/^GAFER_VERSION=.*/GAFER_VERSION=<etiqueta-nueva>/' .env
docker compose up -d --build
docker compose run --rm api node dist/database/migrator.js up
docker compose ps
```

Política de etiquetas de versión y ventana de mantenimiento: a definir con GAFER.

## Volver a una versión anterior

1. Si las imágenes anteriores siguen en el servidor (`docker image ls 'gafer-*'`), basta con volver a su etiqueta:

   ```bash
   cd /opt/gafer && git checkout <etiqueta-anterior>
   cd infra/prod
   sed -i 's/^GAFER_VERSION=.*/GAFER_VERSION=<etiqueta-anterior>/' .env
   docker compose up -d
   ```

   Si no existen, use `docker compose up -d --build` tras el `checkout`.
2. **Base de datos:** las migraciones no se revierten una por una. Si la versión nueva aplicó una migración incompatible con el código anterior, restaure la copia tomada antes de actualizar (ver [Operación](./operacion.md#restaurar)).

## App móvil (APK)

Lo que existe en el repositorio:

- `apps/mobile/app.json`: nombre «GAFER Campo», paquete Android `pe.gafer.campo`, versión `0.0.1`, permisos de cámara y almacenamiento.
- Script `android` (`expo run:android`): compila e instala una build en un emulador o teléfono conectado. Requiere Android SDK y JDK 17 en la máquina.
- La URL de la API se toma de `EXPO_PUBLIC_API_URL` **al compilar** (Expo incrusta las variables `EXPO_PUBLIC_*`). Para producción debe ser `https://<DOMAIN>` (sin `/api`). Si falta, la app usa una IP de desarrollo fija.

Build local de prueba:

```bash
EXPO_PUBLIC_API_URL=https://<DOMAIN> pnpm --filter @gafer/mobile android
```

- `apps/mobile/eas.json`: perfiles de EAS Build. **`entrega`** genera el APK para los teléfonos de los técnicos con los valores de producción; `production`, el AAB para Google Play; `preview`, un APK de demostración. Pasos en [`apps/mobile/README.md`](../../apps/mobile/README.md#generar-el-apk-para-pruebas-eas-build).

Lo que queda **a definir con GAFER**:

- Cuenta de Expo dueña del proyecto.
- Keystore de firma de la versión release y quién la custodia.
- Canal de distribución: Google Play (cuenta de desarrollador) o instalación directa del APK.
- Política de `versionCode` / `version` para cada entrega.
