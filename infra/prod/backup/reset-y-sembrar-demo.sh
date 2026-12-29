#!/usr/bin/env bash
# Reset y resembrado seguro del entorno DEMO de GAFER en Dokploy (exclusivo gafer-ypvocu).
# Aborta si detecta GAFER_MODO_OPERACION=produccion o si Redis está conectado a redes externas.
#
# Uso:
#   ./reset-y-sembrar-demo.sh --fase reset [prefijo_proyecto]
#   GAFER_SEED_CLAVE='<clave>' ./reset-y-sembrar-demo.sh --fase sembrar [prefijo_proyecto]

set -euo pipefail

FASE=""
PREFIX="gafer-ypvocu"

while [ $# -gt 0 ]; do
  case "$1" in
    --fase) FASE="${2:-}"; shift 2 ;;
    --*) echo "ERROR: opción desconocida: $1" >&2; exit 1 ;;
    *) PREFIX="$1"; shift ;;
  esac
done

case "$FASE" in
  reset|sembrar) ;;
  *) echo "Uso: $0 --fase reset|sembrar [prefijo_proyecto]" >&2; exit 1 ;;
esac

API_C="${PREFIX}-api-1"
WORKER_C="${PREFIX}-worker-1"
PG_C="${PREFIX}-postgres-1"
REDIS_C="${PREFIX}-redis-1"
MINIO_C="${PREFIX}-minio-1"
LOCK_FILE="/tmp/gafer-reset-${PREFIX}.lock"

STOPPED_BY_SCRIPT=()

log() { printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

al_salir() {
  local rc=$?
  if [ "$rc" -ne 0 ] && [ "${#STOPPED_BY_SCRIPT[@]}" -gt 0 ]; then
    log "ADVERTENCIA: la operación falló; reanudando servicios detenidos (${STOPPED_BY_SCRIPT[*]})..."
    for c in "${STOPPED_BY_SCRIPT[@]}"; do
      docker start "$c" >/dev/null 2>&1 || log "No se pudo iniciar $c; revísalo manualmente."
    done
  fi
  exit "$rc"
}
trap al_salir EXIT INT TERM

for cmd in docker flock grep sed awk; do
  command -v "$cmd" >/dev/null 2>&1 || die "Falta herramienta requerida: $cmd"
done

exec 9>"$LOCK_FILE"
flock -n 9 || die "Ya hay otro reset/sembrado en ejecución para ${PREFIX}."

# Verificar que los contenedores existen
for c in "$API_C" "$WORKER_C" "$PG_C" "$REDIS_C" "$MINIO_C"; do
  docker inspect "$c" >/dev/null 2>&1 || die "Contenedor no encontrado: $c"
done

# Verificar que NO estamos en modo producción definitiva
MODO="$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$API_C" | awk -F= '$1=="GAFER_MODO_OPERACION"{print $2}')"
if [ "${MODO,,}" = "produccion" ]; then
  die "ABORTADO: ${API_C} tiene GAFER_MODO_OPERACION=produccion."
fi

# Resolver red interna exclusiva de este proyecto
INTERNAL_NET="$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{if ne $k "dokploy-network"}}{{$k}}{{end}}{{end}}' "$PG_C")"
[ -n "$INTERNAL_NET" ] || die "No se pudo determinar la red interna de ${PG_C}."

if [ "$FASE" = "reset" ]; then
  # 1. Confirmar que Redis es exclusivo de este proyecto (solo conectado a INTERNAL_NET)
  REDIS_NETS="$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' "$REDIS_C" | awk 'NF')"
  if [ "$REDIS_NETS" != "$INTERNAL_NET" ]; then
    die "ABORTADO: ${REDIS_C} está conectado a redes inesperadas (${REDIS_NETS}); esperado solo '${INTERNAL_NET}'."
  fi

  # 2. Confirmar que PG, Redis y MinIO estén corriendo
  for c in "$PG_C" "$REDIS_C" "$MINIO_C"; do
    [ "$(docker inspect -f '{{.State.Running}}' "$c")" = "true" ] || die "Contenedor no está en ejecución: $c"
  done

  # 3. Detener escrituras de API y worker
  for c in "$API_C" "$WORKER_C"; do
    if [ "$(docker inspect -f '{{.State.Running}}' "$c")" = "true" ]; then
      log "Deteniendo $c..."
      docker stop "$c" >/dev/null
      STOPPED_BY_SCRIPT+=("$c")
    fi
  done

  # 4. Recrear PostgreSQL vacío (migrate volverá a crear 001..044 al pulsar Deploy)
  log "Recreando base de datos en $PG_C..."
  docker exec "$PG_C" sh -ec '
    psql -U "$POSTGRES_USER" -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '\''$POSTGRES_DB'\'' AND pid <> pg_backend_pid();" >/dev/null
    dropdb -U "$POSTGRES_USER" "$POSTGRES_DB"
    createdb -U "$POSTGRES_USER" "$POSTGRES_DB"
  '

  # 5. Vaciar objetos del bucket MinIO SIN ocultar errores
  log "Vaciando objetos del bucket en $MINIO_C..."
  docker exec "$MINIO_C" sh -ec '
    export MC_CONFIG_DIR=/tmp/mc
    BUCKET="${MINIO_BUCKET:-gafer-docs}"
    mc alias set local http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
    if mc stat "local/${BUCKET}" >/dev/null 2>&1; then
      COUNT="$(mc ls --recursive "local/${BUCKET}" | wc -l)"
      if [ "$COUNT" -gt 0 ]; then
        mc rm --recursive --force "local/${BUCKET}"
      fi
      REMAIN="$(mc ls --recursive "local/${BUCKET}" | wc -l)"
      [ "$REMAIN" -eq 0 ] || { echo "Quedaron ${REMAIN} objetos sin borrar en ${BUCKET}" >&2; exit 1; }
      echo "Bucket ${BUCKET} vaciado (eliminados: ${COUNT})."
    else
      mc mb "local/${BUCKET}"
      mc anonymous set none "local/${BUCKET}"
      echo "Bucket ${BUCKET} creado privado."
    fi
  '

  # 6. Limpiar Redis (ya verificado como exclusivo de INTERNAL_NET)
  log "Limpiando Redis exclusivo ($REDIS_C)..."
  docker exec "$REDIS_C" sh -ec '
    if [ -n "${REDIS_PASSWORD:-}" ]; then export REDISCLI_AUTH="$REDIS_PASSWORD"; fi
    OUT="$(redis-cli FLUSHALL)"
    [ "$OUT" = "OK" ] || { echo "Respuesta inesperada de FLUSHALL: $OUT" >&2; exit 1; }
    echo "Redis limpiado (FLUSHALL -> OK)."
  '

  STOPPED_BY_SCRIPT=()
  log "RESET COMPLETADO. Ahora pulsa 'Deploy' en Dokploy para reconstruir, migrar (001..044) y arrancar api/worker/web."
  exit 0
fi

# --- FASE SEMBRAR ---
[ -n "${GAFER_SEED_CLAVE:-}" ] || die "Define GAFER_SEED_CLAVE en el entorno antes de ejecutar --fase sembrar."

for c in "$API_C" "$WORKER_C" "$PG_C" "$REDIS_C" "$MINIO_C"; do
  HEALTH="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}running{{end}}' "$c")"
  [ "$HEALTH" = "healthy" ] || [ "$HEALTH" = "running" ] || die "Contenedor $c no está sano (estado: $HEALTH)."
done

API_IMG="$(docker inspect -f '{{.Image}}' "$API_C")"
DB_URL="$(docker exec "$API_C" node -e "console.log('postgresql://'+encodeURIComponent(process.env.POSTGRES_USER)+':'+encodeURIComponent(process.env.POSTGRES_PASSWORD)+'@postgres:5432/'+process.env.POSTGRES_DB)")"

# Copiar únicamente variables POSTGRES_* y MINIO_* sin imprimirlas
ENV_ARGS=()
while IFS= read -r line; do
  [ -n "$line" ] && ENV_ARGS+=(-e "$line")
done < <(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$API_C" | grep -E '^(POSTGRES_|MINIO_)')

log "Ejecutando seed-demo.js en red ${INTERNAL_NET}..."
docker run --rm --network "$INTERNAL_NET" \
  -e NODE_ENV=development \
  -e "DATABASE_URL=$DB_URL" \
  -e "GAFER_SEED_CLAVE=$GAFER_SEED_CLAVE" \
  "${ENV_ARGS[@]}" \
  "$API_IMG" node dist/database/seed/seed-demo.js --confirmar-destino-remoto

log "Ejecutando seed-operacion-demo.js contra http://api:3000/api..."
docker run --rm --network "$INTERNAL_NET" \
  -e NODE_ENV=development \
  -e "DATABASE_URL=$DB_URL" \
  -e "GAFER_SEED_CLAVE=$GAFER_SEED_CLAVE" \
  -e "GAFER_API_URL=http://api:3000/api" \
  "${ENV_ARGS[@]}" \
  "$API_IMG" node dist/database/seed/seed-operacion-demo.js --confirmar-destino-remoto

log "RESEMBRADO DEMO COMPLETADO."
