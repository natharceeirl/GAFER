#!/usr/bin/env bash
# Respaldo puntual consistente previo a un despliegue de GAFER en Dokploy (entorno provisional).
# NO requiere Backblaze B2 ni Cloudflare R2. NO modifica ni elimina datos existentes.
#
# Uso:
#   ./infra/prod/backup/respaldo-pre-despliegue.sh [prefijo_proyecto] [directorio_salida]
# Ejemplo para el entorno provisional actual:
#   ./infra/prod/backup/respaldo-pre-despliegue.sh gafer-ypvocu /root/gafer-backups

set -euo pipefail

PREFIX="${1:-gafer-ypvocu}"
BACKUP_ROOT="${2:-/root/gafer-backups}"
MIN_FREE_MB="${MIN_FREE_MB:-1024}"

API_C="${PREFIX}-api-1"
WORKER_C="${PREFIX}-worker-1"
PG_C="${PREFIX}-postgres-1"
REDIS_C="${PREFIX}-redis-1"
MINIO_C="${PREFIX}-minio-1"
WEB_C="${PREFIX}-web-1"

LOCK_FILE="/tmp/gafer-respaldo-${PREFIX}.lock"
PAUSED_CONTAINERS=()

umask 077

log() { printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

reanudar_contenedores() {
  local rc=$?
  for c in "${PAUSED_CONTAINERS[@]:-}"; do
    if [ -n "$c" ] && [ "$(docker inspect -f '{{.State.Paused}}' "$c" 2>/dev/null || echo false)" = "true" ]; then
      log "Reanudando contenedor $c..."
      docker unpause "$c" >/dev/null || log "ADVERTENCIA: no se pudo reanudar $c; ejecuta 'docker unpause $c'"
    fi
  done
  exit "$rc"
}
trap reanudar_contenedores EXIT INT TERM

# 1. Evitar ejecuciones simultáneas
for cmd in docker flock sha256sum df tar awk; do
  command -v "$cmd" >/dev/null 2>&1 || die "Falta herramienta requerida en el host: $cmd"
done

exec 9>"$LOCK_FILE"
flock -n 9 || die "Ya hay otro respaldo en ejecución para ${PREFIX} (${LOCK_FILE})."

# 2. Validar contenedores corriendo
for c in "$PG_C" "$MINIO_C" "$API_C" "$WORKER_C" "$REDIS_C" "$WEB_C"; do
  docker inspect "$c" >/dev/null 2>&1 || die "Contenedor no encontrado: $c"
  state="$(docker inspect -f '{{.State.Running}}' "$c")"
  [ "$state" = "true" ] || die "Contenedor no está en ejecución: $c"
done

# 3. Verificar herramientas dentro de PostgreSQL y resolver el volumen real de MinIO (MinIO no trae tar/gzip)
docker exec "$PG_C" sh -c 'command -v pg_dump >/dev/null && command -v pg_restore >/dev/null && command -v psql >/dev/null' \
  || die "Faltan pg_dump/pg_restore/psql dentro de $PG_C"
MINIO_VOL="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' "$MINIO_C")"
[ -n "$MINIO_VOL" ] || die "No se pudo resolver el volumen montado en /data de $MINIO_C"

# 4. Verificar espacio libre en disco antes de escribir
mkdir -p "$BACKUP_ROOT"
FREE_MB="$(df -Pm "$BACKUP_ROOT" | awk 'NR==2 {print $4}')"
[ "$FREE_MB" -ge "$MIN_FREE_MB" ] || die "Espacio insuficiente en $BACKUP_ROOT (${FREE_MB} MB libres; mínimo ${MIN_FREE_MB} MB)."

TS="$(date -u +%Y%m%d-%H%M%S)"
OUT="${BACKUP_ROOT}/pre-deploy-${PREFIX}-${TS}"
mkdir -p "$OUT"
chmod 700 "$OUT"

log "Iniciando respaldo puntual en $OUT"
log "IMPORTANTE: verifica que Autodeploy en Dokploy esté pausado o que no haya merges a main durante este respaldo."

# 5. Guardar inventario de imágenes/commit/volúmenes (sin variables secretas)
{
  echo "fecha_utc=${TS}"
  echo "prefijo=${PREFIX}"
  for c in "$API_C" "$WORKER_C" "$WEB_C" "$PG_C" "$REDIS_C" "$MINIO_C"; do
    echo "contenedor=${c} image=$(docker inspect -f '{{.Config.Image}}' "$c") image_id=$(docker inspect -f '{{.Image}}' "$c") started=$(docker inspect -f '{{.State.StartedAt}}' "$c")"
  done
  docker exec "$PG_C" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "SELECT '\''pg_db_size='\'' || pg_size_pretty(pg_database_size(current_database()));"'
  docker exec "$REDIS_C" sh -c 'if [ -n "${REDIS_PASSWORD:-}" ]; then export REDISCLI_AUTH="$REDIS_PASSWORD"; fi; echo "redis_bull_keys=$(redis-cli --scan --pattern '\''bull:*'\'' | wc -l)"' || true
} > "${OUT}/METADATA.txt"

# 6. Pausar escrituras de API y worker para consistencia PG <-> MinIO (trap garantiza unpause)
for c in "$API_C" "$WORKER_C"; do
  log "Pausando $c..."
  docker pause "$c" >/dev/null
  PAUSED_CONTAINERS+=("$c")
done

# 7. Respaldar PostgreSQL (formato custom comprimido)
log "Generando pg_dump de $PG_C..."
docker exec "$PG_C" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "${OUT}/postgres.dump"

# 8. Respaldar volumen completo de MinIO en solo lectura vía alpine (la imagen de MinIO no incluye tar/gzip)
log "Generando respaldo de MinIO (volumen ${MINIO_VOL}:/data:ro)..."
docker run --rm -v "${MINIO_VOL}:/data:ro" alpine tar -czf - -C /data . > "${OUT}/minio-data.tar.gz"

# 9. Reanudar API y worker explícitamente antes de verificar
for c in "${PAUSED_CONTAINERS[@]}"; do
  log "Reanudando $c..."
  docker unpause "$c" >/dev/null
done
PAUSED_CONTAINERS=()

# 10. Verificar integridad de ambos artefactos y generar SHA256SUMS
log "Verificando integridad de postgres.dump y minio-data.tar.gz..."
docker exec -i "$PG_C" pg_restore -l < "${OUT}/postgres.dump" >/dev/null
tar -tzf "${OUT}/minio-data.tar.gz" >/dev/null

chmod 600 "${OUT}/postgres.dump" "${OUT}/minio-data.tar.gz" "${OUT}/METADATA.txt"
(cd "$OUT" && sha256sum postgres.dump minio-data.tar.gz METADATA.txt > SHA256SUMS)
chmod 600 "${OUT}/SHA256SUMS"

log "Respaldo completado y verificado en: $OUT"
ls -lh "$OUT"
