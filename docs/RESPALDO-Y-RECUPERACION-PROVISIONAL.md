# Respaldo y recuperación del entorno provisional (Dokploy `gafer-ypvocu`)

Este procedimiento sirve para respaldar y, si fuera necesario, recuperar el entorno provisional antes de actualizar desde `7e9338a9` hacia la nueva versión.

> **Antes de fusionar o desplegar:** defina `GAFER_MODO_OPERACION=demo` en la pestaña *Environment* de `gafer-ypvocu`. Desde esta versión es obligatoria y sin ella el despliegue se detiene.

## 1. Respaldo previo al despliegue

Antes de fusionar a `main` o pulsar **Deploy** en Dokploy (desactivar temporalmente **Autodeploy** si está activo):

```bash
chmod +x infra/prod/backup/respaldo-pre-despliegue.sh
./infra/prod/backup/respaldo-pre-despliegue.sh gafer-ypvocu /root/gafer-backups
```

Qué protege el script:
- Usa `flock` para impedir respaldos simultáneos.
- Valida que los 6 contenedores estén arriba, que existan `pg_dump`, `pg_restore`, `psql`, resuelve el volumen real de MinIO (y lo respalda en solo lectura vía `alpine`, porque la imagen de MinIO no trae `tar`/`gzip`) y comprueba espacio libre mínimo (`MIN_FREE_MB=1024`).
- Registra en `METADATA.txt` las imágenes/IDs exactos, tamaño de BD y conteo de claves BullMQ en Redis **sin guardar secretos**.
- Usa `trap ... EXIT INT TERM` para **garantizar `docker unpause`** de `api` y `worker` incluso si algo falla o se interrumpe con `Ctrl+C`.
- Aplica `umask 077` / `chmod 600` y genera `SHA256SUMS`.
- Comprueba que `postgres.dump` sea legible por `pg_restore -l` y `minio-data.tar.gz` por `tar -tzf`.

> **Configuración de Dokploy:** copia manualmente (en tu gestor de contraseñas, nunca en Git) la lista de variables de entorno de la pestaña *Environment* y el commit exacto previo (`7e9338a9`).

## 2. Recuperación completa (rollback real)

`git revert` **no** revierte tablas, columnas ni restricciones ya creadas por migraciones `024`–`044`, y `pg_restore --clean` sobre una BD ya migrada puede dejar tablas nuevas huérfanas. Para un rollback limpio:

1. **Verificar integridad del respaldo:**
   ```bash
   cd /root/gafer-backups/pre-deploy-gafer-ypvocu-<TS>
   sha256sum -c SHA256SUMS
   ```
2. **Detener escrituras (`api` y `worker`):**
   ```bash
   docker stop gafer-ypvocu-api-1 gafer-ypvocu-worker-1
   ```
3. **Recrear la base limpia y restaurar el dump exacto:**
   ```bash
   docker exec gafer-ypvocu-postgres-1 sh -c '
     psql -U "$POSTGRES_USER" -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '\''$POSTGRES_DB'\'' AND pid <> pg_backend_pid();"
     dropdb -U "$POSTGRES_USER" --if-exists "$POSTGRES_DB"
     createdb -U "$POSTGRES_USER" "$POSTGRES_DB"
   '
   docker exec -i gafer-ypvocu-postgres-1 sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' < postgres.dump
   ```
4. **Restaurar MinIO (solo si el despliegue escribió o alteró objetos):**
   ```bash
   docker stop gafer-ypvocu-minio-1
   docker run --rm -v gafer-ypvocu_minio_data:/data -v "$PWD":/backup alpine \
     sh -c 'rm -rf /data/* && tar -xzf /backup/minio-data.tar.gz -C /data'
   docker start gafer-ypvocu-minio-1
   ```
5. **Volver al commit anterior (`7e9338a9`) en Dokploy** y pulsar **Deploy** (o reiniciar con las imágenes previas registradas en `METADATA.txt`).
6. Confirmar `healthy` en los 6 contenedores, login web y descarga de un documento previo.
