# shellcheck shell=bash
# Resuelve los contenedores de PostgreSQL y MinIO para backup.sh y restore.sh (se incluye con `source`).
#
# Orden de prioridad:
#   1. PG_CONTAINER / MINIO_CONTAINER: nombre o ID explícito del contenedor.
#   2. COMPOSE_PROJECT: nombre del proyecto de Docker Compose. Se busca el contenedor en marcha por las etiquetas
#      com.docker.compose.project / com.docker.compose.service (servicios PG_SERVICE=postgres, MINIO_SERVICE=minio).
#      Útil en Dokploy, donde los nombres de contenedor los genera la plataforma (p. ej. <appName>-postgres-1).
#   3. Nombres fijos del compose genérico (infra/prod/docker-compose.yml): gafer-postgres y gafer-minio.

contenedor_compose() {
  local proyecto="$1" servicio="$2" ids
  ids="$(docker ps -q \
    --filter "label=com.docker.compose.project=$proyecto" \
    --filter "label=com.docker.compose.service=$servicio")"
  if [ -z "$ids" ]; then
    printf 'No hay un contenedor en marcha del servicio "%s" en el proyecto "%s"\n' "$servicio" "$proyecto" >&2
    return 1
  fi
  if [ "$(printf '%s\n' "$ids" | wc -l)" -ne 1 ]; then
    printf 'Hay más de un contenedor del servicio "%s" en el proyecto "%s"; defina el contenedor explícitamente\n' \
      "$servicio" "$proyecto" >&2
    return 1
  fi
  printf '%s\n' "$ids"
}

resolver_contenedores() {
  if [ -z "${PG_CONTAINER:-}" ]; then
    if [ -n "${COMPOSE_PROJECT:-}" ]; then
      PG_CONTAINER="$(contenedor_compose "$COMPOSE_PROJECT" "${PG_SERVICE:-postgres}")" || return 1
    else
      PG_CONTAINER=gafer-postgres
    fi
  fi
  if [ -z "${MINIO_CONTAINER:-}" ]; then
    if [ -n "${COMPOSE_PROJECT:-}" ]; then
      MINIO_CONTAINER="$(contenedor_compose "$COMPOSE_PROJECT" "${MINIO_SERVICE:-minio}")" || return 1
    else
      MINIO_CONTAINER=gafer-minio
    fi
  fi
  export PG_CONTAINER MINIO_CONTAINER
}
