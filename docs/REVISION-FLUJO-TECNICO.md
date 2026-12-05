# Revisión del flujo del técnico (Fase 1)

Revisión de `main` en 508e6ec (después del PR #101). Se leyó el código de la app móvil, la API, la web y el worker. Cada hallazgo indica su nivel y la fase en la que se corrige.

**Niveles**
- **Bloqueante:** rompe el flujo o pierde datos.
- **Alto:** el cliente lo va a notar.
- **Menor.**

## Lo que funciona
- El borrador se guarda en SQLite y la cola de envío es durable y no admite duplicados. Al finalizar, el envío se encola y el borrador se quita en una sola transacción.
- La sincronización es idempotente gracias a `operationId` y a un índice único.
- Cada monitoreo DRT queda como una visita aparte, con sus resultados por estación, y no pisa la anterior. Una visita pasada no se reescribe si ya existe una posterior.
- El mapa de calor y el historial se identifican por `estacion.id`. El PDF de roedores agrupa por plano y por estación.
- Un plano creado sin conexión se sube en orden: crear, subida prefirmada y confirmación.

## Hallazgos

| # | Nivel | Hallazgo | Fase |
|---|---|---|---|
| 1 | Bloqueante | Si una foto no sube, no se envían los datos ni las firmas del servicio. | 3 |
| 2 | Bloqueante | Un rechazo 400/404/422 aparta todo el lote del servicio y nada lo vuelve a intentar. El cierre queda bloqueado para siempre. | 3 |
| 3 | Bloqueante | Las fotos se suben mientras se trabaja. Si se borran o se descarta el borrador, quedan huérfanas en el servidor y en el teléfono. | 3 |
| 4 | Bloqueante | En la app, `restaurarCamposMapa` busca estaciones solo por número: mezcla estaciones con el mismo número en planos distintos. | 2 |
| 5 | Bloqueante | Si el servidor rechaza un plano (nombre repetido), la inspección se envía igual, la API la rechaza y el mapa de esa visita queda bloqueado. | 2 |
| 6 | Bloqueante | Sincronización con 403 "servicios de otros técnicos": la app consulta antes de unirse a la inspección y la consulta la bloquea. | 3 |
| 7 | Alto | Un técnico podía unirse a cualquier borrador abierto y leer los DNI del personal. | 3 |
| 8 | Alto | Un lote con varias firmas puede pasar de 5 MB. El 413 se trata como error permanente. | 3 |
| 9 | Alto | La fecha de las estadísticas DRT es la del día en que se sincroniza, no la del trabajo en campo. | 2 |
| 10 | Alto | Si la web mueve una estación, la siguiente visita la registra como reubicada sin serlo. Un toque tembloroso también cuenta como reubicación. | 2 |
| 11 | Alto | La foto local del plano tapa la imagen nueva que sube la web. | 2 |
| 12 | Alto | En los planos sin foto, la web guarda píxeles y la app espera una escala de 0 a 1000. | 2 |
| 13 | Alto | Se pierden hasta 1,5 s de lo último escrito si el sistema cierra la app. | 3 |
| 14 | Alto | Una foto de una inspección que cerró otro técnico se reintenta sin fin. | 3 |
| 15 | Alto | No se pueden elegir varias fotos de la galería ni tomar varias seguidas con la cámara. Falta el tope de 20 fotos. | 3 |
| 16 | Alto | Despliegue: las migraciones no corren solas y el compose choca con Traefik. Las URL prefirmadas dependen de Caddy. | 4 |
| 17 | Alto | APK: la URL de la API es una IP de la LAN. Faltan `eas.json`, el ícono y los permisos de Android 13+. | 5 |
| 18 | Menor | La lista de planos y sus imágenes no se refrescan después de sincronizar. Sin conexión, el plano no está disponible si no se abrió antes. | 2 |
| 19 | Menor | Si falla guardar las ubicaciones sobre la imagen, el estado del mapa sale ACTUALIZADO igual. | 2 |
| 20 | Menor | `situacionActual` toma una sola inspección por sede. | 2 |
| 21 | Menor | La recuperación de la captura pendiente se ejecuta en cada render y puede duplicar fotos. | 3 |
| 22 | Menor | El último paso se guarda por número y no por clave. | 3 |
| 23 | Menor | La cabecera de la galería queda apretada a 360 dp. En tableta, las fotos se ven como miniaturas de 60 px. | 3 |
| 24 | Menor | El endpoint provisional `POST /mapa-murino/estaciones/:id/inspeccion` no valida el cuerpo ni la participación del técnico. | 3 |

## Contraste con la sección 8 ("DEBE permitir")
De los 22 puntos, 11 se cumplen, 10 en parte y 1 falta. Se corrigen en la rama `requisitos-seccion-8`:

| # | Nivel | Hallazgo |
|---|---|---|
| 19 | Alto | La app obliga a escribir el número, la emisión y el vencimiento del certificado, cuando el número lo asigna el servidor. |
| 15 | Alto | Ningún paso permite cargar las observaciones del cliente, y el PDF del DRT las espera. |
| 18 | Alto | Las firmas del técnico y del supervisor de campo se capturan, pero la API y el PDF las ignoran. Falta la hora de la firma del cliente. |
| 17 | Alto | El personal con DNI y cargo no llega al PDF: el snapshot queda vacío. |
| 10 | Alto | El segundo lote de cebo se queda en el teléfono. Faltan el componente activo, el tipo de cebo "Otro" y las capturas por especie con cantidad. |
| 11 | Menor | No se muestra la fecha de la última reposición. |
| 9 | Menor | La app no muestra el N° DIGESA ni la concentración del insumo. |
| 5–7 | Menor | No hay campo de áreas, y la dirección de la cabecera muestra el nombre de la sede. |

## Por confirmar con GAFER
- Los estados DAÑADA, CAMBIO DE CEBO y CAMBIO DE TRAMPA: cómo se definen y qué color tienen.
- Si una estación puede tener varios dispositivos.
- Los campos del servicio LTS y el "físico activo" de DSS.
- Si el acta multiservicio es una por visita o una por servicio.
- **Regla de reubicación.** Hoy decide el servidor: guarda de dónde venía la estación y conserva el aura.
- **Tope de fotos por servicio.** Se aplica 20, según §6.1.
- **Escala de consumo.** Puede ser 10 % o 25 %.
- **Catálogos del formulario:** los 6 servicios definitivos, los campos obligatorios por servicio y los códigos de cebo.
- **Planos con nombre repetido.** Hay que decidir si se renombran automáticamente o si el técnico elige.
