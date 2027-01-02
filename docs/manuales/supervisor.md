# Manual de usuario: rol Supervisor

Este manual describe lo que el **Supervisor** puede hacer en el sistema web de GAFER (backoffice). Está pensado para personas sin conocimientos técnicos. Los nombres de botones, menús y campos aparecen en **negrita** tal como se ven en pantalla.

## Contenido

1. [Propósito del rol](#1-propósito-del-rol)
2. [Ingreso al sistema](#2-ingreso-al-sistema)
3. [Menú lateral](#3-menú-lateral)
4. [Documentos: revisión y aprobación](#4-documentos-revisión-y-aprobación)
5. [Programación de visitas](#5-programación-de-visitas)
6. [Mapa Murino](#6-mapa-murino)
7. [Panel de control](#7-panel-de-control)
8. [Clientes (consulta)](#8-clientes-consulta)
9. [Inventario (consulta)](#9-inventario-consulta)
10. [Mantenimiento](#10-mantenimiento)
11. [Lo que el Supervisor no puede hacer](#11-lo-que-el-supervisor-no-puede-hacer)
12. [Limitaciones conocidas](#12-limitaciones-conocidas)
13. [Preguntas frecuentes y mensajes de error](#13-preguntas-frecuentes-y-mensajes-de-error)

---

## 1. Propósito del rol

El Supervisor controla la calidad de lo que se trabaja en campo y organiza la agenda de los técnicos. En el día a día:

- Revisa los documentos que envían los técnicos desde la app Android y los **aprueba** o los **observa** (los devuelve para corregir).
- Marca como enviados al cliente los documentos aprobados.
- Programa, reprograma y cancela visitas, y asigna el técnico titular.
- Gestiona los planos del Mapa Murino y genera el Reporte de Inspección de Roedores.
- Consulta el panel de control, la cartera de clientes y el inventario.
- Mantiene los catálogos de texto que usan los formularios.

El Supervisor trabaja solo desde la web. Los técnicos operadores trabajan desde la app Android y no entran a la web.

---

## 2. Ingreso al sistema

Para ingresar:

1. Abrir la dirección web del sistema en el navegador.
2. En la pantalla **Ingreso al sistema**, escribir el **Usuario** y la **Contraseña**.
3. Pulsar **Ingresar**. El botón se activa solo cuando ambos campos tienen contenido.

Al ingresar se abre el **Panel de control**. El nombre de usuario y el rol (**Supervisor**) aparecen en la parte inferior del menú lateral.

Para salir, pulsar **Cerrar sesión** en la parte inferior del menú lateral.

Notas:

- Cada pestaña del navegador tiene su propia sesión. Si se cierra la pestaña, hay que volver a ingresar.
- La sesión dura 8 horas. Al vencer, el sistema regresa a la pantalla de ingreso y muestra **Su sesión venció. Ingrese nuevamente.**
- Si el Administrador desactiva la cuenta, o cambia el cargo o la contraseña, la sesión termina en la siguiente acción y la pantalla de ingreso muestra el motivo.
- El botón con el ícono de tema (sol/luna) cambia entre modo claro y modo oscuro. Está disponible también en la pantalla de ingreso.

---

## 3. Menú lateral

El menú lateral muestra las siguientes opciones para el Supervisor:

| Opción | Para qué sirve |
|---|---|
| **Panel de control** | Alertas, servicios del día, documentos pendientes y estadísticas. |
| **Programación** | Agenda de visitas: programar, reprogramar, cambiar titular y cancelar. |
| **Clientes** | Consulta de la cartera de clientes y de su expediente. |
| **Documentos** | Bandeja de aprobación de documentos. |
| **Mapa Murino** | Planos, estaciones, historial por visita y reporte de roedores. |
| **Mantenimiento** | Catálogos de texto (edición) y Empresa y firma (solo lectura). |
| **Inventario** | Stock de insumos y alertas (solo consulta). |

La opción **Auditoría** no aparece para el Supervisor: es exclusiva del Administrador.

Elegir en el menú la sección en la que ya se está vuelve a su lista (por ejemplo, desde un expediente o desde un formulario de Mantenimiento). Si hay datos sin guardar en un formulario, una corrección de informe, una programación o un texto de catálogo, el sistema pregunta antes de salir por el menú, con un botón de volver o con **Cerrar sesión**: **Seguir editando** o **Descartar cambios**. Al cerrar o recargar la pestaña, el aviso es el del navegador.

Para ganar espacio en pantalla, pulsar **Ocultar menú** (« ). Para volver a verlo, pulsar **Mostrar menú** ( »). El sistema recuerda esta preferencia para cada usuario.

En pantallas angostas (celular), el menú es una barra con el nombre de la sección. El botón **Abrir menú** muestra las opciones, la cuenta, el tema y **Cerrar sesión**; se cierra al elegir, con Escape o al tocar fuera.

---

## 4. Documentos: revisión y aprobación

### 4.1 Estados de un documento

| Estado | Significado |
|---|---|
| **Borrador** / **Cerrado** | El técnico todavía no lo envía a revisión. |
| **En revisión** | Espera la decisión del Supervisor o del Administrador. |
| **Observado** | Se devolvió al técnico para que lo corrija. Si no lo hace, un informe se puede corregir y aprobar en la web (ver 4.4). |
| **Aprobado** | Revisado y conforme. Se genera su PDF. |
| **Enviado** | El PDF ya se entregó al cliente. Es el estado final. |

### 4.2 Bandeja de aprobación

Para consultar los documentos:

1. Pulsar **Documentos** en el menú lateral. Se abre la **Bandeja de aprobación**. En la cabecera se indica cuántos documentos están pendientes.
2. Usar los filtros **Todos**, **En revisión**, **Observado**, **Aprobado** o **Enviado** para acotar la lista.
3. Pulsar una fila para abrir el detalle del documento.

Para volver a la lista desde un documento, pulsar **← Bandeja de documentos**.

Los documentos **En revisión** y **Observado** aún no tienen número: en la lista y en el detalle se muestran como **Sin número (se asigna al aprobar)**. El número correlativo se asigna al aprobar (ver 4.3). Para encontrarlos con el buscador, escribir el cliente, la sede o «sin número».

El detalle muestra:

- **Datos del documento**: Cliente, Sede, Tipo y Fecha.
- **Historial**: cada cambio de estado con usuario, rol, fecha y motivo.
- **Última observación**, si el documento fue observado alguna vez.
- **Fotos y firmas**: cada evidencia de la inspección, marcada como **Pendiente** o **Recibida**.
- **PDF del informe** y, si existen, **Versiones anteriores del PDF**.

### 4.3 Aprobar un documento

Para aprobar un documento:

1. Abrir un documento en estado **En revisión** (o un informe **Observado** ya corregido).
2. Verificar en **Fotos y firmas** que todas las evidencias figuren como **Recibida**.
3. Pulsar **Aprobar documento**.
4. Opcionalmente, escribir una nota en **Motivo (opcional)**; queda en el historial.
5. Pulsar **Confirmar aprobación**. Aparece el aviso **Documento aprobado.**

Al aprobar, el sistema asigna el número correlativo del cliente para ese tipo de documento (por ejemplo, `INFORME-KAPPA-014-2026`) y empieza a generar el PDF automáticamente con ese número. Los informes y los reportes de cada cliente tienen su propia numeración, en el orden en que se aprueban. Una aprobación que no se completa (por ejemplo, por fotos o firmas pendientes) no consume número.

**Datos oficiales de GAFER.** Si al aprobar o emitir un certificado aparece «Actualice la configuración del sistema…», faltan datos en **Mantenimiento → Empresa y firma** o tienen valores de demostración. El mensaje dice cuáles; pedir al Administrador que los complete.

**Bloqueo por fotos o firmas pendientes.** Si alguna foto o firma aún no llega al servidor, el botón **Aprobar documento** aparece desactivado con la nota **Se podrá aprobar cuando lleguen todas las fotos y firmas.** La app del técnico sube las evidencias cuando tiene conexión. Hay que esperar y volver a abrir el documento más tarde. Este bloqueo existe porque el PDF aprobado no se puede modificar después.

### 4.4 Observar un documento (devolverlo al técnico)

Para observar un documento:

1. Abrir un documento en estado **En revisión**.
2. Pulsar **Observar documento**.
3. En **Motivo de la observación**, describir qué debe corregir el técnico. El motivo es obligatorio, con un mínimo de 10 y un máximo de 500 caracteres.
4. Pulsar **Confirmar observación**. Para desistir, pulsar **Volver**.

El documento pasa a **Observado** y el técnico ve el motivo en la app. Cuando el técnico lo corrige y lo cierra de nuevo, el documento vuelve a la bandeja como **En revisión**.

Si el técnico no lo corrige, el Supervisor puede hacerlo: abrir el documento **Observado**, corregir el contenido (sección 4.8) y pulsar **Aprobar documento** (o **Volver a aprobar**, si el informe ya tenía número). El informe recibe su número en ese momento, la inspección queda cerrada y el técnico ya no puede corregirla desde la app. Esto vale solo para informes: un reporte observado se regenera o se anula.

### 4.5 Marcar como enviado al cliente

Esta acción solo aparece cuando el documento está **Aprobado** y su PDF figura como **Generado**.

Para marcar un documento como enviado:

1. Entregar al cliente el PDF por el medio habitual (el sistema no lo envía por correo).
2. Abrir el documento y pulsar **Marcar como enviado**.
3. Leer la confirmación y pulsar **Confirmar envío**. Para desistir, pulsar **Volver**.

El documento queda como **Enviado**. Esta acción **no se puede deshacer**.

### 4.6 Descargar el PDF

En la sección **PDF del informe** se ve el estado del PDF: **Sin generar**, **Pendiente**, **Generando**, **Generado** o **Con error**.

- Para descargarlo, pulsar **Descargar PDF** (solo cuando está **Generado**). El archivo se guarda con el código del documento.
- Mientras se prepara, aparece **El PDF se está preparando. Esta pantalla se actualiza sola.**
- Si figura **Con error** o **Sin generar**, pulsar **Generar PDF** para volver a intentarlo.

Los documentos que no están aprobados muestran **Se genera cuando el documento está aprobado.**

### 4.7 Descargar versiones anteriores del PDF

Cuando el Administrador reabre un documento aprobado, el PDF anterior se conserva como versión anterior. La sección **Versiones anteriores del PDF** muestra cada versión con su fecha de emisión, quién la aprobó, quién la reabrió, el motivo y su huella SHA-256.

Para descargar una versión anterior, pulsar **Descargar** en la versión que corresponda. El archivo se guarda como `<código>-v<número>.pdf`.

### 4.8 Corregir el contenido del informe antes de aprobarlo

Mientras un informe está **Cerrado**, **En revisión** u **Observado** (también después de que el Administrador lo reabre), el Administrador y el Supervisor pueden complementar o corregir lo registrado en campo:

1. Abrir el documento y, en **Contenido del informe**, pulsar **Editar contenido**.
2. Corregir lo necesario: áreas atendidas, diagnóstico (estado general, nivel de infestación, hallazgos y detalle), insumos aplicados (producto autorizado del servicio, lote, vencimiento, cantidad, concentración, dosis y zonas), equipos asignados al servicio, método de aplicación, condiciones ambientales, acciones correctivas, observaciones, recomendaciones y personal (del personal activo). En las listas se escribe un elemento por línea.
3. Pulsar **Guardar correcciones** y confirmar con su contraseña de Supervisor. Para desistir, pulsar **Cancelar**.

En la sección **3. Productos utilizados** el PDF dice **Sin aplicación de productos en esta visita.** solo si el técnico lo declaró al cerrar. Si no hay insumos y tampoco esa declaración, dice **Sin información registrada**: conviene confirmar con el técnico y agregar los insumos antes de aprobar.

Tras 5 contraseñas incorrectas seguidas, la confirmación se bloquea 15 minutos (aparece **Demasiadas confirmaciones de contraseña incorrectas. Vuelva a intentar en N minutos.**). El bloqueo no afecta el inicio de sesión, y cada intento fallido queda en la auditoría.

Se aplican las mismas reglas que en la app (por ejemplo, temperatura entre -20 y 60 °C, lote y zonas obligatorios y cantidad mayor a 0). Las firmas, los datos de conformidad del cliente y las fotos no se corrigen.

Lo registrado por el técnico y los catálogos no se modifican: la corrección se guarda aparte y el PDF la imprime al aprobar el informe. Cada campo cambiado queda en la auditoría con quién lo cambió, cuándo, el valor anterior y el nuevo (y, tras una reapertura, quién la autorizó). La sección **Correcciones del contenido** del documento lista esos cambios.

Si otra persona guardó correcciones mientras usted editaba, aparece **Otra persona guardó cambios en el contenido mientras usted editaba. Recargue el informe y vuelva a aplicar sus correcciones.**: lo escrito no se pierde de la pantalla, pero hay que recargar el documento. Un informe **Aprobado** o **Enviado** ya no se corrige así: el Administrador debe reabrirlo primero.

### 4.9 Elegir los anexos y las fotografías del PDF

En los mismos estados (**Cerrado**, **En revisión** u **Observado**), el Administrador y el Supervisor eligen qué lleva el PDF del informe:

1. Abrir el documento y, en **Anexos y fotografías del PDF**, pulsar **Elegir anexos y fotografías**.
2. En **Anexos de los productos**, marcar o desmarcar la ficha técnica, la hoja de seguridad (MSDS) y la resolución de cada insumo consumido. Solo aparecen los documentos que el insumo tiene en la biblioteca.
3. En **Fotografías del PDF**, quitar o agregar fotos (hasta 20; el PDF las imprime 4 por hoja) y ordenarlas con las flechas de cada foto; el ícono de papelera la quita del PDF y **+** la agrega. **Volver al orden de captura** deshace la elección.
4. Pulsar **Guardar selección**. Para desistir, pulsar **Cancelar**.

Si no se elige nada, el PDF lleva todos los anexos disponibles y las primeras 20 fotos por orden de captura. El panel fotográfico del PDF indica de dónde salen las fotos, y el índice de anexos marca como **No incluido** lo que se quitó. Cada foto lleva su número, fecha, hora y el logo de GAFER; el encabezado de cada hoja lleva el nombre y el CIP del Director Técnico.

Cada cambio queda en la auditoría (quién, cuándo, lo anterior y lo nuevo) y se lista en **Cambios registrados**. Si otra persona guardó mientras usted elegía, aparece un aviso y hay que recargar el documento. Un informe **Aprobado** o **Enviado** solo se cambia después de reabrirlo.

### 4.10 Emitir el certificado de saneamiento

Con el informe **Aprobado**, si su servicio requiere certificado, pulsar **Emitir certificado** en la barra de acciones:

1. Revisar la **Fecha de emisión** y la **Fecha de vencimiento**. Llegan sugeridas (hoy y hoy más la vigencia en días del servicio contratado) y se pueden cambiar.
2. Pulsar **Confirmar emisión**.

El vencimiento debe ser posterior a la emisión, y la emisión no puede ser anterior a la fecha del servicio. El número del certificado lo asigna el sistema (serie única). Las fechas ingresadas se imprimen en el PDF del certificado, quedan en la auditoría y son las que usan la alerta de **Certificados vencidos o por vencer** y el próximo vencimiento del cliente. Los certificados emitidos antes conservan sus fechas.

### 4.11 Contenido y vista previa del reporte de roedores

El reporte se abre en **Contenido**, con los mismos bloques que un informe: datos de la visita, estaciones y estadísticas por plano, insumos, observaciones, personal y fotos. El mapa y los gráficos se ven en la pestaña **Vista previa PDF (borrador)**, sobre el contenido.

Un **Reporte de Inspección de Roedores** **En revisión** u **Observado** todavía no tiene PDF final. Para revisar el mapa, la tabla de calor y los gráficos antes de aprobarlo:

1. Abrir el reporte, elegir **Vista previa PDF (borrador)** y pulsar **Ver vista previa (borrador)**.
2. Esperar el mensaje **Preparando la vista previa…**. Al terminar, el borrador se muestra en el visor y se puede **Abrir en pestaña nueva**.
3. **Actualizar vista previa** pide un borrador nuevo y reemplaza al anterior.

El borrador lleva la marca de agua **BORRADOR** en cada hoja, figura **Sin número** y **Pendiente de aprobación**, y no es válido como documento final. No cambia el documento: el número, la aprobación y el PDF final se asignan al aprobar. Si el documento cambia (por ejemplo, se observa o se aprueba), el borrador anterior deja de estar disponible y se borra; los borradores también se borran a las 24 horas. Si el servicio de PDF no responde en 2 minutos, aparece **No se pudo generar la vista previa: el servicio de PDF no respondió. Intente de nuevo.** y el botón **Intentar de nuevo**. Los informes no tienen vista previa: su contenido se revisa y corrige en la misma pantalla (sección 4.8).

### 4.12 Corregir el reporte de roedores antes de aprobarlo

Un **Reporte de Inspección de Roedores** **En revisión** u **Observado** muestra el recuadro **Corregir el reporte**:

- **Corregir observaciones, personal e insumos:** abre el informe de la misma visita directamente en **Editar contenido** (sección 4.8). Las observaciones, recomendaciones, el personal, los insumos declarados, las horas y los técnicos del reporte salen de ese informe; la corrección se ve en la siguiente vista previa. Si el informe ya está aprobado, aparece **El informe de la visita ya está aprobado: para corregirlo, el Administrador debe reabrirlo.** y el botón para verlo.
- **Actualizar estaciones y mapa:** si se corrigieron estaciones en el **Mapa Murino** después de generar el reporte, vuelve a tomar el mapa actual de esa visita en el **mismo** reporte. Pide confirmación; no anula el reporte ni crea otro, y el número se asigna al aprobar. Los datos anteriores se conservan, la actualización queda en el historial (**Reporte regenerado con los datos actuales del mapa murino**) y la vista previa se actualiza sola. Un reporte **Observado** vuelve a **En revisión**. Un reporte aprobado no se actualiza: el Administrador debe reabrirlo primero.

---

## 5. Programación de visitas

Lo que se programa aquí aparece en la agenda de la app Android de los técnicos.

### 5.1 Consultar la agenda

1. Pulsar **Programación** en el menú lateral.
2. En **Ver agenda del**, elegir la fecha. Por defecto se muestra el día de hoy.

Cada visita muestra la hora, el cliente y la sede, el servicio, el estado (**Pendiente**, **En curso** o **En revisión**) y el técnico titular (o **Sin titular · cualquier técnico**).

### 5.2 Programar una visita

1. En el bloque **Programar visita**, elegir el **Cliente** (solo aparecen clientes activos).
2. Elegir la **Sede** (solo sedes activas).
3. Elegir el **Servicio**. Solo aparecen servicios activos que no estén concluidos ni cancelados.
4. Indicar la **Fecha** (no se admiten fechas pasadas) y la **Hora**.
5. Opcionalmente, elegir el **Técnico titular (opcional)**. El titular solo ordena su agenda: cualquier técnico activo puede atender la visita.
6. Opcionalmente, escribir **Observaciones previas (opcional)** (hasta 1000 caracteres), por ejemplo indicaciones de ingreso o equipo de protección.
7. Pulsar **Programar visita**.

Aparece el aviso **Visita programada: …** y la agenda salta a la fecha de la visita.

### 5.3 Reprogramar o cambiar el técnico titular

1. En la agenda, pulsar **Editar** en la visita.
2. Cambiar **Nueva fecha**, **Nueva hora** o **Técnico titular**. Para quitar el titular, elegir **Sin titular**.
3. Pulsar **Guardar cambios**. Para salir sin guardar, pulsar **Cerrar**.

Una visita vencida puede cambiar de titular sin moverla de fecha; si se le asigna una fecha nueva, esta debe ser de hoy en adelante.

### 5.4 Cancelar una visita

1. Pulsar **Cancelar visita** en la visita.
2. Confirmar con **Sí, cancelar visita**. Para desistir, pulsar **No, volver**.

El técnico deja de ver la visita en su agenda.

Una visita con la nota **Con inspección iniciada: no se puede cambiar** ya no admite edición ni cancelación.

---

## 6. Mapa Murino

El Mapa Murino muestra, por sede, los planos del programa de control de roedores y cómo quedaron las estaciones en cada visita. Cada sede puede tener hasta 20 planos.

### 6.1 Elegir cliente, sede y plano

1. Pulsar **Mapa Murino** en el menú lateral.
2. Se abre la primera sede que tiene un plano con estaciones. Para ver otra, elegir el **Cliente** y la **Sede** en los selectores superiores.
3. Elegir el plano en las pestañas de planos. A la derecha se indica cuántos planos tiene la sede (por ejemplo, **3/20 planos**).

También se llega al Mapa Murino desde una alerta de estación en aura roja del Panel de control (**Ver mapa →**) o con **Abrir Mapa Murino** en el expediente de un cliente.

### 6.2 Crear un plano

1. Pulsar **+ Plano** (o **Nuevo plano** si la sede todavía no tiene planos).
2. Escribir el **Nombre del plano**.
3. Opcionalmente, marcar el contorno del local haciendo clic punto por punto en el lienzo, y volver a hacer clic en el primer punto para cerrarlo. Los botones **Deshacer punto**, **Reabrir terreno** y **Limpiar** permiten corregir el trazo.
4. Pulsar **Crear plano**. Para desistir, pulsar **Cancelar**.

Las estaciones no se ubican al crear el plano: las registra el técnico desde la app en cada visita.

### 6.3 Consultar las visitas de un plano

Si el plano ya tiene visitas, se muestra la última. Para recorrer las anteriores, usar los botones **◀** y **▶** o la barra deslizante. Se indica **Visita N de M** y la fecha. La primera visita se marca como **Instalación: sin evaluación de consumo**, y la más reciente como **Última visita**.

Para interpretar el mapa:

- **Ícono**: estado en esa visita (verde sin consumo, rojo con consumo).
- **Aura**: tendencia de las últimas 4 inspecciones; sube o baja un nivel por visita y se cuenta desde la visita siguiente a la instalación.
- En azul punteado, una **flecha** indica desde dónde se reubicó una estación y un **anillo** marca las instaladas en esa visita.

Debajo del mapa hay un resumen con el total de **Estaciones**, **Círculos · cebo raticida**, **Cuadrados · otra trampa**, **Ícono verde / rojo**, **Período de la data** y el conteo por aura.

### 6.4 Ver el historial de una estación

1. Pulsar una estación en el mapa o en la cuadrícula de estaciones bajo el resumen.
2. Se abre un panel con el número y tipo de estación, su aura, su ícono y las **Últimas inspecciones** (hasta 3): fecha, consumo, tipo de cebo, gramos, lote, reposición, estado físico y observaciones.
3. Pulsar **✕** para cerrar el panel.

El historial es solo de consulta; las inspecciones se registran desde la app Android.

### 6.5 Subir o reemplazar la imagen del plano

Se puede usar como fondo un plano dibujado (exportado como imagen) o una captura satelital.

1. Con el plano elegido, pulsar **Subir imagen del plano** (o **Reemplazar imagen del plano** si ya tiene una).
2. Elegir un archivo **PNG o JPEG, hasta 10 MB**.

Reemplazar la imagen no borra la anterior: las visitas pasadas se siguen viendo con la imagen que tenían en su día.

### 6.6 Ubicar estaciones sobre la imagen

Esta opción aparece solo si el plano tiene imagen y se está viendo la **Última visita**.

1. Pulsar **Ubicar estaciones en la imagen**.
2. Para mover una estación, arrastrarla a su nueva posición.
3. Para ubicar una estación que falta, elegirla en la lista **Sin ubicar en la imagen** y hacer clic en la imagen donde está.
4. Al terminar, pulsar **Terminar de ubicar**.

Cada cambio se guarda al soltar la estación o al hacer clic en la imagen.

### 6.7 Generar el Reporte de Inspección de Roedores

1. Elegir el **Cliente** y la **Sede**.
2. Pulsar **Generar reporte de roedores**.
3. Aparece el aviso **Reporte de la visita del <fecha> creado y enviado a revisión. Recibirá su número y su PDF al aprobarlo.**

El reporte toma la última visita registrada de la sede y queda **En revisión** en **Documentos**, donde se aprueba como cualquier otro documento (ver la sección 4.3).

Cada visita tiene un solo reporte vigente. Si ya existe, el sistema lo avisa y ofrece **Abrir el reporte**. Para generar otro de la misma visita, primero hay que observar y anular el anterior; si solo cambió el mapa, conviene regenerarlo (sección 4.12).

Si la sede todavía no tiene visitas con estaciones registradas, el sistema muestra un mensaje y no crea el reporte.

El PDF del reporte tiene estas secciones: datos de la inspección, Mapa Murino Dinámico (cada plano en su propia hoja, en A4 horizontal o en A3 si el plano tiene más de 50 estaciones), insumos utilizados, personal, historial de consumos (tabla de colores por visita), tabla resumen por estación, estadísticas para el cliente, observaciones y recomendaciones, hasta 12 fotografías y el cierre con la firma del técnico y del Director Técnico.

- El mapa y las estadísticas se calculan al generar el reporte y quedan fijos: lo que se revisa es lo que se emite al aprobar. Si corrige el mapa antes de aprobar, regenere el reporte (sección 4.12).
- Los técnicos, la hora, las condiciones, las observaciones, las fotos y la firma del técnico salen de la inspección de esa visita, con las correcciones hechas en su informe.
- **Porcentaje de consumo:** si el reporte abarca varios planos, reparte las estaciones con consumo por zona (plano). Si abarca uno solo, muestra qué parte del consumo corresponde a cada estación, con el consumo registrado entre paréntesis.
- **Acciones correctivas pendientes del cliente:** son las recomendaciones de la visita que ya se habían dado en visitas anteriores del mismo servicio. Se listan con la fecha en que se dieron por primera vez. No aparecen las que ya se marcaron como cumplidas en **Recomendaciones y cumplimiento** del expediente del cliente.

---

## 7. Panel de control

Es la pantalla inicial. En la cabecera se muestra la fecha y el botón **Exportar alertas**, que descarga las alertas activas en un archivo CSV (se desactiva si no hay alertas).

El panel tiene cinco pestañas.

### 7.1 Hoy

- **Alertas activas**: tarjetas por categoría con su cantidad:
  - **Estaciones en aura roja**
  - **Certificados vencidos o por vencer**
  - **Insumos con stock bajo**
  - **Equipos con mantenimiento programado** (solo lectura: el catálogo de equipos lo abre el Administrador)
  - **Documentos en revisión +48 h**
  - **Consumos sin descontar**
  - **Clientes sin servicio 90+ días**

  Para ver el detalle, pulsar una tarjeta; para cerrarlo, pulsar **Ocultar**. Cada alerta lleva a su destino: **Abrir documento →**, **Ver mapa →**, **Ver cliente →** o **Ver inventario →**.
- **Servicios de hoy**: visitas del día con hora, cliente, sede, servicio, técnico y estado, y el conteo de completados.
- **Documentos pendientes**: documentos **En revisión** y **Observado**. Mientras un documento no tiene número se muestra su tipo (Informe, Reporte o Certificado). Para abrir uno, pulsar su fila.

### 7.2 Estadísticas

Gráficos de **Servicios ejecutados vs. programados** (filtros de **Período**, **Técnico**, **Cliente** y **Tipo de servicio**), **Servicios por tipo** (período: **Mes actual**, **Trimestre actual**, **Año actual** o los últimos 3, 6 o 12 meses; **Cliente** y **Técnico**), **Servicios por técnico**, **Clientes sin servicio en 90+ días** (filtro por **Tipo de servicio**), **Vencimientos de certificados** (vencidos, en 30, 60 y 90 días; filtro por **Tipo de servicio**), **Consumo mensual de insumos** (filtros de **Insumo**, período, **Cliente**, **Técnico** y **Tipo de servicio**) y **Estaciones con aura roja** (filtros por **Cliente** y **Sede**).

### 7.3 DRT

Gráficos de desratización: **Situación actual**, **Últimas 5 inspecciones**, **Resumen mensual**, **Consumo mensual de cebo** y **Estaciones por área**. Se pueden filtrar por **Cliente**, **Sede**, **Área** y período (**Desde** / **Hasta**). Para volver a los valores iniciales, pulsar **Limpiar filtros**.

### 7.4 Resumen de clientes

Tabla de clientes activos con **Último servicio**, **Próxima visita**, **Próximo vencimiento**, **Consumos recientes** (los insumos más usados en el período, en su unidad) y **Cumplimiento** del período elegido (**Desde** / **Hasta**). Con **Tipo de servicio** solo muestra los clientes que tienen contratado ese servicio y sus datos de ese servicio.

### 7.5 Control de actividades

Tabla por técnico con **Visitas programadas**, **Visitas ejecutadas**, **Cumplimiento**, **Inspecciones cerradas** e **Inspecciones abiertas**. Se puede filtrar por **Técnico**, **Cliente**, **Sede** (las sedes del cliente elegido), **Tipo de servicio** y período. Para volver a los valores iniciales, pulsar **Limpiar filtros**.

Si la fecha **Hasta** es anterior a **Desde**, se muestra **Indique un período válido: la fecha final no puede ser anterior a la inicial.**

---

## 8. Clientes (consulta)

El Supervisor consulta la cartera, pero no crea ni modifica clientes, sedes ni servicios.

Para consultar un cliente:

1. Pulsar **Clientes** en el menú lateral. Se abre la **Cartera de clientes**.
2. Buscar por razón social, código o RUC en el buscador. Para ordenar, pulsar los encabezados **Cliente** o **Vencimiento**.
3. Pulsar un cliente para abrir su expediente.

El expediente muestra la **Ficha del cliente**, la numeración del último informe y reporte, las **Sedes activas** (con sus servicios y estado de trabajo) y, si contrata desratización, el panel **Programa de control de roedores** con el botón **Abrir Mapa Murino**.

Para volver a la lista, pulsar **← Volver a la cartera**.

---

## 9. Inventario (consulta)

Para consultar el inventario:

1. Pulsar **Inventario** en el menú lateral.
2. Revisar los avisos superiores: insumos en o por debajo del umbral mínimo, y **Consumos sin descontar por la unidad registrada (pendientes de ajuste)**.
3. Revisar la tabla: **Producto**, **Cantidad disponible**, **Umbral mínimo**, **Estado** (**Ok**, **Reponer** o **Stock insuficiente**, cuando se usó más de lo registrado como recibido) y **Último movimiento**.
4. Para ver solo lo que hay que reponer, marcar **Solo stock bajo**.

El stock se descuenta automáticamente al cerrar cada servicio en la app. Las entradas de stock y los umbrales los registra el Administrador.

---

## 10. Mantenimiento

El Supervisor ve dos secciones: **Catálogos de texto** (se abre primero) y **Empresa y firma**.

### 10.1 Catálogos de texto

Son las listas de textos que usan los formularios: **Tipos de hallazgo**, **Acciones correctivas**, **Observaciones técnicas**, **Recomendaciones al cliente** y **Giros de negocio**, entre otras. **Motivos de modificación** está reservado al Administrador y no aparece para el Supervisor.

Los catálogos aparecen en una lista a la izquierda, con la cantidad de textos de cada uno (en pantallas angostas, en el selector **Catálogo**). Se muestra uno a la vez.

- **Agregar un texto**: escribirlo en el campo junto a **Agregar**, arriba a la derecha de la tabla, y pulsar **Agregar** (o la tecla Enter). El campo con la lupa, a la izquierda, es para buscar.
- **Modificar un texto**: pulsar el ícono **Editar**, cambiar el texto y pulsar **Guardar** (o **Cancelar**).
- **Quitar un texto**: pulsar el ícono **Quitar** y confirmar.

Los cambios se aplican a los formularios desde ese momento y no alteran lo ya registrado en visitas y documentos. No se permiten textos vacíos ni repetidos.

Las opciones del formulario de campo (métodos de aplicación, estado general, niveles y tipos de infestación, causas de malas condiciones de una estación) también se editan aquí.

- **Servicios donde aparece** (solo en **Tipos de hallazgo** y **Acciones correctivas**): pulsar el ícono de enlace de la fila, marcar los tipos de servicio donde se ofrece y, en una acción correctiva, los hallazgos a los que responde, y pulsar **Guardar**. Sin nada marcado, se ofrece en todos los servicios. Cada fila muestra sus servicios (o **Todos los servicios**) y, en las acciones, **Responde a**.

### 10.2 Empresa y firma (solo lectura)

Muestra los datos de la **Firma estampada en los PDF**: nombre completo y N° de CIP del Director Técnico, **Resolución sanitaria de GAFER** y la firma gráfica. Solo el Administrador puede modificarla.

---

## 11. Lo que el Supervisor no puede hacer

Estas acciones están reservadas al **Administrador**:

- **Reabrir un documento aprobado o enviado** para modificarlo.
- Consultar o exportar la **Auditoría** (la opción no aparece en el menú).
- Crear, editar, activar o desactivar **clientes, sedes y servicios**, y cambiar el estado de trabajo de un servicio.
- Registrar **entradas de stock** y definir **umbrales mínimos** en el inventario.
- Gestionar **Insumos**, **Equipos** y **Personal** en Mantenimiento (usuarios, contraseñas, altas y bajas).
- Modificar **Empresa y firma** (datos de la empresa, licencia, firma del Director Técnico y resolución sanitaria).
- Editar el catálogo **Motivos de modificación**.
- Editar las **Etiquetas de códigos** (presentaciones de insumo, tipos de equipo y tipos de cebo) y sus opciones personalizadas, y los **Campos del formulario**.

Además, nadie puede hacer desde la web lo siguiente:

- Registrar inspecciones o estaciones: se hace solo desde la app Android.
- Volver atrás un documento **Enviado**.
- Cambiar o cancelar una visita cuya inspección ya se inició.

---

## 12. Limitaciones conocidas

- **No se envía el PDF por correo.** **Marcar como enviado** solo registra que el PDF ya se entregó al cliente por otro medio.
- **Aprobación bloqueada por evidencias.** Mientras la app no termine de subir las fotos y firmas, el documento no se puede aprobar.
- **Contorno del plano.** El contorno del terreno solo se dibuja al crear el plano. Una vez creado, el plano se muestra en solo lectura y no hay una opción para dibujar o corregir el contorno.
- **Ubicación de estaciones sobre la imagen.** Solo se hace sobre la última visita y requiere que el plano tenga imagen.
- **Reporte de roedores.** Siempre se genera con la última visita registrada de la sede; no se puede elegir otra visita desde la pantalla.
- **Expediente del cliente.** La numeración **Último informe** / **Último reporte** y la lista de estaciones en rojo del **Programa de control de roedores** pueden no reflejar los datos reales. Para información confiable, consultar **Documentos**, **Mapa Murino** y el **Panel de control**. El **Historial de servicios** y la **Carpeta de PDF** sí se cargan desde los datos reales.
- **Sesión por pestaña.** Al cerrar la pestaña se pierde la sesión; al abrir una pestaña nueva hay que volver a ingresar.
- **Quitar un texto de un catálogo** no pide confirmación.

---

## 13. Preguntas frecuentes y mensajes de error

**¿Por qué no puedo aprobar un documento?**
Si **Aprobar documento** está desactivado o aparece **No se puede aprobar el documento: … aún no llega al servidor (pendientes) …**, faltan fotos o firmas. Esperar a que la app del técnico las suba (necesita conexión) y volver a intentarlo.

**¿Por qué no veo el botón Marcar como enviado?**
El documento debe estar **Aprobado** y su PDF debe figurar como **Generado**. Si el PDF figura **Con error**, pulsar **Generar PDF**.

**Aprobé un documento con un error. ¿Cómo lo corrijo?**
El Supervisor no puede reabrir documentos aprobados. Pedirlo al Administrador, indicando el código del documento y el motivo (el Administrador lo elige del catálogo **Motivos de modificación** y puede agregar un detalle).

**Al observar aparece «Indique un motivo de al menos 10 caracteres.»**
Escribir un motivo más detallado. El técnico lo leerá para saber qué corregir.

**No aparece el botón «Ubicar estaciones en la imagen».**
Verificar que el plano tenga imagen y que se esté viendo la **Última visita**.

**Al generar el reporte de roedores aparece «La sede todavía no tiene visitas con estaciones registradas en su mapa murino».**
La sede aún no tiene visitas con estaciones. El técnico debe registrarlas desde la app antes de generar el reporte.

**Al generar el reporte de roedores aparece «Ya existe un reporte de roedores de la visita del …».**
La visita ya tiene un reporte vigente. Pulsar **Abrir el reporte** para revisarlo.

**Al subir la imagen del plano aparece «La imagen del plano debe ser PNG o JPEG.» o «La imagen del plano no puede superar 10 MB.»**
Exportar el plano en PNG o JPEG y reducir su tamaño antes de volver a subirlo.

**Al programar aparece «No se puede programar una visita en una fecha pasada.»**
Elegir la fecha de hoy o una posterior.

**Al editar una visita aparece «La visita ya tiene una inspección iniciada: no se puede reprogramar, cambiar ni cancelar.»**
El técnico ya comenzó la inspección. No es posible modificar esa visita.

**Al programar aparece «El servicio está dado de baja…», «La sede está dada de baja…» o «El cliente está dado de baja…»**
El servicio, la sede o el cliente está inactivo. Consultarlo con el Administrador.

**En Programación aparece «El técnico titular está inactivo.»**
Elegir otro técnico o dejar la visita **Sin titular**.

**«Su sesión venció. Ingrese nuevamente.»**
Volver a ingresar con usuario y contraseña.

**«Su usuario fue desactivado…» o «Su acceso fue actualizado…»**
El Administrador cambió la cuenta. Si fue desactivada, comunicarse con el Administrador; si no, ingresar de nuevo (con la contraseña nueva, si la cambió).

**«Credenciales inválidas»**
Revisar el usuario y la contraseña. Si el problema continúa, pedir al Administrador que verifique la cuenta.

**«El usuario se encuentra inactivo»**
La cuenta fue desactivada. Comunicarse con el Administrador.

**«No tiene permiso para ver …» o «No tiene permiso para realizar esta acción.»**
La acción está reservada al Administrador. Si es necesaria, solicitarla al Administrador.

**«No se pudo conectar con el servidor. Revise su conexión e intente de nuevo.»**
Verificar la conexión a internet y pulsar **Reintentar** cuando aparezca.

**«El servidor no pudo completar la operación. Intente de nuevo en unos minutos.»**
Esperar unos minutos y repetir la acción. Si el error persiste, avisar al Administrador.
