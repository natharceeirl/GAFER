#!/usr/bin/env bash
# Restaura una copia generada por backup.sh y VERIFICA el resultado.
#
# Uso:  restore.sh <directorio-de-la-copia> [--yes]
#   Ejemplo: restore.sh /var/backups/gafer/20260101T030000Z --yes
#
# Pasos: (1) verifica sumas SHA-256 y legibilidad del dump, (2) restaura la base (--clean --if-exists),
# (3) restaura el bucket de MinIO, (4) compara conteos de filas y de objetos contra el manifiesto.
# Sale con código distinto de 0 si algo no coincide. DESTRUCTIVO: reemplaza los datos actuales.
#
# Variables opcionales: PG_CONTAINER (gafer-postgres), MINIO_CONTAINER (gafer-minio), MINIO_BUCKET (gafer-docs),
# COMPOSE_PROJECT (ubica los contenedores por etiqueta de Compose, p. ej. en Dokploy; ver contenedores.sh).
set -Eeuo pipefail

log() { printf '[restore %s] %s\n' "$(date -u +%FT%TZ)" "$*"; }
fail() { log "ERROR: $*"; exit 1; }

# shellcheck source=contenedores.sh
source "$(dirname "${BASH_SOURCE[0]}")/contenedores.sh"
resolver_contenedores || fail "no se pudieron ubicar los contenedores"

SRC="${1:-}"
CONFIRM="${2:-}"
[ -n "$SRC" ] && [ -d "$SRC" ] || { echo "Uso: $0 <directorio-de-la-copia> [--yes]" >&2; exit 2; }
for f in gafer.dump manifest.txt SHA256SUMS; do [ -f "$SRC/$f" ] || fail "falta $SRC/$f"; done

MINIO_BUCKET="${MINIO_BUCKET:-$(sed -n 's/^bucket=//p' "$SRC/manifest.txt")}"
TARBALL="$SRC/minio-$MINIO_BUCKET.tar.gz"
[ -f "$TARBALL" ] || fail "falta $TARBALL"

if [ "$CONFIRM" != "--yes" ]; then
  printf 'Esto REEMPLAZA la base y el bucket %s de los contenedores %s / %s.\nEscriba "restaurar" para continuar: ' \
    "$MINIO_BUCKET" "$PG_CONTAINER" "$MINIO_CONTAINER"
  read -r respuesta
  [ "$respuesta" = "restaurar" ] || fail "cancelado"
fi

log "1/4 verificando integridad de la copia"
( cd "$SRC" && sha256sum --check --quiet SHA256SUMS ) || fail "las sumas SHA-256 no coinciden"
gzip -t "$TARBALL" || fail "el archivo del bucket está corrupto"
docker exec -i "$PG_CONTAINER" pg_restore --list < "$SRC/gafer.dump" > /dev/null || fail "el dump no es legible"

log "2/4 restaurando PostgreSQL"
# Recomendado: detener api y worker antes (docker compose stop api worker) para que nada escriba durante el restore.
docker exec -i "$PG_CONTAINER" sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --exit-on-error' \
  < "$SRC/gafer.dump" || fail "pg_restore falló"

log "3/4 restaurando bucket $MINIO_BUCKET"
docker exec "$MINIO_CONTAINER" rm -rf /tmp/mirror /tmp/gafer-mirror
gzip -dc "$TARBALL" | docker cp - "$MINIO_CONTAINER:/tmp"
# El tar contiene el directorio "gafer-mirror".
docker exec "$MINIO_CONTAINER" sh -c '
  set -e
  export MC_CONFIG_DIR=/tmp/mc-backup
  mc alias set local http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
  mc mb --ignore-existing "local/'"$MINIO_BUCKET"'" >/dev/null
  mc mirror --quiet --overwrite --remove /tmp/gafer-mirror "local/'"$MINIO_BUCKET"'"
'
OBJETOS_RESTAURADOS="$(docker exec "$MINIO_CONTAINER" sh -c \
  'export MC_CONFIG_DIR=/tmp/mc-backup; mc ls --recursive "local/'"$MINIO_BUCKET"'" | wc -l' | tr -d '[:space:]')"
docker exec "$MINIO_CONTAINER" rm -rf /tmp/gafer-mirror

log "4/4 verificando contra el manifiesto"
ESPERADOS="$(sed -n '/^\[pg_row_counts\]$/,$p' "$SRC/manifest.txt" | tail -n +2)"
ACTUALES="$(docker exec -i "$PG_CONTAINER" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -F " " -v ON_ERROR_STOP=1' <<'SQL'
SELECT table_name || ' ' || (xpath('/row/c/text()',
  query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY 1;
SQL
)"
if [ "$ESPERADOS" != "$ACTUALES" ]; then
  log "conteos de filas distintos:"
  diff <(printf '%s\n' "$ESPERADOS") <(printf '%s\n' "$ACTUALES") || true
  fail "la base restaurada NO coincide con el manifiesto"
fi
OBJETOS_ESPERADOS="$(sed -n 's/^minio_objects=//p' "$SRC/manifest.txt")"
[ "$OBJETOS_RESTAURADOS" = "$OBJETOS_ESPERADOS" ] \
  || fail "objetos en el bucket: esperados $OBJETOS_ESPERADOS, restaurados $OBJETOS_RESTAURADOS"

TABLAS="$(printf '%s\n' "$ACTUALES" | grep -c . || true)"
log "OK: $TABLAS tablas con conteos idénticos; $OBJETOS_RESTAURADOS objetos en $MINIO_BUCKET"
