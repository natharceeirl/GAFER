# GAFER en producción — guía de operación

> **Estado: NO se ha desplegado nada.** Estos archivos son la preparación independiente del proveedor. No existe todavía un servidor, un dominio ni un DNS configurados.

> **¿Va a usar Dokploy?** Siga [`docs/DESPLIEGUE-DOKPLOY.md`](../../docs/DESPLIEGUE-DOKPLOY.md) con
> `docker-compose.dokploy.yml` (Traefik de Dokploy como borde, migraciones automáticas, sin Caddy de borde). Esta
> guía describe el modo VPS sin plataforma, con Caddy y HTTPS propio.

## Qué incluye

| Archivo | Función |
|---|---|
| `docker-compose.yml` | Caddy (HTTPS automático), api, worker, PostgreSQL 16, Redis y MinIO |
| `docker-compose.dokploy.yml` | Variante para Dokploy: Traefik como borde, servicio `migrate` y `minio-init` (ver `docs/DESPLIEGUE-DOKPLOY.md`) |
| `caddy/Caddyfile.dokploy` | Caddy solo como servidor de la web en `:80` (modo Dokploy) |
| `caddy/Caddyfile` | Enrutado: web estática, `/api/*` hacia la API y el dominio de almacenamiento hacia MinIO |
| `env.example` | Todas las variables; los secretos van vacíos (copiar a `.env` y completarlos) |
| `backup/backup.sh`, `restore.sh` | Copia diaria y restauración verificada |
| `backup/contenedores.sh` | Ubica los contenedores: `PG_CONTAINER`/`MINIO_CONTAINER`, o `COMPOSE_PROJECT`, o el único proyecto de GAFER del servidor; si no puede determinarlo, falla y dice qué definir |
| `backup/gafer-backup.service` y `.timer` | Programación con systemd (03:15) |
| `backup/drill.sh` | Simulacro de restauración con contenedores desechables |
| `apps/{api,worker,web}/Dockerfile` | Imágenes de producción (multi-etapa, usuario no root) |

Solo Caddy publica puertos (80, 443). PostgreSQL, Redis, MinIO, API y worker viven en una red interna sin salida a Internet. La autenticación es el login JWT propio de la aplicación; el HTTPS termina en Caddy.

## Requisitos

- Linux x86_64 con Docker Engine 24+ y el plugin Compose v2 (`docker compose version`).
- Mínimo recomendado: 2 vCPU, 4 GB de RAM, 40 GB de disco (la construcción de imágenes consume memoria y espacio; los datos crecen con los documentos y las copias).
- Puertos 80 y 443 abiertos hacia Internet (80 es necesario para el desafío ACME de Let's Encrypt).
- Dos nombres DNS (registros A/AAAA) apuntando a la IP del servidor: `DOMAIN` y `STORAGE_DOMAIN`.
- Reloj sincronizado (NTP).

## Primer despliegue

```bash
git clone <repositorio> /opt/gafer && cd /opt/gafer/infra/prod
cp env.example .env && chmod 600 .env
# Editar .env: DOMAIN, STORAGE_DOMAIN, JWT_SECRET (openssl rand -hex 32), contraseñas, etc.
# Los secretos vienen vacíos: mientras falte alguno, `docker compose` se detiene e indica cuál.
# GAFER_MODO_OPERACION también es obligatoria: produccion en el servidor real, demo en uno de demostración.
# La API además no arranca si JWT_SECRET tiene menos de 32 caracteres o empieza con CAMBIAR_.
docker compose config -q                 # valida el archivo y las variables obligatorias
docker compose up -d --build
docker compose ps                        # todos "healthy"/"running"
docker compose run --rm api node dist/database/migrator.js up   # migraciones
```

Crear el primer usuario administrador (ver `apps/api/src/database/crear-usuario.ts`). Todos los datos son
obligatorios; la clave no se acepta por argumento: va en `GAFER_CLAVE` o se pide por consola sin mostrarla
(el script no tiene `--help`):

```bash
docker compose run --rm -it api node dist/database/crear-usuario.js \
  --usuario m.quispe --cargo ADMINISTRADOR --dni 45892312 \
  --nombres Maria --apellidos "Quispe Rojas" --telefono 958123456
```

`dist/database/crear-usuario.js` lo genera `pnpm --filter @gafer/api build` y va en la imagen (se copia `apps/api/dist`).

## Actualizar

```bash
cd /opt/gafer && git pull
cd infra/prod
docker compose up -d --build
docker compose run --rm api node dist/database/migrator.js up
```

Las migraciones son idempotentes (`IF NOT EXISTS`) y se pueden reaplicar. Para volver a una versión anterior, haga checkout de la etiqueta anterior y repita `up -d --build`. Haga una copia manual antes de actualizar (`backup/backup.sh`).

## Copias de seguridad

`backup.sh` genera, en `BACKUP_DIR` (por defecto `/var/backups/gafer/<fecha UTC>/`): `gafer.dump` (pg_dump formato custom), `minio-gafer-docs.tar.gz`, `manifest.txt` (conteos) y `SHA256SUMS`. Conserva `RETENTION_DAYS` días (por defecto 35, mínimo 30) y borra las anteriores solo tras una copia exitosa. Termina con código distinto de 0 si algo falla.

Programar con systemd:

```bash
sudo cp backup/gafer-backup.service backup/gafer-backup.timer /etc/systemd/system/
# Ajustar rutas en el .service si el repositorio no está en /opt/gafer.
# El mismo .service sirve con Dokploy. Solo si hay varias instancias de GAFER en el servidor:
#   echo 'COMPOSE_PROJECT=<proyecto>' | sudo tee /etc/default/gafer-backup
sudo systemctl daemon-reload && sudo systemctl enable --now gafer-backup.timer
systemctl list-timers gafer-backup.timer
journalctl -u gafer-backup.service -n 50
```

Alternativa con cron: `15 3 * * * /opt/gafer/infra/prod/backup/backup.sh >> /var/log/gafer-backup.log 2>&1`.

**Importante:** las copias quedan en el mismo servidor. Para sobrevivir a la pérdida del servidor, sincronice `BACKUP_DIR` hacia otro lugar (otro servidor o almacenamiento externo). Esa decisión está pendiente.

## Restaurar

```bash
backup/restore.sh /var/backups/gafer/<fecha>   # pide escribir "restaurar"; --yes lo omite
```

Es destructivo: reemplaza los datos actuales. El script verifica las sumas SHA-256, detiene `api` y `worker`, guarda una copia de los datos actuales, restaura en una base nueva, compara los conteos con el manifiesto, la pone en lugar de la actual, restaura el bucket y vuelve a iniciar los servicios. Si falla antes del reemplazo, los datos no cambian. Si avisa que la copia puede ser de otra versión, ejecute las migraciones: `docker compose run --rm api node dist/database/migrator.js up`.

Para ensayar sin riesgo: `bash backup/drill.sh` (contenedores desechables, sin puertos publicados, se limpia solo). Repítalo periódicamente.

## Qué sigue sin definirse

- **Proveedor / servidor:** no elegido. Tamaño final por confirmar según carga real.
- **Dominio y DNS:** no registrados. Se necesitan `DOMAIN` y `STORAGE_DOMAIN` (este último es nuevo: las URLs prefirmadas de MinIO que usa el navegador se firman con ese nombre; sin él, subir o descargar archivos desde la web no funcionará).
- **Copia fuera del servidor:** destino y credenciales por definir.
- **Correo ACME y monitoreo/alertas:** opcional / sin definir.
- **Usuario administrador inicial y datos reales:** por crear tras el primer despliegue.

## Sin verificar

Verificado localmente: construcción de imágenes, `docker compose config`, arranque de la API contra PostgreSQL y Redis desechables, y el simulacro de backup/restauración. **No verificado** (requiere servidor real, DNS y HTTPS): emisión de certificados por Caddy, el flujo completo de URLs prefirmadas de MinIO a través de `STORAGE_DOMAIN`, CORS con ese dominio y el timer de systemd. El comando de creación de usuario se verificó compilado (`node dist/database/crear-usuario.js` tras `pnpm --filter @gafer/api build`, contra un PostgreSQL desechable), no dentro de la imagen; si fallara ahí, la alternativa de desarrollo es `pnpm db:crear-usuario` desde la raíz del monorepo con `DATABASE_URL` apuntando a la base.
