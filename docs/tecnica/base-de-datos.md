# Base de datos

PostgreSQL 16. El esquema se define con SQL plano en `infra/migrations/` y la API lo consulta con Kysely; los tipos TypeScript del esquema están en `apps/api/src/database/types.ts`.

## Cómo funciona el migrador

`apps/api/src/database/migrator.ts`:

- Lee los archivos `NNN_nombre.up.sql` (o `.down.sql`) de `infra/migrations/`, ordenados por nombre.
- **No guarda historial**: no hay tabla de migraciones aplicadas. Cada `up` ejecuta **todas** las migraciones otra vez, en orden. Por eso todas deben ser idempotentes.
- `down` ejecuta **todas** las `.down.sql` en orden inverso: deja la base vacía. No sirve para deshacer solo la última.

| Comando | Entorno |
|---|---|
| `pnpm db:migrate` | Desarrollo (ts-node, lee `apps/api/.env`) |
| `pnpm db:rollback` | Solo desarrollo, base descartable |
| `docker compose run --rm api node dist/database/migrator.js up` | Producción (`infra/prod`) |

## Migraciones

| N.º | Archivo | Qué hace |
|---|---|---|
| 001 | `001_initial_schema` | Esquema base: clientes, proyectos (sedes), servicios contratados, insumos, equipos, personal, visitas, inspecciones, auditoría de inspecciones, correlativos, documentos, catálogos de texto, configuración y `auditoria_eventos`. Trigger de inmutabilidad del snapshot de inspección cerrada |
| 002 | `002_personal_clave_hash` | Columna `personal.clave_hash` (hash scrypt); sin clave no se inicia sesión |
| 003 | `003_montos_opcionales` | Monto y moneda opcionales en proyectos y servicios contratados |
| 004 | `004_servicio_estado_trabajo` | Estado de trabajo del servicio: PROGRAMADO, EJECUTADO, CONCLUIDO, CANCELADO |
| 005 | `005_documentos` | Historial de transiciones de documentos y numeración correlativa global atómica |
| 006 | `006_documento_pdf` | Estado de la generación asíncrona del PDF y clave de almacenamiento |
| 007 | `007_documento_pdf_sha256` | Huella SHA-256 del PDF emitido; el PDF generado no se cambia |
| 008 | `008_mapa_murino` | Planos (máx. 20 por proyecto), estaciones y registro por visita del Mapa Murino |
| 009 | `009_mapa_sync_inspecciones` | Estado del puente entre la sincronización de campo y el Mapa Murino, por inspección |
| 010 | `010_insumo_ficha_tecnica` | Datos opcionales de ficha técnica y registro sanitario del insumo |
| 011 | `011_inspeccion_evidencias` | Fotos y firmas sincronizadas como evidencias de la inspección |
| 012 | `012_documento_inspeccion_unico` | Índice único: una inspección tiene a lo sumo un documento |
| 013 | `013_inspeccion_observada_editable` | Inspección OBSERVADA editable: el snapshot se puede reescribir desde OBSERVADO |
| 014 | `014_documento_versiones_pdf` | Versiones anteriores del PDF al reabrir un documento aprobado |
| 015 | `015_plano_imagen` | Imagen de fondo del plano (versionada) y ubicación de estaciones sobre la imagen vigente |
| 016 | `016_evidencia_recibida` | `recibida_en`: marca cuándo el servidor comprobó que la foto o firma llegó al almacenamiento |
| 017 | `017_auditoria_inmutable` | `auditoria_eventos` rechaza todo UPDATE y DELETE |
| 018 | `018_inventario_stock` | Inventario como kardex: movimientos, umbrales y consumos pendientes |
| 019 | `019_reportes_roedores` | Datos congelados del Reporte de Inspección de Roedores |
| 020 | `020_director_por_defecto_neutro` | Nombre neutro para el Director Técnico sembrado por la 001 |
| 021 | `021_visita_atencion_en_sede` | Visitas creadas por una atención en sede sin visita programada |
| 022 | — | **No existe en `main`.** El número está tomado por `022_mapa_tipo_dispositivo` en ramas `gaf-102` aún no integradas. No reutilizarlo |
| 023 | `023_certificados_saneamiento` | Certificados de Saneamiento Ambiental: datos congelados, uno por informe |
| 026 | `026_numeracion_al_aprobar` | `documentos.codigo` y `numero_correlativo` admiten NULL: informes y reportes se numeran al aprobarse (spec §2). Número y código van juntos y todo documento APROBADO o ENVIADO tiene número. Los documentos ya numerados conservan su número |
| 029 | `029_seleccion_pdf_informe` | Anexos y fotografías elegidos para el PDF del informe antes de aprobarlo (spec §4, §6.1, §9). Sin fila, el PDF lleva todos los anexos y las primeras 20 fotografías por orden de captura. Cada cambio queda en `auditoria_eventos` (`SELECCIONAR_CONTENIDO_PDF`). Además, `certificados_saneamiento.fecha_emision`: fechas de emisión y vencimiento ingresadas al emitir el certificado (spec §4, §7.3); los anteriores conservan `vigente_hasta = fecha_servicio + vigencia_dias` |
| 044 | `044_sesion_valida_desde` | `personal.sesion_valida_desde`: la API rechaza las sesiones emitidas antes. Se escribe al desactivar o reactivar, cambiar el cargo o la contraseña |
| 045 | `045_fecha_modificacion` | `updated_at` de los registros de Mantenimiento cambia con cada edición |
| 046 | `046_fecha_modificacion_inspecciones` | Lo mismo para `inspecciones`: también cambia al cerrar desde la app. Requiere la 045 |

## Tablas protegidas por triggers

La base, no solo la API, impide modificar estos datos. Un intento lanza una excepción de PostgreSQL.

| Tabla | Trigger (migración) | Regla |
|---|---|---|
| `auditoria_eventos` | `trg_auditoria_eventos_inmutable` (017) | Solo inserción: no se modifica ni se borra un evento |
| `inventario_movimientos` | `trg_inventario_movimientos_inmutable` (018) | Solo inserción: una corrección es otro movimiento |
| `documentos_versiones_pdf` | `trg_documentos_versiones_pdf_inmutable` (014) | Solo inserción |
| `reportes_roedores` | `trg_reportes_roedores_inmutable` (019) | Datos congelados: no UPDATE ni DELETE |
| `certificados_saneamiento` | `trg_certificados_saneamiento_inmutable` (023) | Datos congelados: no UPDATE ni DELETE |
| `documentos_seleccion_pdf` | `trg_documentos_seleccion_pdf_editable` (029) | Solo cambia con el informe CERRADO, ENVIADO_A_REVISION u OBSERVADO; aprobado, se cambia reabriéndolo |
| `planos_imagenes` | `trg_planos_imagenes_inmutable` (015) | Versiones de imagen: no UPDATE ni DELETE |
| `documentos` | `trg_documentos_pdf_inmutable` (007, ajustado en 014) | Con PDF `GENERADO`, no cambian su huella ni su archivo (salvo el paso a versión anterior al reabrir) |
| `inspecciones` | `trg_proteger_snapshot_inspeccion` (001, ajustado en 013) | El snapshot de catálogos de una inspección cerrada no cambia y no vuelve a BORRADOR |
| `mapa_visita_estaciones` | `trg_proteger_mapa_visita` (008) | El mapa de una visita en revisión no se modifica |
| `planos_imagen_ubicaciones` | `trg_ubicacion_sobre_imagen_vigente` (015) | Solo se ubican estaciones sobre la imagen vigente |
| `planos` | `trg_limitar_planos_por_proyecto` (008) | Máximo 20 planos por proyecto |
| `clientes`, `proyectos`, `servicios_contratados`, `insumos`, `equipos`, `personal`, `inspecciones` | `trg_<tabla>_updated_at` (045; `inspecciones`, 046) | `updated_at` toma la fecha actual en cada edición, salvo que el cambio la escriba |

Consecuencia práctica: los datos de estas tablas no se «limpian» con DELETE. Para descartar una base de prueba, recréela.

## Agregar una migración

1. Use el siguiente número libre de tres dígitos (hoy, **024**; el 022 está reservado, ver arriba). Coordine el número con las ramas abiertas para evitar choques.
2. Cree el par de archivos:

   ```text
   infra/migrations/024_<nombre>.up.sql
   infra/migrations/024_<nombre>.down.sql
   ```

3. Encabece el `.up.sql` con un comentario: qué cambia, la tarea (GAF-NNN) y la palabra «Idempotente».
4. **Regla de idempotencia:** el `up` se ejecuta en cada despliegue, sobre una base que ya lo tiene aplicado. Debe poder correr N veces sin error ni efecto adicional:
   - `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`.
   - Funciones con `CREATE OR REPLACE FUNCTION`; triggers con `DROP TRIGGER IF EXISTS` seguido de `CREATE TRIGGER`.
   - Restricciones: comprobar en `pg_constraint` dentro de un bloque `DO $$ … $$` antes de crearlas.
   - `UPDATE` o `INSERT` de datos: con condición que solo afecte filas aún no migradas (`WHERE … IS NULL`, `ON CONFLICT DO NOTHING`).
5. No edite una migración ya integrada en `main`: agregue otra (ver 020 como ejemplo).
6. El `.down.sql` usa `IF EXISTS` y deshace solo lo que agrega su `up`.
7. Actualice los tipos en `apps/api/src/database/types.ts`.
8. Verifique:

   ```bash
   pnpm db:migrate && pnpm db:migrate    # la segunda corrida no debe fallar
   pnpm test:e2e                          # la preparación e2e aplica todas las migraciones
   ```
