# Despliegue de GAFER en Dokploy

> **Estado:** preparado y probado en local (con un Traefik de prueba). **Todavía no se ha desplegado en un servidor
> real con Dokploy.** La sección [Qué no se ha verificado](#qué-no-se-ha-verificado) lista lo que queda pendiente.

> [!IMPORTANT]
> **Antes del próximo despliegue de un servidor que ya existe** (incluido el de demostración actual): defina
> `GAFER_MODO_OPERACION` en la pestaña **Environment** de Dokploy. Ya no tiene valor por defecto: sin ella el despliegue
> se detiene con `defina GAFER_MODO_OPERACION (produccion o demo)` y sigue en marcha la versión anterior.
>
> - Servidor de demostración: `GAFER_MODO_OPERACION=demo`
> - Servidor real: `GAFER_MODO_OPERACION=produccion`, y complete **Mantenimiento → Empresa y firma** antes de la primera
>   aprobación.
>
> Si el despliegue automático está activo, defínala **antes** de fusionar a `main`.

Esta guía despliega GAFER como un servicio **Docker Compose** de Dokploy usando
`infra/prod/docker-compose.dokploy.yml`. Para un VPS sin Dokploy (Caddy como borde con HTTPS propio) siga
`infra/prod/LEEME.md`.

## Cómo queda armado

```
Internet ──► Traefik de Dokploy (TLS, Let's Encrypt)
              ├─ https://DOMAIN/api/*      ──► api:3000    (NestJS)
              ├─ https://DOMAIN/*          ──► web:80      (Caddy sirve la SPA, sin TLS)
              └─ https://STORAGE_DOMAIN/*  ──► minio:9000  (API S3; la consola 9001 no se publica)

Red interna "backend" (sin salida a Internet):
  migrate (un solo uso) ─► postgres
  minio-init (un solo uso) ─► minio
  api, worker ─► postgres, redis, minio (http://minio:9000)
```

| Servicio | Función | Expuesto |
|---|---|---|
| `web` | SPA de React servida por Caddy en `:80` (`infra/prod/caddy/Caddyfile.dokploy`) | Sí, vía Traefik |
| `api` | API NestJS (`/api`) | Sí, vía Traefik (solo `/api`) |
| `migrate` | Aplica las migraciones y termina. `api` y `worker` esperan a que termine bien | No |
| `worker` | Cola BullMQ de generación de PDF | No |
| `postgres` | PostgreSQL 16 | No |
| `redis` | Redis 7 con AOF | No |
| `minio` | Almacenamiento de documentos (S3) | Sí, vía Traefik (solo API S3) |
| `minio-init` | Crea el bucket si falta y lo deja privado; termina | No |

Decisiones principales:

- **Web y API en el mismo dominio.** La web llama a `/api` en su propio origen: no hace falta un dominio para la API
  ni CORS para la web.
- **Caddy ya no es el borde.** En Dokploy, Traefik termina TLS y enruta; Caddy queda solo como servidor de archivos
  estáticos de la web. El `docker-compose.yml` original (con Caddy y HTTPS propio) sigue funcionando para un VPS sin
  Dokploy.
- **MinIO interno y público a la vez.** La API y el worker hablan con MinIO por la red interna
  (`MINIO_ENDPOINT=http://minio:9000`) y firman las URLs prefirmadas con el dominio público
  (`MINIO_PUBLIC_ENDPOINT=https://STORAGE_DOMAIN`). Así los contenedores no necesitan alcanzar su propio dominio
  público (algo que en muchos servidores no funciona).
- **Migraciones automáticas en un servicio aparte** (`migrate`, `depends_on: service_completed_successfully`). Corre
  una sola vez por despliegue, antes que `api` y `worker`, sin carreras entre réplicas. Si falla, `api` y `worker` no
  arrancan y el error queda en el registro de `migrate`. Las migraciones son idempotentes (`IF NOT EXISTS`).
- **Healthchecks en todos los servicios de larga vida**, incluido el worker (archivo de latido, ver
  `apps/worker/src/salud/latido.ts`).

## Requisitos

- Un servidor con Dokploy instalado (Linux x86_64; mínimo recomendado 2 vCPU, 4 GB de RAM y 40 GB de disco: la
  construcción de imágenes consume memoria y espacio).
- En un VPS de **8 GB de RAM**, se recomiendan **4 GB de swap** para los picos durante la construcción de imágenes.
- Puertos 80 y 443 abiertos hacia Internet (los gestiona Traefik de Dokploy).
- Dos registros DNS A/AAAA apuntando a la IP del servidor: `DOMAIN` (p. ej. `gafer.example.com`) y
  `STORAGE_DOMAIN` (p. ej. `archivos.gafer.example.com`).
- Acceso de Dokploy al repositorio Git (GitHub App, token o clave de despliegue).

## Paso a paso

### 1. Crear el servicio

1. En Dokploy: **Projects → Create Project** (p. ej. `gafer`).
2. Dentro del proyecto: **Create Service → Compose**. Tipo: **Docker Compose** (no *Stack*).
3. En **General → Provider**, elija el repositorio y la rama (p. ej. `main`).
4. **Compose Path:** `./infra/prod/docker-compose.dokploy.yml`.

### 2. Variables de entorno

En la pestaña **Environment**, pegue el contenido de `infra/prod/env.example` y complete los valores. Dokploy las
guarda en un `.env` junto al archivo de compose y el compose las toma con `${VAR}`.

| Variable | Obligatoria | Valor |
|---|---|---|
| `DOMAIN` | Sí | Dominio de la web y la API, sin `https://` |
| `STORAGE_DOMAIN` | Sí | Dominio del almacenamiento, sin `https://` |
| `JWT_SECRET` | Sí | `openssl rand -hex 32` (mínimo 32 caracteres) |
| `POSTGRES_PASSWORD` | Sí | `openssl rand -hex 24` |
| `MINIO_ROOT_USER` | Sí | Usuario de MinIO (p. ej. `gafer-admin`) |
| `MINIO_ROOT_PASSWORD` | Sí | `openssl rand -hex 24` (mínimo 8 caracteres) |
| `GAFER_MODO_OPERACION` | Sí | `produccion` en el servidor real, `demo` en uno de demostración. Sin valor por defecto; la API tampoco arranca con otro valor |
| `POSTGRES_USER`, `POSTGRES_DB` | No | Por defecto `gafer` |
| `MINIO_BUCKET` | No | Por defecto `gafer-docs` |
| `CORS_ORIGINS` | No | Orígenes permitidos por la API; vacío = `https://DOMAIN` |
| `STORAGE_CORS_ORIGINS` | No | Orígenes permitidos por MinIO; vacío = `https://DOMAIN` |
| `TRAEFIK_PREFIX` | No | Prefijo de routers de Traefik; por defecto `gafer`. Único por instancia en el servidor |
| `WORKER_PDF_CONCURRENCY`, `WORKER_VISTA_PREVIA_CONCURRENCY` | No | Por defecto `1` por cola. Cada worker puede procesar hasta **2 trabajos simultáneos**, uno por cola |
| `PDF_ANEXOS_MAX_MB` | No | Por defecto `40` MB de anexos por PDF |
| `MEM_LIMIT_WEB`, `MEM_LIMIT_API`, `MEM_LIMIT_WORKER` | No | Por defecto `128m`, `1g`, `1536m` |
| `MEM_LIMIT_POSTGRES`, `MEM_LIMIT_REDIS`, `MEM_LIMIT_MINIO` | No | Por defecto `2g`, `512m`, `768m` |
| `REDIS_PASSWORD`, `REDIS_URL` | No | Véase la configuración de Redis debajo |
| `ENABLE_API_DOCS` | No | Por defecto `false` |
| `AUTH_LOGIN_IP_MAX_INTENTOS` | No | Por defecto `20` por IP cada 15 minutos. `0` desactiva el límite |
| `AUDITORIA_MEMORIA_MAX` | No | Por defecto `0`, que desactiva la retención de eventos de auditoría en memoria |

Si falta una variable obligatoria, el despliegue se detiene con un mensaje `defina ...`.

Con `GAFER_MODO_OPERACION=produccion`, el sistema no permite aprobar informes ni emitir certificados mientras en
**Mantenimiento → Empresa y firma** falte la razón social, un RUC válido, el Director Técnico (nombre y CIP) o la
resolución sanitaria, o alguno conserve un valor de demostración (los que dejan las migraciones o `db:seed:demo`). El
mensaje dice qué completar. Con `demo` no se comprueba nada: **no la use con clientes reales**.

Para una demo con Redis sin autenticación, deje `REDIS_PASSWORD` y `REDIS_URL` vacíos. Se usa `redis://redis:6379`.
Para activar la autenticación, configure ambos valores en el mismo despliegue. Use `redis://:CLAVE@redis:6379` como
`REDIS_URL` con la misma clave de `REDIS_PASSWORD`, codificada para URL si contiene caracteres especiales.
Los ocho contenedores rotan sus logs JSON (hasta tres archivos de 10 MB por contenedor).

### 3. Dominios

Las rutas de Traefik ya vienen como **etiquetas en el compose** (es la forma que documenta Dokploy para Compose).
**No agregue dominios en la pestaña "Domains"** del servicio: duplicaría los routers. Si prefiere gestionarlos desde
el panel, quite las etiquetas `traefik.*` del compose y configure allí los tres dominios equivalentes (incluida la
ruta `/api` con prioridad mayor que la web).

Los certificados los emite Traefik con el resolvedor `letsencrypt` de Dokploy (puede tardar unos segundos tras el
primer despliegue).
El router HTTPS de la API aplica HSTS, `X-Content-Type-Options`, `X-Frame-Options` y `Referrer-Policy`.

### 4. Desplegar

La imagen de la API debe incluir `GET /api/health` y responder HTTP `200` sin credenciales. Dokploy marcará `api`
como `unhealthy` si se despliega una revisión anterior a la que incorpora esa ruta.

Pulse **Deploy**. Orden esperado en el registro:

1. Construcción de las imágenes `web`, `api`/`migrate` y `worker` (la primera vez tarda varios minutos).
2. `postgres`, `redis` y `minio` pasan a *healthy*.
3. `migrate` imprime `[GAFER-MIGRATOR] Migración UP completada exitosamente.` y termina con código 0.
4. `minio-init` imprime `bucket gafer-docs listo (privado)` y termina con código 0.
5. `api`, `worker` y `web` pasan a *healthy*.

`migrate` y `minio-init` aparecen como *exited (0)*: es lo esperado.

### 5. Crear el primer administrador

Desde la terminal del servidor (o **Docker → Terminal** del contenedor `api` en Dokploy). El nombre del contenedor
lo genera Dokploy; búsquelo con:

```bash
docker ps --filter label=com.docker.compose.service=api --format '{{.Names}}'
```

Luego (la clave se pide por consola sin mostrarla, o se pasa en `GAFER_CLAVE`):

```bash
docker exec -it <contenedor-api> node dist/database/crear-usuario.js \
  --usuario m.quispe --cargo ADMINISTRADOR --dni 45892312 \
  --nombres Maria --apellidos "Quispe Rojas" --telefono 958123456
```

## La web en Vercel

`vercel.json` compila solo `apps/web` y publica las cabeceras de seguridad (las mismas que envía Caddy). En **Settings →
Environment Variables** defina `VITE_API_URL` con el origen de la API, con `https://` y sin `/api`
(p. ej. `https://gafer.example.com`), en **Production** y también en **Preview** si usa esas publicaciones.

Si falta, está vacía o no es una dirección pública `https://`, **la compilación falla** con un mensaje que lo explica y
Vercel mantiene la versión anterior. Recuerde agregar el dominio de Vercel a `CORS_ORIGINS` y `STORAGE_CORS_ORIGINS`.

## Verificación después del despliegue

Reemplace `gafer.example.com` y `archivos.gafer.example.com` por sus dominios.

```bash
# 1. La API responde HTTP 200 y Traefik añade las cabeceras de seguridad.
curl -sS -D - -o /dev/null https://gafer.example.com/api/health

# 2. La web responde y sirve la SPA (200) y HTTP redirige a HTTPS (301/308).
curl -s -o /dev/null -w '%{http_code}\n' https://gafer.example.com/
curl -s -o /dev/null -w '%{http_code}\n' http://gafer.example.com/

# 3. Login (devuelve token y perfil). Use el administrador creado en el paso 5.
curl -s https://gafer.example.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"usuario":"m.quispe","clave":"<clave>","cliente":"web"}'

# 4. El almacenamiento responde por su dominio (403 sin firma = MinIO vivo y bucket privado).
curl -s -o /dev/null -w '%{http_code}\n' https://archivos.gafer.example.com/gafer-docs/

# 5. CORS del almacenamiento para la web (debe devolver Access-Control-Allow-Origin con el dominio de la web).
curl -s -i -X OPTIONS https://archivos.gafer.example.com/gafer-docs/prueba.pdf \
  -H 'Origin: https://gafer.example.com' -H 'Access-Control-Request-Method: PUT' | rg -i 'access-control'

# 6. Estado de los contenedores (todos healthy; migrate y minio-init exited 0).
docker ps -a --filter label=com.docker.compose.project=<appName-del-servicio> --format 'table {{.Names}}\t{{.Status}}'
```

Prueba funcional mínima:

1. Iniciar sesión en `https://DOMAIN` con el administrador.
2. Subir una ficha técnica de un insumo (prueba la URL prefirmada de subida a `STORAGE_DOMAIN`) y abrirla
   (descarga prefirmada).
3. Desde la app móvil apuntando a `https://DOMAIN`, iniciar sesión con un técnico y **sincronizar** una
   inspección de prueba con foto y firma. Comprobar en la web que llegó y que el PDF se generó (lo genera el worker;
   si queda en cola, revisar el registro de `worker`).

## Builds Android con EAS

Desde `apps/mobile` use el perfil correspondiente en `eas.json`.

| Perfil y entorno EAS | Android | `EXPO_PUBLIC_APP_ENV` |
|---|---|---|
| `development` | APK interno con cliente de desarrollo | `development` |
| `preview` | APK interno para demo y pruebas | `demo` |
| `production` | AAB para la tienda | `production` |
| `entrega` (entorno EAS `production`) | APK con los valores de producción, para instalar en los teléfonos | `production` |

En el proyecto Expo, abra **Environment variables** y cree `EXPO_PUBLIC_API_URL` con visibilidad **Plain text**
en el entorno del build. Use el origen HTTPS real, sin `/api`, porque el cliente agrega esa ruta. Para sustituir la
URL de un build, edite la variable de ese entorno y ejecute, por ejemplo, `eas build --platform android --profile preview`.
El nuevo valor se incorpora al empaquetar. `https://reemplazar-dominio-api.invalid` es un valor de ejemplo que los
builds release rechazan. Configure la URL solo en EAS, porque el `env` de `eas.json` tiene prioridad para nombres
duplicados. Véase [Variables de entorno en Expo Build](https://docs.expo.dev/eas/environment-variables/usage/#using-environment-variables-with-expo-build).

Los cuatro perfiles entregan `EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS="0"` como valor predeterminado para desactivar la limpieza
local. Para actualizar instalaciones existentes de `pe.gafer.campo`, conserve la firma de la instalación y use un
`versionCode` superior. Una firma distinta impide la actualización directa. Si la distribución usa Google Play App
Signing, mantenga la clave de carga registrada. Véase [Firma de apps Android](https://developer.android.com/studio/publish/app-signing).

## Actualizar

Haga push a la rama configurada y pulse **Deploy** (o active el despliegue automático por webhook). Cada despliegue
reconstruye las imágenes, vuelve a ejecutar `migrate` y recrea `api`, `worker` y `web`. Los datos viven en volúmenes
con nombre (`postgres_data`, `redis_data`, `minio_data`) y no se pierden entre despliegues.

Antes de una actualización importante, haga una copia manual (ver abajo). Para volver atrás, despliegue el commit
anterior; las migraciones solo agregan (no hay `down` automático). Si además necesita los datos de antes, despliegue
primero el commit anterior y luego restaure la copia (ver abajo).

## Copias de seguridad

Hay dos opciones; se recomienda la **A** para la base de datos y cualquiera de las dos para los archivos.

### A. Scripts de GAFER (`infra/prod/backup/`)

`backup.sh` hace un `pg_dump` consistente, un espejo del bucket, un manifiesto con conteos y sumas SHA-256;
`restore.sh` restaura y verifica contra el manifiesto. En Dokploy los nombres de contenedor los genera la plataforma,
así que los scripts buscan el **proyecto de Compose** de GAFER:

```bash
# En el servidor, con una copia del repositorio (p. ej. /opt/gafer):
/opt/gafer/infra/prod/backup/backup.sh
```

Si en el servidor hay una sola instancia de GAFER, no hay que indicar nada. Si hay varias (o ninguna reconocible), el
script **falla y las lista**: indique cuál con `COMPOSE_PROJECT=<App Name del servicio en Dokploy>`. También se pueden
fijar `PG_CONTAINER` y `MINIO_CONTAINER` a mano.

Para programarla, use el timer de systemd de `infra/prod/LEEME.md`, sin modificar el `.service`. Si hay varias
instancias, escriba la elegida en `/etc/default/gafer-backup`:

```bash
echo 'COMPOSE_PROJECT=<App Name>' | sudo tee /etc/default/gafer-backup
sudo systemctl start gafer-backup.service && journalctl -u gafer-backup.service -n 20   # pruebe una vez
```

Restaurar (el script detiene `api` y `worker` y los vuelve a iniciar):

```bash
/opt/gafer/infra/prod/backup/restore.sh /var/backups/gafer/<fecha>     # pide escribir "restaurar"
```

Antes de reemplazar nada guarda una copia de los datos actuales y restaura en una base nueva, que se verifica contra el
manifiesto; por eso también sirve para volver atrás después de una actualización con tablas nuevas. Si falla antes del
reemplazo, los datos no cambian. Detalle en [`docs/tecnica/operacion.md`](./tecnica/operacion.md#restaurar). Si avisa
que la copia puede ser de otra versión, vuelva a pulsar **Deploy** para que `migrate` ajuste la base.

### B. Funciones de Dokploy

- **Volume Backups** (pestaña *Volume Backups* del servicio Compose): copia volúmenes con nombre a un destino S3
  configurado en Dokploy. Sirve bien para `minio_data`. Para `postgres_data` **no es una copia consistente** si la
  base está escribiendo; úsela solo con el servicio detenido o prefiera la opción A.
- **Backups de base de datos de Dokploy** solo aplican a bases creadas como servicio *Database* de Dokploy, no a la
  `postgres` de este compose.

En ambos casos, las copias deben salir del servidor (destino S3 externo u otro servidor).

## Solución de problemas

| Síntoma | Causa probable |
|---|---|
| `api` y `worker` no arrancan; `migrate` *exited (1)* | Migración fallida o PostgreSQL inaccesible: revisar el registro de `migrate` |
| El despliegue se detiene con `defina GAFER_MODO_OPERACION` | Falta la variable en **Environment** (véase el aviso del inicio) |
| `api` se reinicia y su registro dice `GAFER_MODO_OPERACION tiene un valor no válido` | Use exactamente `produccion` (sin tilde) o `demo` |
| 404 de Traefik en `https://DOMAIN` | Etiquetas no aplicadas, dominios duplicados en la pestaña *Domains* o `TRAEFIK_PREFIX` repetido con otra app |
| Certificado no válido | DNS aún no apunta al servidor o el puerto 80 está cerrado (desafío ACME) |
| La web carga pero subir/descargar archivos falla | `STORAGE_DOMAIN` sin DNS, CORS de MinIO (`STORAGE_CORS_ORIGINS`) o reloj desfasado (las firmas caducan) |
| `worker` *unhealthy* | Redis inaccesible o el proceso dejó de escuchar la cola: revisar su registro |
| `https://DOMAIN/docs` muestra la web | Intencional: la documentación OpenAPI (`/docs` de la API) no se publica en Dokploy; solo se enruta `/api` |

Nota: `docker compose up --wait` (fuera de Dokploy) termina con código 1 porque `migrate` y `minio-init` salen al
acabar; es el comportamiento normal de Compose con servicios de un solo uso. Dokploy usa `up -d` y no se ve afectado.

## Qué no se ha verificado

Verificado en local, con la pila completa y un Traefik v3.6 de prueba (sin Let's Encrypt, certificado por defecto):
`docker compose config`, construcción de las imágenes, `migrate` y `minio-init` con código 0, los ocho servicios
*healthy* (incluido el worker), enrutado `/api` → API, resto → SPA (incluidas rutas profundas), redirección HTTP →
HTTPS, CORS de la API y de MinIO (permite el origen de la web y no un origen ajeno), creación de usuario, login a
través de Traefik, URL prefirmada firmada con `STORAGE_DOMAIN` y subida `PUT` por ese dominio hasta MinIO. También el
simulacro `backup/drill.sh`.

**No verificado** (requiere un servidor con Dokploy, DNS y certificados reales): emisión de certificados con el
resolvedor `letsencrypt` de Dokploy, la sincronización desde la app móvil contra el dominio público, la generación de
un PDF de punta a punta en esta pila y *Volume Backups* de Dokploy. `backup.sh` y `restore.sh` se probaron en local con
los contenedores de este compose, no en un servidor con Dokploy.
