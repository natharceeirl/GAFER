# Manual de usuario: Administrador

Sistema GAFER · Backoffice web

---

## 1. Propósito del rol

El Administrador es el rol con acceso completo al backoffice web. Es el único que puede:

- Registrar y editar clientes, sedes y servicios contratados, y cambiar el estado de trabajo de un servicio.
- Mantener los catálogos de insumos, equipos y personal.
- Modificar la configuración del sistema (Director Técnico, firma y resolución sanitaria).
- Registrar entradas de stock y fijar umbrales mínimos en el Inventario.
- Reabrir un documento ya aprobado para modificarlo.
- Consultar y exportar el Registro de auditoría.

Además, comparte con el Supervisor la programación de visitas, la revisión y aprobación de documentos, el Mapa Murino y el Panel de control.

> Los técnicos operadores trabajan solo desde la app Android; no tienen acceso a la web.

---

## 2. Ingreso y sesión

### Ingresar al sistema

1. Abrir la dirección web del sistema en el navegador.
2. Escribir el **Usuario** y la **Contraseña**.
3. Hacer clic en **Ingresar**. El botón se activa solo cuando ambos campos tienen contenido.
4. El sistema abre el **Panel de control**.

### Cerrar sesión

1. En la parte inferior del menú lateral, hacer clic en **Cerrar sesión**.

### Datos importantes sobre la sesión

- La sesión vale solo para la pestaña del navegador en la que se ingresó. Al cerrar la pestaña, se debe ingresar de nuevo.
- La sesión dura 8 horas. Al vencer, el sistema vuelve a la pantalla de ingreso y muestra «Su sesión venció. Ingrese nuevamente.».
- Si a la persona la desactivan, o le cambian el cargo o la contraseña, su sesión termina en la siguiente acción y la pantalla de ingreso muestra el motivo.
- El botón con el ícono de sol o luna (junto a **Cerrar sesión** y en la pantalla de ingreso) cambia entre modo claro y modo oscuro.

---

## 3. Menú lateral

El menú lateral muestra, de arriba hacia abajo:

| Opción | Para qué sirve |
|---|---|
| **Panel de control** | Alertas, servicios del día, documentos pendientes y estadísticas. Es la pantalla inicial. |
| **Programación** | Programar, reprogramar y cancelar visitas. |
| **Clientes** | Cartera de clientes, expediente, sedes y servicios contratados. |
| **Documentos** | Bandeja de aprobación y detalle de cada documento. |
| **Mapa Murino** | Planos de cada sede, estaciones y reporte de roedores. |
| **Mantenimiento** | Insumos, equipos, proveedores, personal, configuración y catálogos de texto. |
| **Inventario** | Stock de insumos, entradas y umbrales. |
| **Auditoría** | Registro de auditoría (solo Administrador). |

Al pie del menú aparecen el nombre de usuario y el rol (**Administrador**).

- Elegir en el menú la sección en la que ya se está vuelve a su lista (por ejemplo, desde un expediente o desde un formulario de Mantenimiento). Si hay datos sin guardar en un formulario, una corrección de informe, una programación o un texto de catálogo, el sistema pregunta antes de salir por el menú, con un botón de volver o con **Cerrar sesión**: **Seguir editando** o **Descartar cambios**. Al cerrar o recargar la pestaña, el aviso es el del navegador.
- Para ganar espacio, hacer clic en **Ocultar menú**. Para volver a verlo, hacer clic en **Mostrar menú**. El sistema recuerda esta preferencia por usuario.
- En pantallas angostas (celular), el menú es una barra con el nombre de la sección. El botón **Abrir menú** muestra las opciones, la cuenta, el tema y **Cerrar sesión**; se cierra al elegir, con Escape o al tocar fuera.

---

## 4. Clientes

La información se organiza en tres niveles: **Cliente → Sede → Servicio contratado**.

### 4.1 Consultar la cartera

1. Abrir **Clientes** en el menú lateral. Se muestra la **Cartera de clientes**.
2. Para filtrar, escribir en el buscador **Buscar por razón social, código o RUC…**.
3. Hacer clic en un cliente para abrir su expediente.

### 4.2 Alta rápida de un cliente (cliente, sede y servicio)

El alta rápida guía en tres pasos: **Cliente**, **Sede** y **Servicio**, más un cuarto paso opcional, **Plano**, en desratización. Cada paso se guarda antes de pasar al siguiente.

1. Hacer clic en **Nuevo cliente** (en la Cartera de clientes o en el Panel de control).
2. **Paso 1 — Cliente.** Completar:
   - **Razón social**.
   - **RUC**: 11 dígitos. Las personas naturales no se registran como cliente: se registran como sede del cliente VARIOS.
   - **Código corto**: de 4 a 10 caracteres en mayúsculas. Se usa en la numeración de los documentos (INFORME-CÓDIGO-N°-AÑO).
   - **Dirección fiscal**.
   - **Giro del negocio**: se elige de una lista que se edita en Mantenimiento → Catálogos de texto.
   - **Contacto principal**: **Nombre**, **Cargo**, **Teléfono** y **Correo**. El teléfono es un celular (9 dígitos, empieza con 9) o un fijo con su código de ciudad (por ejemplo, 054 223344); acepta espacios, guiones y +51. Con **Agregar teléfono adicional** y **Agregar correo adicional** se registran otros.
   - **Avisar el vencimiento del certificado con**: 15, 30, 45, 60 o 90 días de anticipación (30 por defecto).
3. Hacer clic en **Registrar cliente**.
4. **Paso 2 — Sede.** Completar los datos de la sede (ver 4.4) y hacer clic en **Registrar sede**.
   - Si la empresa no tiene sedes, marcar **La empresa no tiene sedes**. Se registra la sede **PRINCIPAL** con la dirección fiscal y el contacto principal del cliente; solo se piden **Distrito**, **Provincia** y **Departamento**. Hacer clic en **Registrar sede PRINCIPAL**. Si el cliente ya tiene una sede PRINCIPAL, se usa esa (**Continuar con la sede PRINCIPAL**).
5. **Paso 3 — Servicio.** Completar los datos del servicio (ver 4.5) y hacer clic en **Registrar servicio**.
6. **Paso 4 — Plano (solo desratización, opcional).** Si el servicio es DRT y la sede aún no tiene plano, se pide el plano del local: **Nombre del plano** (por defecto «Planta principal») e **Imagen del plano** (PNG o JPEG, hasta 10 MB). Hacer clic en **Guardar plano**, u **Omitir, lo cargaré después**. El plano se puede cambiar después en Mapa murino.
7. Se muestra el resumen **Alta completada**, con tres opciones:
   - **Agregar otro servicio** a la misma sede.
   - **Ver expediente** del cliente.
   - **Programar visita** (abre la pantalla de Programación).

Para salir en cualquier momento, hacer clic en **Volver a la lista de clientes** o, desde el paso 2, en **Ver expediente**. Lo ya registrado se conserva; si hay datos escritos sin guardar, el sistema pregunta antes de salir.

### 4.3 Editar la ficha del cliente

1. Abrir el expediente del cliente.
2. Hacer clic en **Editar ficha**.
3. Modificar los datos y, si corresponde, cambiar el **Estado** a **Activo** o **Inactivo**.
4. Opcionalmente, en **Campos adicionales (opcional)**, registrar datos propios del cliente que no tienen un campo fijo (por ejemplo, sector o turno de atención): **Agregar campo**, escribir el nombre y el valor; **Quitar** para eliminarlo. Cada campo necesita nombre y valor, y los nombres no se repiten. Se muestran en la ficha del cliente.
5. Hacer clic en **Guardar ficha**.

Reglas:

- El **RUC** y el **Código corto** no se pueden cambiar después del registro (el código arma la numeración de todos los documentos del cliente).
- Los documentos ya emitidos no cambian al editar la ficha.

### 4.4 Registrar o editar una sede

1. En el expediente, en la línea de **Sedes activas**, hacer clic en **Nueva sede** (o en **Editar** junto a una sede existente).
2. Completar:
   - **Nombre de la sede o local**: de 4 a 20 caracteres en mayúsculas, sin espacios (por ejemplo, PLANTA o ALMACEN). No se puede repetir dentro del mismo cliente. La regla aplica también al cambiar el nombre; una sede antigua con un nombre de otro largo se puede editar sin cambiarlo.
   - **DNI de la persona natural**: solo en las sedes del cliente **VARIOS** (8 dígitos, no se repite dentro de VARIOS).
   - **Dirección de la sede**, **Distrito**, **Provincia** y **Departamento**. El distrito se elige de una lista con buscador que trae los de la provincia de Arequipa; si falta uno, **Nuevo distrito** lo agrega a la lista.
   - **Contacto en la sede**: **Nombre**, **Cargo** y **Teléfono**.
   - **Observaciones de la sede (opcional)**: condiciones de acceso, restricciones o EPP adicional.
   - **Monto presupuestado (opcional)** y **Moneda** (Soles o Dólares).
3. Hacer clic en **Registrar sede** (o **Guardar sede**).

**Personas naturales:** no se registran como cliente. El sistema trae el cliente **VARIOS** (código reservado 12345678910): cada persona natural se registra como una sede de VARIOS, con su DNI.

Para dar de baja una sede, hacer clic en **Desactivar**. Las sedes inactivas aparecen en el panel **Sedes inactivas**, donde se pueden reactivar con **Activar**.

### 4.5 Registrar o editar un servicio contratado

1. En el expediente, junto a la sede, hacer clic en **+ Servicio** (o en **Editar** junto a un servicio existente).
2. Completar:
   - **Tipo de servicio**: Desinsectación, Desratización, Limpieza de reservorios de agua potable, Limpieza de trampas de grasa, Limpieza de tanques sépticos o Limpieza de ambientes. No se puede cambiar al editar.
   - **Frecuencia**: Diaria, Semanal, Cada 10 días, Quincenal, Mensual, Bimestral, Trimestral, Semestral, Anual o Puntual.
   - **Área total del local** y **Área a tratar por visita** (en m²). El área a tratar no puede superar el área total.
   - **Insumos autorizados y dosis**: marcar al menos un insumo. Al marcarlo, la **Dosis referencial para este servicio** se completa con la dosis estándar del catálogo y se puede ajustar. Solo aparecen insumos activos.
   - **Equipos asignados**: marcar al menos un equipo. Un equipo **Fuera de servicio** no se puede asignar.
   - **¿Requiere certificado?**: **Sí** o **No**. Si es **Sí**, indicar la **Vigencia del certificado** en días (al emitir el certificado se sugiere como fecha de vencimiento; ver 6.12).
   - **Monto del servicio (opcional)** y **Moneda**.
   - **Observaciones del servicio (opcional)**: indicaciones para el técnico; las ve en la app, en la tarjeta de la visita.
3. Hacer clic en **Registrar servicio** (o **Guardar servicio**).

Para dar de baja un servicio, abrir el menú **⋯** (**Más acciones**) de su fila y elegir **Desactivar servicio**; para reactivarlo, **Activar servicio**.

### 4.6 Cambiar el estado de trabajo de un servicio

Cada servicio activo muestra su estado de trabajo: **Programado**, **Pendiente** (programado con fecha ya vencida), **Ejecutado**, **Concluido** o **Cancelado**. La sede muestra un **Estado de la sede** calculado a partir de sus servicios.

Los botones disponibles dependen del estado actual:

| Estado actual | Botones |
|---|---|
| Programado | **Marcar ejecutado**, **Cancelar** |
| Ejecutado | **Marcar concluido**, **Cancelar** |
| Concluido o Cancelado | **Reabrir** |

- Las acciones están en el menú **⋯** (**Más acciones**) de la fila del servicio.
- **Marcar ejecutado** y **Marcar concluido** se aplican de inmediato.
- **Cancelar** y **Reabrir** piden un **Motivo** de al menos 5 caracteres, que queda en la bitácora de auditoría. Escribirlo y hacer clic en **Confirmar cancelación** o **Confirmar reapertura**; para desistir, **Volver**.

### 4.7 Otras secciones del expediente

- **Programa de control de roedores**: aparece si el cliente tiene un servicio de Desratización activo. El botón **Abrir Mapa Murino** lleva a sus planos.
- **Historial de servicios (N)**: todos los servicios ejecutados del cliente, sin límite de fechas, 20 por página (**Anterior** / **Siguiente**). **Ordenar por** **Fecha de servicio** (el más reciente primero) o **Servicio realizado** (por tipo de servicio y luego fecha); se puede filtrar por **Sede** y **Tipo de servicio**.
- **Carpeta de PDF (N)**: los documentos aprobados o enviados, agrupados como CLIENTE / SEDE / SERVICIO / AÑO, con **Descargar** en cada PDF.

---

## 5. Programación de visitas

Lo que se programa aquí aparece en la agenda de la app Android de los técnicos.

### 5.1 Ver la agenda

1. Abrir **Programación**.
2. En **Ver agenda del**, elegir la fecha. La lista muestra hora, cliente y sede, servicio, estado (**Pendiente**, **En curso** o **En revisión**) y técnico titular.

### 5.2 Programar una visita

1. En el formulario **Programar visita**, elegir:
   - **Cliente** (solo clientes activos).
   - **Sede** (solo sedes activas).
   - **Servicio** (solo servicios activos que no estén concluidos ni cancelados).
   - **Fecha** (no puede ser una fecha pasada) y **Hora**.
   - **Técnico titular (opcional)**: solo ordena su agenda; cualquier técnico activo puede atender la visita.
   - **Observaciones previas (opcional)**, hasta 1000 caracteres.
2. Hacer clic en **Programar visita**. La agenda pasa a la fecha de la visita recién creada.

Para programar varias visitas de una vez, usar **Programar por frecuencia**: propone una fecha por cada período de la frecuencia del servicio, desde la fecha elegida hasta **Programar hasta** (como máximo 12 meses y 60 fechas). Revisar las fechas propuestas, quitar las que no correspondan y confirmar.

### 5.3 Reprogramar o cambiar el titular

1. En la agenda, junto a la visita, hacer clic en **Editar**.
2. En la ventana **Editar visita**, cambiar **Nueva fecha**, **Nueva hora** o **Técnico titular**.
3. Hacer clic en **Guardar cambios** (o **Cerrar** para salir sin guardar).

### 5.4 Cancelar una visita

1. Hacer clic en **Cancelar visita**.
2. Confirmar con **Sí, cancelar visita** (o **No, volver**). El técnico deja de verla en su agenda.

> Una visita con inspección ya iniciada muestra «Con inspección iniciada: no se puede cambiar» y no ofrece botones.

---

## 6. Documentos

### 6.1 Bandeja de aprobación

1. Abrir **Documentos**. Se muestra la **Bandeja de aprobación** con el número de documentos pendientes.
2. Filtrar por estado con las pestañas **Todos**, **En revisión**, **Observado**, **Aprobado** y **Enviado**.
3. Hacer clic en un documento para abrir su detalle. Para regresar, usar **← Bandeja de documentos**.

### 6.2 Ciclo de un documento

| Estado | Significado |
|---|---|
| Borrador / Cerrado | El técnico aún no lo envía a revisión desde la app. |
| En revisión | Espera aprobación u observación. Aún no tiene número: se muestra **Sin número (se asigna al aprobar)**. |
| Observado | Se devolvió al técnico para corregir. Vuelve a la bandeja cuando el técnico lo cierra de nuevo. |
| Aprobado | Recibe su número correlativo (por cliente y tipo de documento) y se genera el PDF definitivo con ese número. |
| Enviado | Ya se entregó al cliente. |

El detalle muestra **Datos del documento**, **Historial** de estados (con usuario, rol, fecha y motivo), **Fotos y firmas**, **PDF del informe** y, si existen, **Versiones anteriores del PDF**. Si el documento fue observado, también muestra la **Última observación**.

### 6.3 Revisar fotos y firmas

La sección **Fotos y firmas** indica, por cada evidencia, si está **Recibida** o **Pendiente**. La app sube las fotos cuando tiene conexión, por lo que pueden llegar después que los datos.

### 6.4 Aprobar un documento

1. Abrir un documento **En revisión**.
2. Hacer clic en **Aprobar documento**.
3. Opcionalmente, escribir un **Motivo (opcional)** para el historial.
4. Hacer clic en **Confirmar aprobación**.

Reglas:

- **La aprobación está bloqueada si faltan fotos o firmas.** Mientras haya evidencias pendientes, el botón está desactivado y aparece «Se podrá aprobar cuando lleguen todas las fotos y firmas.».
- **La aprobación se rechaza si faltan los datos oficiales de GAFER.** En el servidor real, **Empresa y firma** (sección 8.4) debe tener la razón social, un RUC válido, el nombre y el CIP del Director Técnico y la resolución sanitaria, sin valores de demostración. El mensaje dice qué completar. Lo mismo vale para emitir certificados.
- Al aprobar, el sistema genera el PDF automáticamente, con la firma y el CIP del Director Técnico vigentes en ese momento.
- **El PDF aprobado no se modifica.** Para cambiarlo, se debe reabrir el documento (ver 6.7).

### 6.5 Observar un documento

1. Abrir un documento **En revisión**.
2. Hacer clic en **Observar documento**.
3. Escribir el **Motivo de la observación** (mínimo 10 caracteres, máximo 500). El técnico lo verá en la app.
4. Hacer clic en **Confirmar observación**.

Si el técnico no lo corrige, el Administrador o el Supervisor puede hacerlo: abrir el documento **Observado**, corregir el contenido (sección 6.10) y pulsar **Aprobar documento** (o **Volver a aprobar**, si el informe ya tenía número). El informe recibe su número en ese momento, la inspección queda cerrada y el técnico ya no puede corregirla desde la app. Esto vale solo para informes: un reporte observado se regenera o se anula.

### 6.6 PDF del informe y descargas

- Mientras el PDF se prepara, se muestra «El PDF se está preparando. Esta pantalla se actualiza sola.».
- Cuando está listo, hacer clic en **Descargar PDF**.
- Si la generación falló, se muestra el error y el botón **Generar PDF** para reintentar.

### 6.7 Marcar como enviado al cliente

1. Abrir un documento **Aprobado** con el PDF ya generado.
2. Hacer clic en **Marcar como enviado**.
3. Confirmar con **Confirmar envío**. Esta acción no se puede deshacer.

### 6.8 Reabrir un documento aprobado (solo Administrador)

1. Abrir un documento **Aprobado** o **Enviado** (con el PDF ya terminado de generar).
2. Hacer clic en **Reabrir para modificar**.
3. Elegir el **Motivo de la modificación** de la lista (son los del catálogo **Motivos de modificación**, ver 8.5) y, si hace falta, escribir un **Detalle (opcional)**.
4. Hacer clic en **Confirmar reapertura**.

Resultado:

- El documento vuelve a **Observado** con el mismo número. Al aprobarlo de nuevo conserva ese número: no se asigna otro.
- El PDF anterior se conserva como versión anterior; la nueva aprobación emitirá otro PDF.
- El motivo elegido y el detalle quedan en el historial y en la auditoría.
- Mientras está **Observado**, el contenido del informe se puede corregir (ver 6.10); cada corrección queda registrada con usted como quien la autorizó.

### 6.9 Versiones anteriores del PDF

La sección **Versiones anteriores del PDF** lista cada versión con fecha de emisión, quién la aprobó, quién la reabrió, el motivo y su huella SHA-256. Para descargar una versión, hacer clic en **Descargar**. Las versiones nunca se borran ni se sobrescriben.

### 6.10 Corregir el contenido del informe antes de aprobarlo

Mientras un informe está **Cerrado**, **En revisión** u **Observado** (también después de que el Administrador lo reabre), el Administrador y el Supervisor pueden complementar o corregir lo registrado en campo:

1. Abrir el documento y, en **Contenido del informe**, pulsar **Editar contenido**.
2. Corregir lo necesario: áreas atendidas, diagnóstico (estado general, nivel de infestación, hallazgos y detalle), insumos aplicados (producto autorizado del servicio, lote, vencimiento, cantidad, concentración, dosis y zonas), equipos asignados al servicio, método de aplicación, condiciones ambientales, acciones correctivas, observaciones, recomendaciones y personal (del personal activo). En las listas se escribe un elemento por línea.
3. Pulsar **Guardar correcciones**. Para desistir, pulsar **Cancelar**.

Se aplican las mismas reglas que en la app (por ejemplo, temperatura entre -20 y 60 °C, lote y zonas obligatorios y cantidad mayor a 0). Las firmas, los datos de conformidad del cliente y las fotos no se corrigen.

Lo registrado por el técnico y los catálogos no se modifican: la corrección se guarda aparte y el PDF la imprime al aprobar el informe. Cada campo cambiado queda en la auditoría con quién lo cambió, cuándo, el valor anterior y el nuevo (y, tras una reapertura, quién la autorizó). La sección **Correcciones del contenido** del documento lista esos cambios.

En la sección **3. Productos utilizados** el PDF dice **Sin aplicación de productos en esta visita.** solo si el técnico lo declaró al cerrar. Si no hay insumos y tampoco esa declaración, dice **Sin información registrada**: conviene confirmar con el técnico y agregar los insumos antes de aprobar.

Si otra persona guardó correcciones mientras usted editaba, aparece **Otra persona guardó cambios en el contenido mientras usted editaba. Recargue el informe y vuelva a aplicar sus correcciones.**: lo escrito no se pierde de la pantalla, pero hay que recargar el documento. Un informe **Aprobado** o **Enviado** ya no se corrige así: el Administrador debe reabrirlo primero.

### 6.11 Elegir los anexos y las fotografías del PDF

En los mismos estados (**Cerrado**, **En revisión** u **Observado**), el Administrador y el Supervisor eligen qué lleva el PDF del informe:

1. Abrir el documento y, en **Anexos y fotografías del PDF**, pulsar **Elegir anexos y fotografías**.
2. En **Anexos de los productos**, marcar o desmarcar la ficha técnica, la hoja de seguridad (MSDS) y la resolución de cada insumo consumido. Solo aparecen los documentos que el insumo tiene en la biblioteca.
3. En **Fotografías del PDF**, quitar o agregar fotos (hasta 20; el PDF las imprime 4 por hoja) y ordenarlas con las flechas de cada foto; el ícono de papelera la quita del PDF y **+** la agrega. **Volver al orden de captura** deshace la elección.
4. Pulsar **Guardar selección**. Para desistir, pulsar **Cancelar**.

Si no se elige nada, el PDF lleva todos los anexos disponibles y las primeras 20 fotos por orden de captura. El panel fotográfico del PDF indica de dónde salen las fotos, y el índice de anexos marca como **No incluido** lo que se quitó. Cada foto lleva su número, fecha, hora y el logo de GAFER; el encabezado de cada hoja lleva el nombre y el CIP del Director Técnico.

Cada cambio queda en la auditoría (quién, cuándo, lo anterior y lo nuevo) y se lista en **Cambios registrados**. Si otra persona guardó mientras usted elegía, aparece un aviso y hay que recargar el documento. Un informe **Aprobado** o **Enviado** solo se cambia después de reabrirlo.

### 6.12 Emitir el certificado de saneamiento

Con el informe **Aprobado**, si su servicio requiere certificado, pulsar **Emitir certificado** en la barra de acciones:

1. Revisar la **Fecha de emisión** y la **Fecha de vencimiento**. Llegan sugeridas (hoy y hoy más la vigencia en días del servicio contratado) y se pueden cambiar.
2. Pulsar **Confirmar emisión**.

El vencimiento debe ser posterior a la emisión, y la emisión no puede ser anterior a la fecha del servicio. El número del certificado lo asigna el sistema (serie única). Las fechas ingresadas se imprimen en el PDF del certificado, quedan en la auditoría y son las que usan la alerta de **Certificados vencidos o por vencer** y el próximo vencimiento del cliente. Los certificados emitidos antes conservan sus fechas.

---

## 7. Mapa Murino

### 7.1 Elegir cliente, sede y plano

1. Abrir **Mapa Murino**.
2. Se abre la primera sede que tiene un plano con estaciones. Para ver otra, elegir el **Cliente** y la **Sede** en los selectores.
3. Hacer clic en la pestaña del plano que se quiere ver. El contador indica cuántos planos tiene la sede (máximo 20).

### 7.2 Crear un plano

1. Hacer clic en **Nuevo plano** (si la sede no tiene planos) o en **+ Plano**.
2. Escribir el **Nombre del plano** (no se puede repetir dentro de la sede).
3. Opcionalmente, marcar el contorno del local punto por punto en el lienzo y volver a hacer clic en el primer punto para cerrarlo.
4. Hacer clic en **Crear plano**.

Las estaciones no se crean aquí: el técnico las registra desde la app en cada visita.

### 7.3 Subir o reemplazar la imagen de fondo

1. Con el plano abierto, hacer clic en **Subir imagen del plano** (o **Reemplazar imagen del plano**).
2. Elegir un archivo PNG o JPEG de hasta 10 MB (por ejemplo, un plano exportado o una captura satelital).

Al reemplazar la imagen, la anterior no se borra: las visitas pasadas se siguen viendo con la imagen de su día.

### 7.4 Ubicar estaciones sobre la imagen

Disponible cuando el plano tiene imagen y se está viendo la última visita.

1. Hacer clic en **Ubicar estaciones en la imagen**.
2. Para mover una estación, arrastrarla.
3. Para ubicar una estación que falta, elegirla en la lista **Sin ubicar en la imagen** y hacer clic en el punto de la imagen.
4. Hacer clic en **Terminar de ubicar**.

### 7.5 Consultar visitas y estaciones

- Con los botones **◀** y **▶** o la barra deslizante, recorrer las visitas del plano. La primera es la **Instalación** (sin evaluación de consumo).
- **Ícono**: verde sin consumo, rojo con consumo en esa visita. **Aura**: tendencia de las últimas 4 inspecciones.
- Hacer clic en una estación para ver sus **Últimas inspecciones** (fecha, consumo, cebo, cantidad, lote, estado físico y observaciones). En la web esta información es solo de consulta.

### 7.6 Generar el reporte de roedores

1. Elegir el cliente y la sede.
2. Hacer clic en **Generar reporte de roedores**.
3. El sistema crea el reporte con la última visita registrada de la sede y lo envía a revisión. Se aprueba en **Documentos** como cualquier otro documento; su PDF se genera al aprobarlo.

Cada visita tiene un solo reporte vigente. Si ya existe, el sistema lo avisa y ofrece **Abrir el reporte**. Para generar otro de la misma visita, primero hay que observar y anular el anterior; si solo cambió el mapa, conviene regenerarlo desde **Documentos**.

Si la sede no tiene visitas con estaciones registradas, el sistema muestra un mensaje y no crea el reporte.

---

## 8. Mantenimiento

Al abrir **Mantenimiento**, el menú interno muestra **Insumos**, **Equipos**, **Proveedores**, **Personal**, **Empresa y firma**, **Catálogos de texto**, **Etiquetas de códigos** y **Campos del formulario**.

### 8.1 Insumos

#### Registrar o editar un insumo

1. En **Insumos**, hacer clic en **Nuevo insumo** (o en **Editar** en la fila del insumo).
2. Completar el bloque **Producto**:
   - **Nombre comercial**, **Principio activo**.
   - **Registro DIGESA**: no se puede repetir entre insumos.
   - **Presentación**: Líquido, Polvo, Bloque, Sobre, Gel u Otro.
   - **Unidad de medida**: unidad en que se descuentan el stock y los consumos.
   - **Concentración** y **Dosis estándar** (es la dosis que se propone al contratar un servicio).
   - **Proveedor (opcional)**: el proveedor habitual, elegido de la lista (ver 8.8). Es el que se propone al registrar una entrada del insumo.
3. Opcionalmente, completar **Registro sanitario y seguridad**: **Resolución de registro**, **Vencimiento del registro**, **Categoría toxicológica (OMS)**, **Período de reingreso**, **Antídoto** y **Titular del registro**. La categoría, el período de reingreso y el antídoto se imprimen en el informe del servicio.
4. Opcionalmente, completar **Ficha técnica**: **Formulación**, **Grupo químico**, **Modo de acción (IRAC / RRAC)**, **Clase de uso**, **Presentaciones comerciales** e ingredientes activos (con **Agregar ingrediente activo** y **Quitar**).
5. En **Anexos del PDF**, cargar obligatoriamente:
   - **Ficha técnica (PDF)**.
   - **Hoja de seguridad MSDS (PDF)**.
   - **Autorización DIGESA — resolución directoral (PDF)**.

   Cada archivo debe ser PDF, no estar vacío y pesar como máximo 10 MB. Se sube al elegirlo; una vez cargado se puede revisar con **Ver PDF**. Si la subida falla, usar **Reintentar**.
6. Hacer clic en **Registrar insumo** (o **Guardar insumo**).

Reglas:

- La ficha técnica y la MSDS se anexan solas al PDF del documento cuando el insumo se consume en un servicio.
- Los cambios en un insumo no alteran lo ya registrado en visitas y documentos.
- Un insumo registrado antes de exigir la resolución directoral se sigue editando: la lista lo marca con **Sin autorización DIGESA** y el formulario avisa que falta; conviene adjuntarla.
- La columna **N° DIGESA** muestra **Registro vencido**, **Registro por vencer** o **Vigente** según la fecha de vencimiento del registro.

#### Activar o desactivar un insumo

- En la fila del insumo, hacer clic en **Desactivar** o **Activar**. Un insumo inactivo no aparece al contratar servicios nuevos.

### 8.2 Equipos

#### Registrar o editar un equipo

1. En **Equipos**, hacer clic en **Nuevo equipo** (o en **Editar**).
2. Completar:
   - **Código interno**: código único (por ejemplo, EQ-NEB-01).
   - **Tipo de equipo**: Fumigación, Nebulización, Aspersión, Limpieza, Medición, Protección u Otro.
   - **Nombre del equipo**.
   - **Marca y modelo (opcional)**.
   - **Fecha de adquisición**, **Último mantenimiento** y **Próximo mantenimiento** (todas opcionales).
   - **Observaciones (opcional)**.
3. Hacer clic en **Registrar equipo** (o **Guardar equipo**).

Si un equipo **Operativo** tiene su **Próximo mantenimiento** dentro de los próximos 30 días (o ya vencido), el **Panel de control** muestra la alerta **Equipos con mantenimiento programado**; **Ver equipos** abre esta sección.

#### Cambiar el estado operativo

- En la columna **Estado operativo**, elegir **Operativo**, **En mantenimiento** o **Fuera de servicio**. El cambio se guarda al seleccionarlo.
- Un equipo **Fuera de servicio** no se puede asignar a un servicio contratado.

### 8.3 Personal

#### Registrar o editar una persona

1. En **Personal**, hacer clic en **Nueva persona** (o en **Editar**).
2. Completar **Datos personales**: **DNI** (8 dígitos, no se repite), **Teléfono**, **Nombres** y **Apellidos**.
3. Completar **Acceso al sistema**:
   - **Cargo**: Administrador, Supervisor o Técnico Operador.
   - **Usuario (opcional)**: nombre con el que inicia sesión; no se repite entre personas.
4. Hacer clic en **Registrar persona** (o **Guardar persona**).

#### Activar o desactivar

- En la fila de la persona, hacer clic en **Desactivar** o **Activar**. Una persona inactiva no puede ingresar al sistema.
- Al **desactivar** a una persona, **cambiar su cargo** o **asignarle otra contraseña**, sus sesiones abiertas (web y app) terminan de inmediato y debe ingresar de nuevo. En la app no se pierde nada: los borradores y envíos pendientes quedan en el teléfono y se envían cuando vuelve a ingresar.

> **Contraseñas de acceso:** se asignan o cambian desde la lista, con **Asignar contraseña** (la persona necesita un usuario). Mientras una persona no tenga contraseña asignada, no puede iniciar sesión. Quien cambia su propia contraseña en **Mi cuenta** sigue trabajando sin volver a ingresar; sus otras sesiones se cierran.

### 8.4 Empresa y firma

Esta sección reúne lo que identifica a GAFER en los PDF. Cada bloque se guarda con su propio botón y no guarda los demás.

**Completarla antes de la primera aprobación:** en el servidor real no se puede aprobar informes ni emitir certificados mientras falte la razón social, el RUC, el Director Técnico (nombre y CIP) o la resolución sanitaria, o alguno tenga un valor de demostración.

**Datos de la empresa:** completar **Razón social**, **RUC**, **Dirección** y **Teléfono**, y hacer clic en **Guardar datos de la empresa**.

**Licencia sanitaria:** elegir el PDF (hasta 10 MB) y hacer clic en **Guardar licencia sanitaria**.

**Firma y resolución:**

1. Completar **Firma estampada en los PDF**:
   - **Nombre completo** del Director Técnico.
   - **N° de CIP** (solo números).
   - **Firma gráfica**: imagen PNG o JPG con fondo claro, de hasta 1 MB. Para cambiarla, cargar otra o usar **Quitar firma**.
2. Completar **Resolución sanitaria de GAFER**.
3. Hacer clic en **Guardar firma y resolución**.

Reglas:

- El Director Técnico se estampa solo en los **próximos** documentos que se aprueben. Los PDF ya aprobados no cambian.
- Solo el Administrador puede modificar esta sección; el Supervisor solo consulta la firma y la resolución.

### 8.5 Catálogos de texto

Los catálogos de texto alimentan las listas de los formularios (por ejemplo, el **Giro del negocio** del cliente, observaciones y recomendaciones).

El Supervisor también edita los catálogos de texto (tipos de hallazgo, acciones correctivas, observaciones, recomendaciones, giros de negocio los distritos y las opciones del formulario de campo). **Motivos de modificación** lo edita solo el Administrador.

Los catálogos aparecen en una lista a la izquierda, con la cantidad de textos de cada uno (en pantallas angostas, en el selector **Catálogo**). Se muestra uno a la vez.

- **Agregar un texto:** escribirlo en el campo junto a **Agregar**, arriba a la derecha de la tabla, y hacer clic en **Agregar** (o pulsar Enter). El campo con la lupa, a la izquierda, es para buscar.
- **Corregir un texto:** hacer clic en el ícono **Editar**, modificarlo y hacer clic en **Guardar** (o **Cancelar**).
- **Quitar un texto:** hacer clic en el ícono **Quitar** y confirmar.

Regla: **el texto del catálogo se copia** en cada formulario al momento de usarlo. Los cambios se aplican desde ese momento y **no alteran lo ya registrado** en visitas y documentos anteriores.

También son catálogos de texto las opciones del formulario de campo: **Métodos de aplicación**, **Estado general del área**, **Niveles de infestación**, **Tipos de infestación** y **Causas de malas condiciones de una estación**. La app los descarga al sincronizar y los usa sin señal.

- **Servicios donde aparece** (solo en **Tipos de hallazgo** y **Acciones correctivas**): hacer clic en el ícono de enlace de la fila, marcar los tipos de servicio donde se ofrece y, en una acción correctiva, los hallazgos a los que responde, y hacer clic en **Guardar**. Sin nada marcado, se ofrece en todos los servicios. Cada fila muestra sus servicios (o **Todos los servicios**) y, en las acciones, **Responde a**.

### 8.6 Etiquetas de códigos

Cambia el texto que se muestra para las **Presentaciones de insumo**, los **Tipos de equipo** y los **Tipos de cebo** (solo el Administrador: son códigos de insumos y equipos, no catálogos de texto). Se elige la lista a la izquierda, se editan las etiquetas y se hace clic en **Guardar cambios**, que se habilita solo si algo cambió. Si pasa a otra lista con cambios sin guardar, el sistema pregunta antes de descartarlos. Las opciones de fábrica no se quitan porque el sistema las usa en sus reglas. Los documentos ya cerrados conservan la etiqueta que tenían.

En **Presentaciones de insumo** y **Tipos de equipo** también se pueden agregar **Opciones personalizadas**: escribir un código de 2 a 40 caracteres (letras sin tilde, números o guiones bajos) y su etiqueta, y hacer clic en **Agregar opción**. Quedan en la misma tabla: se renombran con **Guardar cambios** y se desactivan o reactivan con el ícono de la fila. En **Tipos de cebo** no se agregan opciones, porque la app usa una lista fija; para otro cebo, el técnico elige **Otro** y lo describe.

### 8.7 Campos del formulario

Agrega campos al formulario de campo de la app (solo el Administrador):

1. Escribir el **Nombre del campo**.
2. Elegir el **Bloque** donde aparece (por ejemplo, Diagnóstico y hallazgos), el **Tipo de servicio** (o **Todos los servicios**) y el **Tipo de dato**: Texto, Número, Sí / No o Lista de opciones (una opción por línea).
3. Marcar **Obligatorio** si el técnico debe llenarlo antes de finalizar.
4. Hacer clic en **Agregar campo**.

**Desactivar** deja de pedir el campo desde la próxima sincronización de la app. Las visitas ya registradas conservan el nombre y el valor que tenían, en la web y en el PDF.

---

### 8.8 Proveedores

Lista de proveedores de insumos. Los activos se ofrecen al registrar una entrada de stock y en la ficha del insumo. Solo el Administrador la edita.

1. En **Proveedores**, hacer clic en **Nuevo proveedor** (o en **Editar** en la fila).
2. Completar la **Razón social** (no se repite, sin distinguir mayúsculas ni espacios) y, si se conocen, **RUC**, **Persona de contacto**, **Teléfono** y **Correo**.
3. Hacer clic en **Registrar proveedor** (o **Guardar proveedor**).

Un proveedor no se borra: con **Desactivar** deja de ofrecerse en las entradas nuevas, y **Activar** lo recupera. Las entradas ya registradas conservan el nombre con que se guardaron, aunque el proveedor se renombre o se desactive.

La lista empieza con los nombres que ya estaban escritos en las entradas y en los insumos. Si un mismo proveedor aparece con dos nombres distintos, conservar uno y desactivar el otro.

## 9. Panel de control

El Panel de control es la pantalla inicial. En la cabecera ofrece **Nuevo cliente** (abre el alta rápida) y **Exportar alertas** (descarga las alertas activas en CSV).

### 9.1 Pestaña Hoy

- **Alertas activas**: tarjetas por categoría con su cantidad:
  - Estaciones en aura roja.
  - Certificados vencidos o por vencer.
  - Insumos con stock bajo.
  - Equipos con mantenimiento programado (próximo mantenimiento en 30 días o menos, o vencido).
  - Documentos en revisión +48 h.
  - Consumos sin descontar.
  - Clientes sin servicio 90+ días.

  Hacer clic en una tarjeta para ver la lista; cada fila lleva a su destino (**Abrir documento →**, **Ver mapa →**, **Ver cliente →**, **Ver inventario →** o **Ver equipos →**). Para cerrar la lista, **Ocultar**.
- **Servicios de hoy**: visitas del día con hora, cliente, servicio, técnico y estado (**Pendiente**, **En curso** o **Cerrado**).
- **Documentos pendientes**: documentos en revisión y observados. Mientras un documento no tiene número se muestra su tipo (Informe, Reporte o Certificado). Hacer clic en uno para abrirlo.

### 9.2 Pestaña Estadísticas

Gráficos de **Servicios ejecutados vs. programados** (filtros de **Período**, **Técnico**, **Cliente** y **Tipo de servicio**), **Servicios por tipo** (período: **Mes actual**, **Trimestre actual**, **Año actual** o los últimos 3, 6 o 12 meses; **Cliente** y **Técnico**), **Servicios por técnico**, **Clientes sin servicio en 90+ días** (filtro por **Tipo de servicio**), **Vencimientos de certificados** (vencidos, en 30, 60 y 90 días; filtro por **Tipo de servicio**), **Consumo mensual de insumos** (filtros de **Insumo**, período, **Cliente**, **Técnico** y **Tipo de servicio**) y **Estaciones con aura roja** (filtros por **Cliente** y **Sede**).

### 9.3 Pestaña DRT

Estadísticas de desratización a partir del acta DRT de cada inspección ejecutada: **Situación actual**, **Últimas 5 inspecciones**, **Resumen mensual**, **Consumo mensual de cebo** y **Estaciones por área**. Se filtran por período (**Desde**, **Hasta**), **Cliente**, **Sede** y **Área**; **Limpiar filtros** vuelve a los valores iniciales.

### 9.4 Pestaña Resumen de clientes

Tabla de clientes activos con **Último servicio**, **Próxima visita**, **Próximo vencimiento**, **Consumos recientes** (los insumos más usados en el período, en su unidad) y **Cumplimiento** (visitas programadas del período hasta hoy que ya tienen su inspección cerrada). Con **Tipo de servicio** solo muestra los clientes que tienen contratado ese servicio y sus datos de ese servicio.

### 9.5 Pestaña Control de actividades

Tabla por técnico con **Visitas programadas**, **Visitas ejecutadas**, **Cumplimiento**, **Inspecciones cerradas** e **Inspecciones abiertas**. Se filtra por **Técnico**, **Cliente**, **Sede** (las sedes del cliente elegido), **Tipo de servicio** y período.

---

## 10. Inventario

El consumo de insumos se descuenta automáticamente al cerrar cada servicio desde la app. El Administrador registra las entradas y fija los umbrales.

### 10.1 Registrar una entrada de stock

1. Abrir **Inventario**.
2. En **Registrar entrada de stock**, completar:
   - **Producto**.
   - **Lote**.
   - **Cantidad** (mayor a 0, con hasta 3 decimales; se expresa en la unidad del insumo).
   - **Fecha de ingreso**.
   - **Vencimiento del lote**.
   - **Proveedor**: se elige de los proveedores activos. Si el insumo tiene un proveedor habitual, llega elegido. Si falta, **Nuevo proveedor** lo agrega sin salir del formulario.
3. Hacer clic en **Registrar entrada**. Si el lote ya venció, el formulario muestra el aviso **Lote vencido** y, al registrar, pide confirmar: **Revisar la fecha** vuelve al formulario y **Registrar de todos modos** guarda la entrada.

Un mismo lote se puede registrar más de una vez (por ejemplo, si el proveedor lo entrega en dos partes): el formulario avisa cuánto queda de ese lote, trae su vencimiento y la cantidad se suma. Un lote tiene un solo vencimiento: si se indica otro, el aviso **Vencimiento distinto** pide revisarlo y confirmar.

### 10.2 Fijar el umbral mínimo

1. En la tabla, en la columna **Umbral mínimo** del producto, hacer clic en el lápiz y escribir la cantidad (0 o más, hasta 3 decimales). Dejar el campo vacío quita el umbral. Escape o la **×** cancelan.
2. Hacer clic en **Guardar** en esa misma fila.

### 10.3 Revisar alertas

- La columna **Estado** muestra **Reponer** cuando el stock está en el umbral o por debajo, **Stock insuficiente** cuando la cantidad es negativa, y **Ok** en caso contrario.
- **Cantidad negativa:** se usó en los servicios más de lo que se registró como recibido. El sistema no bloquea el cierre del servicio, porque el producto ya se aplicó. Se corrige registrando la entrada que falta; el aviso indica la cantidad.
- Arriba de la tabla aparecen los avisos de insumos bajo umbral y de **consumos sin descontar** (consumos que no se pudieron descontar por la unidad registrada y requieren ajuste).
- Marcar **Solo stock bajo** para ver solo los productos que deben reponerse.

---

## 11. Auditoría

El Registro de auditoría es solo de lectura: nadie puede modificar ni eliminar un evento.

### 11.1 Buscar eventos

1. Abrir **Auditoría**.
2. Completar los filtros necesarios: **Desde**, **Hasta**, **Módulo** y **Buscar texto**. En **Más filtros** están **Rol**, **Usuario**, **Acción**, **Entidad** e **ID de la entidad**; el botón indica cuántos tienen valor.
3. Hacer clic en **Buscar**. Para quitar los filtros, **Limpiar**.
4. Recorrer los resultados con **Anterior** y **Siguiente** (20 eventos por página). Las fechas se muestran en hora de Lima.

Cada fila dice en palabras qué se hizo (por ejemplo, **Registró una entrada de stock**) y sobre qué (por ejemplo, **Insumo · Cipermax 25 EC**). Si el registro ya no existe, se muestra su tipo y un ID corto.

### 11.2 Ver el detalle de un evento

1. Hacer clic en el texto de la columna **Acción**.
2. El panel lateral muestra los datos del evento, con el código técnico de la acción y el ID completo, y la tabla **Valor anterior y nuevo** (campo, valor anterior, valor nuevo y tipo de cambio).

### 11.3 Exportar a CSV

1. Aplicar los filtros con **Buscar**.
2. Hacer clic en **Exportar CSV**. El archivo incluye los eventos que cumplen los filtros aplicados.

Si el resultado supera 50 000 eventos, el sistema no exporta y pide acotar los filtros (por ejemplo, el rango de fechas).

---

## 12. Limitaciones conocidas

- **Expediente del cliente:** la numeración (**Último informe**, **Último reporte**, **Último servicio**) aún no se carga por completo desde los datos reales.
- **Vencimiento del certificado:** la alerta de vencimiento dentro del expediente y la columna **Último servicio** de la cartera aún no reciben datos reales. Para seguir los vencimientos, usar el Panel de control (alertas y pestañas Estadísticas y Resumen de clientes).
- **Contorno del plano:** el contorno del terreno solo se puede dibujar al crear el plano; hoy no se puede editar después.
- **Datos de GAFER:** las estadísticas, alertas y el Mapa Murino dependen de que existan visitas e inspecciones registradas desde la app. Sin esos datos, las pantallas aparecen vacías.

---

## 13. Preguntas frecuentes y solución de problemas

**«Credenciales inválidas» al ingresar.**
Revisar el usuario y la contraseña. Si persiste, otro Administrador puede asignar una contraseña nueva en Mantenimiento → Personal.

**«El usuario se encuentra inactivo».**
La persona está desactivada en Mantenimiento → Personal. Un Administrador debe hacer clic en **Activar**.

**«El Técnico Operador trabaja solo desde la aplicación Android…».**
La cuenta es de técnico. Ingresar desde la app o usar una cuenta de Administrador o Supervisor.

**«Su sesión venció. Ingrese nuevamente.»**
Volver a ingresar con usuario y contraseña.

**«Su usuario fue desactivado…» o «Su acceso fue actualizado…» al volver al ingreso.**
Un Administrador desactivó a la persona, o le cambió el cargo o la contraseña. En el segundo caso basta con ingresar de nuevo, con la contraseña nueva si la cambiaron.

**«No se pudo conectar con el servidor. Revise su conexión e intente de nuevo.»**
Verificar la conexión a internet y usar el botón **Reintentar** de la pantalla.

**«Hay N campos por corregir. Están marcados abajo.»**
Revisar los campos marcados en rojo; cada uno indica qué falta (por ejemplo, «Campo obligatorio.»).

**«La operación entra en conflicto con datos ya registrados.»** o un mensaje de dato repetido.
El RUC, el código corto, el nombre de la sede, el registro DIGESA, el código interno del equipo, el DNI o el usuario ya existen. Usar un valor distinto.

**El botón Aprobar documento está desactivado.**
Faltan fotos o firmas por llegar al servidor. Esperar a que la app las suba; la sección **Fotos y firmas** muestra cuántas faltan.

**No aparece el botón Reabrir para modificar.**
Solo se ofrece en documentos **Aprobado** o **Enviado** y cuando el PDF no se está generando. Esperar a que termine la generación.

**El PDF muestra estado de error.**
Hacer clic en **Generar PDF** para reintentar.

**No se puede asignar un equipo al servicio.**
El equipo está **Fuera de servicio**. Cambiar su estado en Mantenimiento → Equipos.

**Un servicio no aparece al programar una visita.**
Solo se listan servicios activos que no estén concluidos ni cancelados, de sedes y clientes activos.

**«El PDF pesa más de 10 MB. Cargue uno más liviano.»** o **«La imagen pesa más de 1 MB…»**.
Reducir el tamaño del archivo antes de cargarlo.

**«La exportación tiene N eventos y el máximo es 50000…»**
Acotar los filtros de Auditoría (por ejemplo, el rango de fechas) y exportar de nuevo.

**«No tiene permiso para realizar esta acción.»**
La operación no corresponde al rol con el que se ingresó. Verificar que se ingresó con la cuenta de Administrador.
