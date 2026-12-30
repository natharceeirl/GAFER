# Operación

Procedimientos para el servidor de producción desplegado con `infra/prod` (ver [Despliegue](./despliegue.md)). Los comandos `docker compose` se ejecutan desde `/opt/gafer/infra/prod`; ajuste la ruta si el repositorio está en otro lugar.

## Copias de seguridad

`infra/prod/backup/backup.sh` respalda la base y el bucket:

1. `pg_dump` en formato custom (comprimido) desde `gafer-postgres`, y verifica que sea legible.
2. Espejo del bucket (`MINIO_BUCKET`, por defecto `gafer-docs`) desde `gafer-minio`, empaquetado en `tar.gz`; compara el número de objetos con el número de archivos del tar.
3. `manifest.txt` (conteo de filas por tabla y de objetos) y `SHA256SUMS`.

Resultado: `BACKUP_DIR/<AAAAMMDDTHHMMSSZ>/` con `gafer.dump`, `minio-gafer-docs.tar.gz`, `manifest.txt` y `SHA256SUMS`. Si algo falla, descarta la copia parcial y termina con código distinto de 0.

| Variable | Por defecto | Uso |
|---|---|---|
| `BACKUP_DIR` | `/var/backups/gafer` | Carpeta de destino en el host |
| `RETENTION_DAYS` | `35` (mínimo 30; con menos, el script se niega) | Días de retención |
| `COMPOSE_PROJECT` | El único proyecto de GAFER del servidor | Proyecto de Compose (en Dokploy, el *App Name*). Si hay varios y no se define, el script falla y los lista |
| `PG_CONTAINER`, `MINIO_CONTAINER` | Los del proyecto | Contenedores de PostgreSQL y MinIO, si se quieren fijar a mano |
| `MINIO_BUCKET` | `gafer-docs` | Bucket a respaldar |

**Retención:** tras una copia exitosa, borra las copias con más de `RETENTION_DAYS` días. Una racha de fallos no vacía el histórico.

### Programar la copia diaria (03:15, hora del servidor)

```bash
cd /opt/gafer/infra/prod
sudo cp backup/gafer-backup.service backup/gafer-backup.timer /etc/systemd/system/
# Si el repositorio no está en /opt/gafer, editar ExecStart en /etc/systemd/system/gafer-backup.service
# Solo si hay varias instancias de GAFER en el servidor (vale también para Dokploy):
#   echo 'COMPOSE_PROJECT=<proyecto>' | sudo tee /etc/default/gafer-backup
sudo systemctl daemon-reload
sudo systemctl enable --now gafer-backup.timer
sudo systemctl start gafer-backup.service        # pruebe una copia ahora
journalctl -u gafer-backup.service -n 20         # debe terminar con «OK» y «terminado»
systemctl list-timers gafer-backup.timer
```

Alternativa con cron (root):

```cron
15 3 * * * /opt/gafer/infra/prod/backup/backup.sh >> /var/log/gafer-backup.log 2>&1
```

Copia manual (por ejemplo, antes de actualizar):

```bash
sudo /opt/gafer/infra/prod/backup/backup.sh
```

**Copia fuera del servidor:** las copias quedan en el mismo disco. Para sobrevivir a la pérdida del servidor hay que sincronizar `BACKUP_DIR` a otro lugar. Destino y credenciales: a definir con GAFER.

## Restaurar

Es **destructivo**: reemplaza la base y el bucket actuales.

```bash
cd /opt/gafer/infra/prod
sudo backup/restore.sh /var/backups/gafer/<AAAAMMDDTHHMMSSZ>     # pide escribir "restaurar"; o agregar --yes
```

`restore.sh` hace todo el procedimiento:

1. Verifica las sumas SHA-256 y que el dump sea legible.
2. Detiene `api` y `worker`, y se niega a seguir si alguien más está conectado a la base.
3. Guarda una copia de los datos actuales junto a las demás (sin aplicar la retención).
4. Restaura en una **base nueva** y compara los conteos con el manifiesto. Así no quedan tablas de una versión posterior.
5. Pone la base nueva en lugar de la actual, restaura el bucket y compara el número de objetos.
6. Vuelve a iniciar `api` y `worker`.

Termina con un código distinto de 0 si algo falla. Antes del paso 5 los datos actuales no cambian y los servicios se
reinician; después, `api` y `worker` quedan detenidos y el mensaje indica con qué copia volver atrás. Necesita espacio en
disco para la copia previa y una segunda base. `--sin-copia-previa` omite el paso 3: úselo solo si los datos actuales están
dañados y no se pueden copiar.

Si avisa que la copia puede ser de otra versión, aplique las migraciones de la versión en uso (en Dokploy, **Deploy**).

### Simulacro

Ensaya backup y restore con contenedores desechables (no toca producción ni publica puertos; se limpia solo). Repítalo periódicamente:

```bash
bash /opt/gafer/infra/prod/backup/drill.sh
```

## Logs

| Qué | Dónde |
|---|---|
| API, worker, Caddy, PostgreSQL, Redis, MinIO | `docker compose logs -f --tail=200 api worker caddy` (o el nombre del servicio) |
| Copia diaria con systemd | `journalctl -u gafer-backup.service -n 50` |
| Copia diaria con cron | `/var/log/gafer-backup.log` |
| Peticiones aceptadas | Registro de la API, líneas `[auditoria]`: usuario, acción, método, ruta, identificadores, nombres de los campos enviados y hora; nunca sus valores |
| Auditoría funcional (quién aprobó, editó, descargó) | Tabla `auditoria_eventos`; ver «Exportar la auditoría» |

Los logs de contenedores usan el controlador por defecto de Docker; el compose no configura rotación. Configure `log-opts` (`max-size`, `max-file`) en `/etc/docker/daemon.json` del servidor.

## Salud del sistema

```bash
docker compose ps
```

| Servicio | Healthcheck |
|---|---|
| api | HTTP a `/api/` dentro del contenedor; cualquier respuesta < 500 cuenta como viva (401 es lo normal) |
| postgres | `pg_isready` |
| redis | `redis-cli ping` |
| minio | `mc ready local` |
| worker, caddy | Sin healthcheck: revisar `docker compose logs worker` (al arrancar escribe «Worker listo») y que Caddy responda |

Comprobación externa:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://<DOMAIN>/api/     # código < 500
curl -sS -o /dev/null -w '%{http_code}\n' https://<DOMAIN>/          # 200
```

Monitoreo y alertas externas: a definir con GAFER.

## Rotar el secreto JWT

Cambiar `JWT_SECRET` invalida todas las sesiones abiertas (los tokens duran 8 horas): todos los usuarios, web y móvil, tendrán que volver a iniciar sesión.

```bash
cd /opt/gafer/infra/prod
NUEVO="$(openssl rand -hex 32)"
sed -i "s/^JWT_SECRET=.*/JWT_SECRET=${NUEVO}/" .env && unset NUEVO
docker compose up -d api        # recrea solo la API con el nuevo valor
docker compose ps api
```

Hágalo fuera del horario de trabajo de campo. Los datos pendientes en la app móvil no se pierden: quedan en el teléfono hasta el siguiente inicio de sesión.

## Crear usuarios administradores

El script `crear-usuario` crea un usuario o, si ya existe, actualiza sus datos y su clave (sirve para restablecer una clave). La clave no se acepta como argumento: se pide por consola sin mostrarla, o se lee de `GAFER_CLAVE`. Mínimo 12 caracteres.

En producción:

```bash
cd /opt/gafer/infra/prod
docker compose run --rm -it api node dist/database/crear-usuario.js \
  --usuario <usuario> --cargo ADMINISTRADOR --dni <dni> \
  --nombres <nombres> --apellidos "<apellidos>" --telefono <telefono>
```

En desarrollo (desde la raíz del repositorio):

```bash
pnpm db:crear-usuario --usuario <usuario> --cargo ADMINISTRADOR --dni <dni> \
  --nombres <nombres> --apellidos "<apellidos>" --telefono <telefono>
```

Cargos válidos: los definidos en `@gafer/contracts` (`ADMINISTRADOR`, `SUPERVISOR`, `TECNICO_OPERADOR`). El resto del personal se da de alta desde la web (Mantenimiento) y su clave se asigna con este mismo comando.

## Exportar la auditoría

El registro de auditoría (`auditoria_eventos`) no se puede modificar ni borrar, ni siquiera con SQL (lo impide un trigger). Solo el Administrador lo consulta y exporta.

- **Desde la web:** módulo Auditoría (ver [Manual del Administrador](../manuales/administrador.md)).
- **Por API:** `GET /api/auditoria/exportar` con token de Administrador. Acepta los mismos filtros que `GET /api/auditoria`, sin paginación: `desde` y `hasta` (`AAAA-MM-DD`, días completos en hora de Lima), `modulo`, `accion`, `entidad`, `entidadId`, `actorUsuario`, `actorRol` y `texto`. Devuelve CSV UTF-8 con BOM, separado por `;`. Máximo 50 000 eventos; con más responde 422. Cada exportación queda registrada como `EXPORTAR_AUDITORIA`.

```bash
TOKEN='<token de un Administrador obtenido con POST /api/auth/login>'
curl -fsS -H "Authorization: Bearer $TOKEN" \
  "https://<DOMAIN>/api/auditoria/exportar?desde=2026-01-01&hasta=2026-12-31" \
  -o auditoria.csv
```

La documentación interactiva de la API (`/docs`) está disponible en desarrollo (`http://localhost:3000/docs`). En producción Caddy solo enruta `/api/*` hacia la API, así que `/docs` no se publica.
