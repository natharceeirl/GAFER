#!/usr/bin/env bash
# Simulacro de restauración con contenedores desechables (no toca producción).
# Levanta PostgreSQL y MinIO aislados (sin publicar puertos) y dos contenedores que hacen de api y worker, carga datos
# y ejecuta backup.sh. Luego prueba restore.sh en los casos reales y compara checksums:
#   - la base ya pasó a una versión posterior (tablas y objetos que la copia no conoce);
#   - la base y el bucket se perdieron;
#   - la copia está dañada o hay alguien conectado: debe fallar sin cambiar los datos.
# Limpia todo al terminar.
#   Uso: infra/prod/backup/drill.sh
set -Eeuo pipefail

AQUI="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$AQUI/../../.." && pwd)"
SUFIJO="$$"
PG="gafer-drill-pg-$SUFIJO"
MINIO="gafer-drill-minio-$SUFIJO"
RED="gafer-drill-net-$SUFIJO"
PROYECTO="gafer-drill-$SUFIJO"
API="gafer-drill-api-$SUFIJO"
WORKER="gafer-drill-worker-$SUFIJO"
DESTINO="$(mktemp -d)"
IMG_MINIO='ghcr.io/coollabsio/minio@sha256:69b55a1c1c5dc285ce04db96689f5b2102317fc77a50680a1874ca6efd1c87f9'
BUCKET=gafer-docs

log() { printf '\n=== %s\n' "$*"; }
limpiar() {
  log "Limpieza"
  docker rm -f -v "$PG" "$MINIO" "$API" "$WORKER" >/dev/null 2>&1 || true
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
servicio() { printf -- '--label com.docker.compose.project=%s --label com.docker.compose.service=%s' "$PROYECTO" "$1"; }
# shellcheck disable=SC2046  # las etiquetas se separan a propósito
docker run -d --name "$PG" $(servicio postgres) --network "$RED" -e POSTGRES_USER=gafer -e POSTGRES_PASSWORD=drill -e POSTGRES_DB=gafer postgres:16-alpine >/dev/null
# shellcheck disable=SC2046
docker run -d --name "$MINIO" $(servicio minio) --network "$RED" -e MINIO_ROOT_USER=drilluser -e MINIO_ROOT_PASSWORD=drillpassword123 "$IMG_MINIO" server /data >/dev/null
# shellcheck disable=SC2046
docker run -d --init --name "$API" $(servicio api) --network none postgres:16-alpine sleep infinity >/dev/null
# shellcheck disable=SC2046
docker run -d --init --name "$WORKER" $(servicio worker) --network none postgres:16-alpine sleep infinity >/dev/null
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
COMPOSE_PROJECT="$PROYECTO" MINIO_BUCKET="$BUCKET" BACKUP_DIR="$DESTINO" "$AQUI/backup.sh"
COPIA="$(find "$DESTINO" -mindepth 1 -maxdepth 1 -type d -name '20*' | head -1)"
ls -la "$COPIA"
cat "$COPIA/manifest.txt"

restaurar() { COMPOSE_PROJECT="$PROYECTO" "$AQUI/restore.sh" "$@"; }
en_marcha() { [ "$(docker inspect -f '{{.State.Running}}' "$API" "$WORKER" | sort -u)" = true ]; }
comparar() {
  local pg_despues minio_despues
  pg_despues="$(huella_pg)"
  minio_despues="$(huella_minio | tr '\n' ' ')"
  echo "Huella PG    : $pg_despues"
  echo "Huella MinIO : $minio_despues"
  [ "$PG_ANTES" = "$pg_despues" ] || { echo "FALLO: la huella de PostgreSQL difiere"; exit 1; }
  [ "$MINIO_ANTES" = "$minio_despues" ] || { echo "FALLO: la huella de MinIO difiere"; exit 1; }
  en_marcha || { echo "FALLO: api y worker no quedaron en marcha"; exit 1; }
  [ "$(psqlc -c "SELECT count(*) FROM pg_database WHERE datname LIKE 'gafer_restaurada%'")" = 0 ] \
    || { echo "FALLO: quedaron bases temporales"; exit 1; }
}

log "Caso 1: restaurar sobre una versión posterior (tabla nueva que depende de una anterior, filas y objetos nuevos)"
psqlc <<'SQL' >/dev/null
CREATE TABLE drill_version_nueva (id serial PRIMARY KEY, dato_id int NOT NULL REFERENCES drill_datos(id));
INSERT INTO drill_version_nueva (dato_id) SELECT id FROM drill_datos LIMIT 10;
ALTER TABLE drill_datos ADD COLUMN columna_nueva text;
DELETE FROM drill_datos WHERE id > 400;
SQL
mcc "echo nuevo > /tmp/nuevo.txt; mc cp --quiet /tmp/nuevo.txt local/$BUCKET/carpeta/objeto-nuevo.txt >/dev/null"
restaurar "$COPIA" --yes | tee "$DESTINO/caso1.log"
comparar
PREVIA="$(sed -n 's/.*copia previa: //p' "$DESTINO/caso1.log")"
grep -q '^drill_version_nueva 10$' "$PREVIA/manifest.txt" || { echo "FALLO: la copia previa no tiene los datos reemplazados"; exit 1; }
grep -q 'puede ser de otra versión del sistema' "$DESTINO/caso1.log" || { echo "FALLO: no avisó que la copia es de otra versión"; exit 1; }
echo "OK: sin restos de la versión posterior; los datos reemplazados están en $PREVIA"

log "Caso 2: la base y el bucket se perdieron"
docker exec "$PG" psql -U gafer -d gafer -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
mcc "mc rm --recursive --force local/$BUCKET >/dev/null"
restaurar "$COPIA" --yes
comparar

debe_fallar_sin_cambios() {
  local caso="$1" codigo=0; shift
  "$@" || codigo=$?
  [ "$codigo" -ne 0 ] || { echo "FALLO: restore.sh devolvió 0 ($caso)"; exit 1; }
  comparar
  echo "OK: código $codigo y datos sin cambios ($caso)"
}

log "Caso 3: errores que no deben cambiar los datos"
debe_fallar_sin_cambios "sin confirmar" restaurar "$COPIA" < /dev/null
MALA="$DESTINO/mala"
cp -r "$COPIA" "$MALA"
printf 'x' >> "$MALA/gafer.dump"
debe_fallar_sin_cambios "suma incorrecta" restaurar "$MALA" --yes
cp "$COPIA/gafer.dump" "$MALA/gafer.dump"
sed -i 's/^drill_datos 500$/drill_datos 499/' "$MALA/manifest.txt"
( cd "$MALA" && sha256sum gafer.dump "minio-$BUCKET.tar.gz" manifest.txt > SHA256SUMS )
debe_fallar_sin_cambios "conteos distintos" restaurar "$MALA" --yes
docker exec -d "$PG" psql -U gafer -d gafer -c 'SELECT pg_sleep(60)'
sleep 1
debe_fallar_sin_cambios "alguien conectado a la base" restaurar "$COPIA" --yes

echo "SIMULACRO EXITOSO: PostgreSQL y MinIO restaurados con checksums idénticos."

log "Prueba negativa: backup.sh debe fallar (código != 0) si un contenedor no existe"
if PG_CONTAINER=no-existe MINIO_CONTAINER="$MINIO" BACKUP_DIR="$DESTINO" "$AQUI/backup.sh"; then
  echo "FALLO: backup.sh devolvió 0 con un contenedor inexistente"; exit 1
else
  echo "OK: backup.sh devolvió código $? ante el fallo; no quedaron copias parciales: $(find "$DESTINO" -name '.partial-*' | wc -l)"
fi
