#!/usr/bin/env bash
# Restaura una copia generada por backup.sh y VERIFICA el resultado.
#
# Uso:  restore.sh <directorio-de-la-copia> [--yes] [--sin-copia-previa]
#   Ejemplo: restore.sh /var/backups/gafer/20260101T030000Z
#   --yes               no pide la confirmación escrita
#   --sin-copia-previa  no guarda antes los datos actuales (solo si están dañados y no se pueden copiar)
#
# DESTRUCTIVO: reemplaza la base y el bucket actuales. Pasos:
#   1. Verifica las sumas SHA-256 y que el dump sea legible.
#   2. Detiene api y worker, para que nada escriba mientras tanto.
#   3. Guarda una copia de seguridad de los datos actuales.
#   4. Restaura en una base NUEVA y compara sus conteos con el manifiesto. Al ser nueva no quedan tablas de una versión
#      posterior. La base actual sigue intacta hasta este punto.
#   5. Pone la base nueva en lugar de la actual, restaura el bucket y compara el número de objetos.
#   6. Vuelve a iniciar api y worker.
#
# Sale con código distinto de 0 ante cualquier error. Si falla antes del paso 5, los datos actuales no cambian y api y
# worker se reinician. Si falla después, quedan detenidos y se indica con qué copia volver atrás.
#
# Variables opcionales: COMPOSE_PROJECT, PG_CONTAINER, MINIO_CONTAINER (ver contenedores.sh), MINIO_BUCKET y BACKUP_DIR
# (dónde guardar la copia previa; por defecto, la carpeta que contiene la copia que se restaura).
set -Eeuo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() { printf '[restore %s] %s\n' "$(date -u +%FT%TZ)" "$*"; }
fail() { log "ERROR: $*" >&2; exit 1; }
uso() { echo "Uso: $0 <directorio-de-la-copia> [--yes] [--sin-copia-previa]" >&2; exit 2; }

SRC=''
CONFIRMADO=0
COPIA_PREVIA=1
for argumento in "$@"; do
  case "$argumento" in
    --yes) CONFIRMADO=1 ;;
    --sin-copia-previa) COPIA_PREVIA=0 ;;
    -*) echo "Opción desconocida: $argumento" >&2; uso ;;
    *) [ -z "$SRC" ] || uso; SRC="$argumento" ;;
  esac
done
[ -n "$SRC" ] && [ -d "$SRC" ] || uso
SRC="$(cd "$SRC" && pwd)"

# shellcheck source=contenedores.sh
source "$AQUI/contenedores.sh"
resolver_contenedores || fail "no se pudieron ubicar los contenedores"
for f in gafer.dump manifest.txt SHA256SUMS; do [ -f "$SRC/$f" ] || fail "falta $SRC/$f"; done

MINIO_BUCKET="${MINIO_BUCKET:-$(sed -n 's/^bucket=//p' "$SRC/manifest.txt")}"
TARBALL="$SRC/minio-$MINIO_BUCKET.tar.gz"
[ -f "$TARBALL" ] || fail "falta $TARBALL"

# El proyecto sale del propio contenedor de PostgreSQL: así se detienen api y worker de esa pila y de ninguna otra.
PROYECTO="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$PG_CONTAINER")"
nombre_de() { docker inspect -f '{{.Name}}' "$1" | sed 's|^/||'; }

if [ "$CONFIRMADO" -ne 1 ]; then
  printf 'Esto REEMPLAZA los datos actuales de GAFER por los de la copia:\n  copia:      %s\n  proyecto:   %s\n  PostgreSQL: %s\n  MinIO:      %s (bucket %s)\nEscriba "restaurar" para continuar: ' \
    "$SRC" "${PROYECTO:-(sin proyecto de Compose)}" "$(nombre_de "$PG_CONTAINER")" "$(nombre_de "$MINIO_CONTAINER")" "$MINIO_BUCKET"
  respuesta=''
  read -r respuesta || true
  [ "$respuesta" = "restaurar" ] || fail "cancelado; no se cambió nada"
fi

DETENIDOS=()
BASE_NUEVA="gafer_restaurada_$(date -u +%Y%m%d%H%M%S)"
BASE_NUEVA_CREADA=0
DATOS_REEMPLAZADOS=0
PREVIA=''

# SQL contra la base de mantenimiento `postgres`; $base es la de GAFER.
psql_admin() { docker exec -i "$PG_CONTAINER" sh -c 'exec psql -U "$POSTGRES_USER" -d postgres -At -v ON_ERROR_STOP=1 -v base="$POSTGRES_DB" "$@"' sh "$@"; }
psql_en() { docker exec -i -e BASE="$1" "$PG_CONTAINER" sh -c 'exec psql -U "$POSTGRES_USER" -d "$BASE" -At -F " " -v ON_ERROR_STOP=1'; }

iniciar_detenidos() {
  local contenedor resultado=0
  for contenedor in "${DETENIDOS[@]}"; do
    log "iniciando $(nombre_de "$contenedor")"
    docker start "$contenedor" >/dev/null || { log "ERROR: no se pudo iniciar $(nombre_de "$contenedor"); inícielo a mano" >&2; resultado=1; }
  done
  DETENIDOS=()
  return "$resultado"
}

al_salir() {
  local codigo=$?
  trap - EXIT
  [ "$codigo" -ne 0 ] || exit 0
  if [ "$DATOS_REEMPLAZADOS" -eq 0 ]; then
    if [ "$BASE_NUEVA_CREADA" -eq 1 ]; then
      psql_admin -c "DROP DATABASE IF EXISTS \"$BASE_NUEVA\"" >/dev/null 2>&1 || log "quedó la base temporal $BASE_NUEVA; bórrela a mano" >&2
    fi
    iniciar_detenidos || true
    log "FALLÓ: la restauración no se hizo; los datos actuales no cambiaron" >&2
  else
    {
      log "FALLÓ con los datos ya reemplazados: la restauración está INCOMPLETA."
      log "api y worker quedan detenidos para que nadie trabaje sobre datos incompletos. Corrija el problema y repita la restauración."
      if [ -n "$PREVIA" ]; then log "Para volver a los datos anteriores: $0 $PREVIA"; fi
      if [ "$EXISTE" != 0 ]; then log "La base anterior sigue en el servidor como ${BASE_NUEVA}_anterior; bórrela cuando ya no la necesite."; fi
    } >&2
  fi
  exit "$codigo"
}
trap al_salir EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

log "1/6 verificando integridad de la copia"
( cd "$SRC" && sha256sum --check --quiet SHA256SUMS ) || fail "las sumas SHA-256 no coinciden"
gzip -t "$TARBALL" || fail "el archivo del bucket está corrupto"
docker exec -i "$PG_CONTAINER" pg_restore --list < "$SRC/gafer.dump" > /dev/null || fail "el dump no es legible"

log "2/6 deteniendo api y worker"
if [ -n "$PROYECTO" ]; then
  for servicio in api worker; do
    IDS="$(docker ps -q --filter "label=com.docker.compose.project=$PROYECTO" --filter "label=com.docker.compose.service=$servicio")"
    [ -n "$IDS" ] || log "$servicio ya estaba detenido"
    for id in $IDS; do
      docker stop "$id" >/dev/null || fail "no se pudo detener $servicio"
      DETENIDOS+=("$id")
    done
  done
else
  log "PostgreSQL no pertenece a un proyecto de Compose: no hay api ni worker que detener"
fi
CONEXIONES="$(psql_admin <<'SQL'
SELECT count(*) FROM pg_stat_activity WHERE datname = :'base' AND backend_type = 'client backend';
SQL
)"
[ "$CONEXIONES" = 0 ] || fail "hay $CONEXIONES conexiones abiertas a la base (otra API, un cliente SQL o una migración); ciérrelas y repita"

if [ "$COPIA_PREVIA" -eq 1 ]; then
  log "3/6 guardando una copia de los datos actuales"
  DIR_PREVIA="${BACKUP_DIR:-$(dirname "$SRC")}"
  REGISTRO="$(mktemp)"
  # Sin retención: borrar copias antiguas ahora podría llevarse la que se está restaurando.
  if ! BACKUP_DIR="$DIR_PREVIA" MINIO_BUCKET="$MINIO_BUCKET" OMITIR_RETENCION=1 "$AQUI/backup.sh" > "$REGISTRO" 2>&1; then
    sed 's/^/  /' "$REGISTRO" >&2
    rm -f "$REGISTRO"
    fail "no se pudieron copiar los datos actuales. Si están dañados y acepta perderlos, repita con --sin-copia-previa"
  fi
  PREVIA="$(sed -n 's/^\[backup [^]]*\] OK: \(.*\) (.*)$/\1/p' "$REGISTRO")"
  rm -f "$REGISTRO"
  [ -n "$PREVIA" ] && [ -d "$PREVIA" ] || fail "no se encontró la copia previa recién creada"
  log "copia previa: $PREVIA"
else
  log "3/6 sin copia previa (--sin-copia-previa)"
fi

# Estructura de una base, para avisar si la copia es de otra versión del sistema.
estructura() {
  psql_en "$1" <<'SQL'
SELECT md5(coalesce(string_agg(table_name || '.' || column_name || ':' || data_type, ',' ORDER BY table_name, column_name), ''))
FROM information_schema.columns WHERE table_schema = 'public';
SQL
}

log "4/6 restaurando PostgreSQL en una base nueva"
BASE="$(psql_admin <<'SQL'
SELECT :'base';
SQL
)"
EXISTE="$(psql_admin <<'SQL'
SELECT count(*) FROM pg_database WHERE datname = :'base';
SQL
)"
ESTRUCTURA_ANTERIOR=''
[ "$EXISTE" = 0 ] || ESTRUCTURA_ANTERIOR="$(estructura "$BASE")"
psql_admin -c "CREATE DATABASE \"$BASE_NUEVA\" TEMPLATE template0" >/dev/null || fail "no se pudo crear la base nueva"
BASE_NUEVA_CREADA=1
docker exec -i -e BASE="$BASE_NUEVA" "$PG_CONTAINER" sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$BASE" --no-owner --exit-on-error' < "$SRC/gafer.dump" || fail "pg_restore falló"

ESPERADOS="$(sed -n '/^\[pg_row_counts\]$/,$p' "$SRC/manifest.txt" | tail -n +2)"
ACTUALES="$(psql_en "$BASE_NUEVA" <<'SQL'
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
ESTRUCTURA_NUEVA="$(estructura "$BASE_NUEVA")"

log "5/6 reemplazando la base y restaurando el bucket $MINIO_BUCKET"
# El tar contiene el directorio "gafer-mirror". Se copia antes del reemplazo: si no hay espacio, aún no cambió nada.
docker exec "$MINIO_CONTAINER" rm -rf /tmp/mirror /tmp/gafer-mirror
gzip -dc "$TARBALL" | docker cp - "$MINIO_CONTAINER:/tmp" || fail "no se pudieron copiar los archivos al contenedor de MinIO"
# Los dos cambios de nombre van en una transacción: o la base nueva queda en su lugar, o la actual sigue igual.
if [ "$EXISTE" = 0 ]; then
  psql_admin -c "ALTER DATABASE \"$BASE_NUEVA\" RENAME TO \"$BASE\"" >/dev/null || fail "no se pudo activar la base restaurada"
else
  psql_admin >/dev/null <<SQL || fail "no se pudo reemplazar la base"
BEGIN;
ALTER DATABASE "$BASE" RENAME TO "${BASE_NUEVA}_anterior";
ALTER DATABASE "$BASE_NUEVA" RENAME TO "$BASE";
COMMIT;
SQL
fi
DATOS_REEMPLAZADOS=1
docker exec "$MINIO_CONTAINER" sh -c '
  set -e
  export MC_CONFIG_DIR=/tmp/mc-backup
  mc alias set local http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
  mc mb --ignore-existing "local/'"$MINIO_BUCKET"'" >/dev/null
  mc mirror --quiet --overwrite --remove /tmp/gafer-mirror "local/'"$MINIO_BUCKET"'"
' || fail "no se pudo restaurar el bucket $MINIO_BUCKET"
OBJETOS_RESTAURADOS="$(docker exec "$MINIO_CONTAINER" sh -c \
  'export MC_CONFIG_DIR=/tmp/mc-backup; mc ls --recursive "local/'"$MINIO_BUCKET"'" | wc -l' | tr -d '[:space:]')"
docker exec "$MINIO_CONTAINER" rm -rf /tmp/gafer-mirror
OBJETOS_ESPERADOS="$(sed -n 's/^minio_objects=//p' "$SRC/manifest.txt")"
[ "$OBJETOS_RESTAURADOS" = "$OBJETOS_ESPERADOS" ] \
  || fail "objetos en el bucket: esperados $OBJETOS_ESPERADOS, restaurados $OBJETOS_RESTAURADOS"
[ "$EXISTE" = 0 ] || psql_admin -c "DROP DATABASE \"${BASE_NUEVA}_anterior\"" >/dev/null \
  || log "AVISO: no se pudo borrar la base anterior (${BASE_NUEVA}_anterior); bórrela a mano para liberar espacio" >&2

log "6/6 iniciando api y worker"
TABLAS="$(printf '%s\n' "$ACTUALES" | grep -c . || true)"
RESULTADO=0
iniciar_detenidos || RESULTADO=1
trap - EXIT
log "OK: $TABLAS tablas con conteos idénticos; $OBJETOS_RESTAURADOS objetos en $MINIO_BUCKET"
[ -z "$PREVIA" ] || log "los datos que había antes quedaron en $PREVIA"
if [ "$ESTRUCTURA_ANTERIOR" != "$ESTRUCTURA_NUEVA" ]; then
  log "AVISO: la estructura de la base cambió: la copia puede ser de otra versión del sistema. Vuelva a desplegar (Deploy en Dokploy) la versión que va a usar, para que se apliquen sus migraciones."
fi
[ "$RESULTADO" -eq 0 ] || fail "los datos se restauraron, pero api o worker no iniciaron"
