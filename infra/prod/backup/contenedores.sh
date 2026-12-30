# shellcheck shell=bash
# Resuelve los contenedores de GAFER para backup.sh y restore.sh (se incluye con `source`).
#
# Orden de prioridad:
#   1. PG_CONTAINER / MINIO_CONTAINER: nombre o ID explícito del contenedor.
#   2. COMPOSE_PROJECT: nombre del proyecto de Docker Compose. Se busca el contenedor en marcha por las etiquetas
#      com.docker.compose.project / com.docker.compose.service (servicios PG_SERVICE=postgres, MINIO_SERVICE=minio).
#      En Dokploy es el "App Name" del servicio (p. ej. gafer-ab12cd).
#   3. Detección automática: el único proyecto del servidor creado con infra/prod/docker-compose.yml (VPS) o
#      infra/prod/docker-compose.dokploy.yml (Dokploy), o que tenga el contenedor gafer-postgres. Si no hay ninguno, o hay varios, termina con un error que
#      dice qué definir: nunca elige uno al azar.

contenedor_compose() {
  local proyecto="$1" servicio="$2" ids
  ids="$(docker ps -q \
    --filter "label=com.docker.compose.project=$proyecto" \
    --filter "label=com.docker.compose.service=$servicio")"
  if [ -z "$ids" ]; then
    printf 'ERROR: no hay un contenedor en marcha del servicio "%s" en el proyecto "%s"\n' "$servicio" "$proyecto" >&2
    return 1
  fi
  if [ "$(printf '%s\n' "$ids" | wc -l)" -ne 1 ]; then
    printf 'ERROR: hay más de un contenedor del servicio "%s" en el proyecto "%s"; defina el contenedor explícitamente\n' \
      "$servicio" "$proyecto" >&2
    return 1
  fi
  printf '%s\n' "$ids"
}

# Proyectos de GAFER del servidor, uno por línea. Incluye los detenidos: si el de producción está apagado y hay otro de
# pruebas en marcha, son dos candidatos y no se elige el de pruebas por descarte.
proyectos_gafer() {
  docker ps -a --filter "label=com.docker.compose.service=${PG_SERVICE:-postgres}" \
    --format '{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.config_files"}}|{{.Names}}' \
    | awk -F'|' '$3 == "gafer-postgres" || $2 ~ /(^|\/)infra\/prod\/docker-compose(\.dokploy)?\.yml(,|$)/ { print $1 }' \
    | sort -u
}

detectar_proyecto() {
  local proyectos
  proyectos="$(proyectos_gafer)" || { echo 'ERROR: no se pudo consultar Docker (¿está en marcha y tiene permisos?)' >&2; return 1; }
  if [ -z "$proyectos" ]; then
    {
      echo 'ERROR: no se pudo determinar el proyecto de Docker Compose de GAFER: no hay ninguno creado con'
      echo 'infra/prod/docker-compose.yml ni con infra/prod/docker-compose.dokploy.yml.'
    } >&2
  elif [ "$(printf '%s\n' "$proyectos" | wc -l)" -ne 1 ]; then
    { echo 'ERROR: hay más de un proyecto de GAFER en este servidor:'; printf '%s\n' "$proyectos" | sed 's/^/  - /'; } >&2
  else
    printf '%s\n' "$proyectos"
    return 0
  fi
  {
    echo 'Defina COMPOSE_PROJECT con el nombre del proyecto (en Dokploy, el "App Name" del servicio). Para verlo:'
    echo '  docker ps --filter label=com.docker.compose.service=postgres --format '"'"'{{.Label "com.docker.compose.project"}}'"'"
    echo 'Para la copia programada, escriba COMPOSE_PROJECT=<proyecto> en /etc/default/gafer-backup.'
  } >&2
  return 1
}

resolver_contenedores() {
  if [ -z "${COMPOSE_PROJECT:-}" ] && { [ -z "${PG_CONTAINER:-}" ] || [ -z "${MINIO_CONTAINER:-}" ]; }; then
    COMPOSE_PROJECT="$(detectar_proyecto)" || return 1
  fi
  if [ -z "${PG_CONTAINER:-}" ]; then
    PG_CONTAINER="$(contenedor_compose "$COMPOSE_PROJECT" "${PG_SERVICE:-postgres}")" || return 1
  fi
  if [ -z "${MINIO_CONTAINER:-}" ]; then
    MINIO_CONTAINER="$(contenedor_compose "$COMPOSE_PROJECT" "${MINIO_SERVICE:-minio}")" || return 1
  fi
  export PG_CONTAINER MINIO_CONTAINER
}
