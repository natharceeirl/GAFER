#!/usr/bin/env bash
# Simulacro de restauración con contenedores desechables (no toca producción).
# Levanta PostgreSQL y MinIO aislados (sin publicar puertos), carga datos, ejecuta backup.sh,
# DESTRUYE la base y el bucket, ejecuta restore.sh y compara checksums. Limpia todo al terminar.
#   Uso: infra/prod/backup/drill.sh
set -Eeuo pipefail

AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../../.." && pwd)"
SUFIJO="$$"
PG="gafer-drill-pg-$SUFIJO"
MINIO="gafer-drill-minio-$SUFIJO"
RED="gafer-drill-net-$SUFIJO"
DESTINO="$(mktemp -d)"
IMG_MINIO='ghcr.io/coollabsio/minio@sha256:69b55a1c1c5dc285ce04db96689f5b2102317fc77a50680a1874ca6efd1c87f9'
BUCKET=gafer-docs

log() { printf '\n=== %s\n' "$*"; }
limpiar() {
  log "Limpieza"
  docker rm -f -v "$PG" "$MINIO" >/dev/null 2>&1 || true
  docker network rm "$RED" >/dev/null 2>&1 || true
  rm -rf "$DESTINO"
}
trap limpiar EXIT

psqlc() { docker exec -i "$PG" psql -U gafer -d gafer -v ON_ERROR_STOP=1 -At "$@"; }
mcc() { docker exec "$MINIO" sh -c "export MC_CONFIG_DIR=/tmp/mc-drill; mc alias set local http://127.0.0.1:9000 \"\$MINIO_ROOT_USER\" \"\$MINIO_ROOT_PASSWORD\" >/dev/null; $*"; }

huella_pg() {
  # Checksum del contenido de todas las tablas públicas (independiente del orden físico).
  psqlc <<'SQL'
SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
  SELECT table_name || ':' || (xpath('/row/h/text()',
    query_to_xml(format('select md5(coalesce(string_agg(x::text, '','' order by x::text), '''')) as h from %I.%I x', table_schema, table_name), false, true, '')))[1]::text AS t
  FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE') s;
SQL
}
huella_minio() {
  # md5 del contenido de cada objeto (ordenado por nombre) + número de objetos.
  mcc "for o in \$(mc find local/$BUCKET | sort); do echo \$o \$(mc cat \$o | md5sum | cut -d' ' -f1); done | tee /tmp/h.txt | md5sum | cut -d' ' -f1; wc -l < /tmp/h.txt"
}

log "Contenedores desechables"
docker network create --internal "$RED" >/dev/null
docker run -d --name "$PG" --network "$RED" -e POSTGRES_USER=gafer -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=gafer postgres:16-alpine >/dev/null
docker run -d --name "$MINIO" --network "$RED" -e MINIO_ROOT_USER=drilluser -e MINIO_ROOT_PASSWORD=drillpassword123 "$IMG_MINIO" server /data >/dev/null
until docker exec "$PG" pg_isready -U gafer -d gafer >/dev/null 2>&1; do sleep 1; done
sleep 3  # pg_isready responde durante el init; esperar a que reinicie
until docker exec "$PG" pg_isready -U gafer -d gafer >/dev/null 2>&1; do sleep 1; done
until mcc "mc ready local" >/dev/null 2>&1; do sleep 1; done

log "Carga de datos: migraciones reales de infra/migrations + filas de prueba + objetos"
for f in "$RAIZ"/infra/migrations/*.up.sql; do
  psqlc < "$f" >/dev/null
done
psqlc -c "SELECT count(*) || ' tablas creadas' FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'"
psqlc <<'SQL' >/dev/null
CREATE TABLE IF NOT EXISTS drill_datos (id serial PRIMARY KEY, texto text NOT NULL, valor numeric NOT NULL, creado timestamptz NOT NULL DEFAULT now());
INSERT INTO drill_datos (texto, valor) SELECT 'fila-' || g, g * 1.5 FROM generate_series(1, 500) g;
SQL
mcc "mc mb --ignore-existing local/$BUCKET >/dev/null
  for i in 1 2 3 4 5; do head -c \$((i*2048)) /dev/urandom > /tmp/obj\$i.bin; mc cp --quiet /tmp/obj\$i.bin local/$BUCKET/carpeta/objeto-\$i.bin; done"

PG_ANTES="$(huella_pg)"
MINIO_ANTES="$(huella_minio | tr '\n' ' ')"
echo "Huella PG antes   : $PG_ANTES"
echo "Huella MinIO antes: $MINIO_ANTES (md5 contenido, nº objetos)"
psqlc -c "SELECT 'drill_datos filas=' || count(*) FROM drill_datos"

log "Backup"
PG_CONTAINER="$PG" MINIO_CONTAINER="$MINIO" MINIO_BUCKET="$BUCKET" BACKUP_DIR="$DESTINO" "$AQUI/backup.sh"
COPIA="$(find "$DESTINO" -mindepth 1 -maxdepth 1 -type d -name '20*' | head -1)"
ls -la "$COPIA"
cat "$COPIA/manifest.txt"

log "DESTRUCCIÓN de la base y del bucket"
docker exec "$PG" psql -U gafer -d gafer -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
mcc "mc rm --recursive --force local/$BUCKET >/dev/null"
psqlc -c "SELECT 'tablas tras destruir: ' || count(*) FROM information_schema.tables WHERE table_schema='public'"
echo "objetos tras destruir: $(mcc "mc ls --recursive local/$BUCKET | wc -l")"

log "Restore"
PG_CONTAINER="$PG" MINIO_CONTAINER="$MINIO" MINIO_BUCKET="$BUCKET" "$AQUI/restore.sh" "$COPIA" --yes

log "Comparación final"
PG_DESPUES="$(huella_pg)"
MINIO_DESPUES="$(huella_minio | tr '\n' ' ')"
echo "Huella PG despues   : $PG_DESPUES"
echo "Huella MinIO despues: $MINIO_DESPUES"
psqlc -c "SELECT 'drill_datos filas=' || count(*) FROM drill_datos"
[ "$PG_ANTES" = "$PG_DESPUES" ] || { echo "FALLO: la huella de PostgreSQL difiere"; exit 1; }
[ "$MINIO_ANTES" = "$MINIO_DESPUES" ] || { echo "FALLO: la huella de MinIO difiere"; exit 1; }
echo "SIMULACRO EXITOSO: PostgreSQL y MinIO restaurados con checksums idénticos."

log "Prueba negativa: backup.sh debe fallar (código != 0) si un contenedor no existe"
if PG_CONTAINER=no-existe MINIO_CONTAINER="$MINIO" BACKUP_DIR="$DESTINO" "$AQUI/backup.sh"; then
  echo "FALLO: backup.sh devolvió 0 con un contenedor inexistente"; exit 1
else
  echo "OK: backup.sh devolvió código $? ante el fallo; no quedaron copias parciales: $(find "$DESTINO" -name '.partial-*' | wc -l)"
fi
