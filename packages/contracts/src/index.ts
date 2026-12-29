/**
 * @gafer/contracts — esquemas zod y tipos compartidos por web, servidor y app.
 *
 * Convención de versionado (compatible hacia atrás):
 * - Modelos de dominio (cliente, proyecto, servicio, catalogos, visita, inspeccion, documento):
 *   solo se agregan campos opcionales. Los objetos no son estrictos, así que un consumidor
 *   antiguo ignora los campos nuevos que envíe un servidor más reciente.
 * - Contratos de red con clientes instalados (la app en campo) van en un archivo con versión
 *   en el nombre, como `sync.v1.ts`. Un cambio incompatible crea `sync.v2.ts` junto al anterior,
 *   sin tocar el vigente, hasta que ninguna app lo use.
 * - Un campo obligatorio nuevo, quitar o renombrar un campo, o restringir un valor ya aceptado
 *   cuenta como cambio incompatible.
 */
export * from './comun';
export * from './cliente';
export * from './proyecto';
export * from './servicio';
export * from './estado-trabajo';
export * from './catalogos';
export * from './proveedor';
export * from './unidades';
export * from './almacenamiento';
export * from './estacion';
export * from './visita';
export * from './visita-programacion';
export * from './inspeccion';
export * from './correccion';
export * from './documento';
export * from './sync.v1';
export * from './auth';
export * from './auditoria';
export * from './drt';
export * from './mapa';
export * from './estadisticas';
export * from './estadisticas-drt';
export * from './estadisticas-operacion';
export * from './expediente';
export * from './inventario';
export * from './reporte-roedores';
export * from './alertas';
export * from './certificado';
export * from './contenido-informe';
export * from './contenido-reporte';
export * from './edicion-contenido-informe';
export * from './seleccion-pdf-informe';
export * from './formulario-configurable';
export * from './errores-operacion';
export * from './mapa-calor';
