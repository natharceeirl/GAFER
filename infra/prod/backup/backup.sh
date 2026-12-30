#!/usr/bin/env bash
# Copia de seguridad diaria de GAFER: base de datos (pg_dump formato custom) + espejo del bucket de MinIO.
#
# Salida: $BACKUP_DIR/<UTC timestamp>/{gafer.dump, minio-<bucket>.tar.gz, manifest.txt, SHA256SUMS}
# Retención: borra copias de más de $RETENTION_DAYS días, SOLO después de una copia exitosa.
# Código de salida distinto de 0 ante cualquier fallo (apto para cron / systemd).
#
# Variables (todas opcionales):
#   BACKUP_DIR       directorio del host donde se guardan las copias   (por defecto /var/backups/gafer)
#   RETENTION_DAYS   días de retención                                  (por defecto 35, mínimo recomendado 30)
#   OMITIR_RETENCION 1 = no borra copias antiguas (lo usa restore.sh en su copia previa)
#   COMPOSE_PROJECT  proyecto de Compose (en Dokploy, el App Name). Sin definir, se detecta si hay uno solo de GAFER
#                    en el servidor; si no, termina con error (ver contenedores.sh)
#   PG_CONTAINER     contenedor de PostgreSQL                           (por defecto, el del proyecto)
#   MINIO_CONTAINER  contenedor de MinIO                                (por defecto, el del proyecto)
#   MINIO_BUCKET     bucket a respaldar                                 (por defecto gafer-docs)
set -Eeuo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-/var/backups/gafer}"
RETENTION_DAYS="${RETENTION_DAYS:-35}"
MINIO_BUCKET="${MINIO_BUCKET:-gafer-docs}"

log() { printf '[backup %s] %s\n' "$(date -u +%FT%TZ)" "$*"; }

# shellcheck source=contenedores.sh
source "$(dirname "${BASH_SOURCE[0]}")/contenedores.sh"
resolver_contenedores || { log "FALLÓ: no se hizo ninguna copia"; exit 2; }
log "contenedores: PostgreSQL=$PG_CONTAINER MinIO=$MINIO_CONTAINER"

case "$RETENTION_DAYS" in
  ''|*[!0-9]*) log "RETENTION_DAYS inválido: $RETENTION_DAYS"; exit 2 ;;
esac
if [ "$RETENTION_DAYS" -lt 30 ]; then
  log "RETENTION_DAYS=$RETENTION_DAYS es menor que el mínimo de 30 días"; exit 2
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FINAL="$BACKUP_DIR/$STAMP"
WORK="$BACKUP_DIR/.partial-$STAMP"

cleanup_on_error() {
  local code=$?
  log "FALLÓ (código $code); se descarta la copia parcial"
  rm -rf "$WORK"
  docker exec "$MINIO_CONTAINER" rm -rf /tmp/gafer-mirror >/dev/null 2>&1 || true
  exit "$code"
}
trap cleanup_on_error ERR

mkdir -p "$WORK"

# Conteo de filas por tabla (se guarda en el manifiesto y lo usa la verificación de restore).
conteos_pg() {
  docker exec -i "$PG_CONTAINER" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F " " -v ON_ERROR_STOP=1' <<'SQL'
SELECT table_name || ' ' || (xpath('/row/c/text()',
  query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY 1;
SQL
}

log "1/3 pg_dump (formato custom, comprimido)"
docker exec "$PG_CONTAINER" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --compress=9 --no-owner' \
  > "$WORK/gafer.dump"
[ -s "$WORK/gafer.dump" ] || { log "el dump quedó vacío"; exit 1; }
docker exec -i "$PG_CONTAINER" pg_restore --list < "$WORK/gafer.dump" > /dev/null

log "2/3 espejo del bucket $MINIO_BUCKET"
docker exec "$MINIO_CONTAINER" sh -c '
  set -e
  export MC_CONFIG_DIR=/tmp/mc-backup
  mc alias set local http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
  rm -rf /tmp/gafer-mirror
  mkdir -p /tmp/gafer-mirror
  mc mirror --quiet --overwrite "local/'"$MINIO_BUCKET"'" /tmp/gafer-mirror
'
# `docker cp -` entrega un tar por stdout: no se escriben archivos con dueño root en el host.
docker cp "$MINIO_CONTAINER:/tmp/gafer-mirror" - | gzip -9 > "$WORK/minio-$MINIO_BUCKET.tar.gz"
# Verificación cruzada: objetos en el bucket (según mc) == archivos dentro del tar generado.
OBJETOS="$(docker exec "$MINIO_CONTAINER" sh -c \
  'export MC_CONFIG_DIR=/tmp/mc-backup; mc ls --recursive "local/'"$MINIO_BUCKET"'" | wc -l' | tr -d '[:space:]')"
EN_TAR="$(tar -tzf "$WORK/minio-$MINIO_BUCKET.tar.gz" | grep -vc '/$' || true)"
[ "$OBJETOS" = "$EN_TAR" ] || { log "objetos en bucket ($OBJETOS) != archivos en tar ($EN_TAR)"; exit 1; }
docker exec "$MINIO_CONTAINER" rm -rf /tmp/gafer-mirror
gzip -t "$WORK/minio-$MINIO_BUCKET.tar.gz"

log "3/3 manifiesto y sumas de verificación"
{
  echo "timestamp=$STAMP"
  echo "bucket=$MINIO_BUCKET"
  echo "minio_objects=$OBJETOS"
  echo "[pg_row_counts]"
  conteos_pg
} > "$WORK/manifest.txt"
( cd "$WORK" && sha256sum gafer.dump "minio-$MINIO_BUCKET.tar.gz" manifest.txt > SHA256SUMS )

mv "$WORK" "$FINAL"
trap - ERR
log "OK: $FINAL ($(du -sh "$FINAL" | cut -f1))"

if [ "${OMITIR_RETENCION:-0}" = 1 ]; then
  log "terminado (sin aplicar la retención)"
  exit 0
fi

# Retención: solo tras una copia exitosa, para que una racha de fallos no vacíe el histórico.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20??????T??????Z' -mtime +"$RETENTION_DAYS" \
  -print -exec rm -rf {} + | sed 's/^/[backup] retención: eliminada /'
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '.partial-*' -mtime +1 -exec rm -rf {} +
log "terminado"
