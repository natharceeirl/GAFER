# Accesos y credenciales a entregar

**Plantilla.** Este archivo no contiene ni debe contener valores reales. Las credenciales se entregan por un canal seguro (gestor de contraseñas compartido o sobre cerrado), nunca por correo en texto plano ni dentro del repositorio.

Columnas:

- **Responsable:** persona de GAFER que recibe y custodia el acceso.
- **Estado:** `Pendiente` · `Entregado` · `Verificado` (GAFER inició sesión con éxito) · `No aplica`.
- **Dónde se guarda:** referencia a la entrada del gestor de contraseñas, nunca el valor.

## Código fuente

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| Repositorio GitHub | Propiedad o rol Admin sobre el repositorio | | Pendiente | |
| GitHub Actions | Acceso a ejecuciones y artefactos de CI (`qa.yml`) | | Pendiente | |
| Protección de rama `main` | Revisar reglas tras transferir la propiedad | | Pendiente | |

## Servidor y hosting

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| Cuenta del proveedor de hosting/cloud | Proveedor a definir con GAFER | | Pendiente | |
| Acceso SSH al servidor | Usuario con `sudo`; llave pública de cada responsable | | Pendiente | |
| Archivo `infra/prod/.env` | Contiene todos los secretos de producción | | Pendiente | |

## Dominio y DNS

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| Registrador del dominio | Cuenta propietaria del dominio | | Pendiente | |
| Proveedor DNS | Registros A/AAAA de `DOMAIN` y `STORAGE_DOMAIN` | | Pendiente | |
| Correo ACME (`ACME_EMAIL`) | Recibe avisos de Let's Encrypt | | Pendiente | |

## Almacenamiento de archivos

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| MinIO: `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | Usuario raíz; la API lo usa como credencial S3 | | Pendiente | |
| Cloudflare R2 u otro S3 (si se adopta) | Cuenta, bucket y token de API | | No aplica | |
| Destino de copias fuera del servidor | A definir con GAFER | | Pendiente | |

## Base de datos y cola

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| PostgreSQL: `POSTGRES_USER` / `POSTGRES_PASSWORD` | Solo accesible desde la red interna del servidor | | Pendiente | |
| Redis | Sin contraseña; solo red interna | | No aplica | |
| Copias de seguridad | Ruta `BACKUP_DIR` y quién puede leerla | | Pendiente | |

## Aplicación

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| `JWT_SECRET` | Rotarlo al recibir el sistema (ver [Operación](./operacion.md#rotar-el-secreto-jwt)) | | Pendiente | |
| Usuarios Administrador | Uno por persona; creados con `crear-usuario`. Cada uno cambia su clave al recibirla | | Pendiente | |
| Usuarios Supervisor | Creados desde la web por un Administrador | | Pendiente | |

## Correo

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| Servidor o servicio de correo (SMTP) | El sistema no envía correo hoy; completar solo si se agrega | | No aplica | |

## App móvil

| Acceso | Detalle | Responsable | Estado | Dónde se guarda |
|---|---|---|---|---|
| Cuenta de Expo / EAS | Si se adopta EAS Build (a definir con GAFER) | | Pendiente | |
| Keystore de firma Android | Archivo, alias y claves; sin él no se pueden publicar actualizaciones con el mismo paquete (`pe.gafer.campo`) | | Pendiente | |
| Google Play Console | Si se distribuye por Play Store (a definir con GAFER) | | Pendiente | |

## Cierre de la entrega

| Paso | Responsable | Estado |
|---|---|---|
| Rotar todos los secretos usados durante el desarrollo | | Pendiente |
| Revocar accesos del equipo de desarrollo que no deban continuar | | Pendiente |
| Confirmar que GAFER inició sesión en cada servicio | | Pendiente |
| Acta de entrega firmada | | Pendiente |
