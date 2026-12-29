import 'reflect-metadata';
import { APP_GUARD, ModulesContainer } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../app.module';
import { AuthGuard } from './infrastructure/guards/auth.guard';
import { RolesGuard } from './infrastructure/guards/roles.guard';
import { enumerarRutas, RutaRegistrada } from '../../test/support/rutas';


/**
 * Matriz de roles esperada (Spec §12 y decisiones de GAF-93). A = Administrador, S = Supervisor, T = Técnico Operador.
 * Cambiar el rol de una ruta obliga a tocar esta tabla a propósito.
 */
const MATRIZ_ESPERADA: Array<[string, string]> = [
  ['POST /api/auth/login', 'público'],
  ['GET /api/health', 'público'],
  ['GET /api/auth/perfil', 'AST'],
  ['GET /api/auth/verificar-admin', 'A'],
  ['GET /api/auth/verificar-gestion', 'AS'],
  // Mantenimiento: clientes, proyectos y servicios (Supervisor y Técnico solo leen)
  ['POST /api/mantenimiento/clientes', 'A'],
  ['GET /api/mantenimiento/clientes', 'AST'],
  ['GET /api/mantenimiento/clientes/:id', 'AST'],
  ['PATCH /api/mantenimiento/clientes/:id', 'A'],
  ['PATCH /api/mantenimiento/clientes/:id/desactivar', 'A'],
  ['PATCH /api/mantenimiento/clientes/:id/activar', 'A'],
  ['POST /api/mantenimiento/proyectos', 'A'],
  ['GET /api/mantenimiento/proyectos/cliente/:clienteId', 'AST'],
  ['GET /api/mantenimiento/proyectos/:id', 'AST'],
  ['PATCH /api/mantenimiento/proyectos/:id', 'A'],
  ['PATCH /api/mantenimiento/proyectos/:id/desactivar', 'A'],
  ['PATCH /api/mantenimiento/proyectos/:id/activar', 'A'],
  ['POST /api/mantenimiento/servicios-contratados', 'A'],
  ['GET /api/mantenimiento/servicios-contratados/proyecto/:proyectoId', 'AST'],
  ['GET /api/mantenimiento/servicios-contratados/:id', 'AST'],
  ['PATCH /api/mantenimiento/servicios-contratados/:id', 'A'],
  ['PATCH /api/mantenimiento/servicios-contratados/:id/desactivar', 'A'],
  ['PATCH /api/mantenimiento/servicios-contratados/:id/activar', 'A'],
  ['PATCH /api/mantenimiento/servicios-contratados/:id/estado', 'A'],
  // Mantenimiento: insumos y equipos (el Técnico los lee para el formulario de campo; el Supervisor no)
  ['POST /api/mantenimiento/insumos', 'A'],
  ['GET /api/mantenimiento/insumos', 'AT'],
  ['GET /api/mantenimiento/insumos/:id', 'AT'],
  ['PATCH /api/mantenimiento/insumos/:id', 'A'],
  ['PATCH /api/mantenimiento/insumos/:id/desactivar', 'A'],
  ['PATCH /api/mantenimiento/insumos/:id/activar', 'A'],
  ['POST /api/mantenimiento/equipos', 'A'],
  ['GET /api/mantenimiento/equipos', 'AT'],
  ['GET /api/mantenimiento/equipos/:id', 'AT'],
  ['PATCH /api/mantenimiento/equipos/:id', 'A'],
  ['PATCH /api/mantenimiento/equipos/:id/estado', 'A'],
  ['GET /api/mantenimiento/proveedores', 'AT'],
  ['POST /api/mantenimiento/proveedores', 'A'],
  ['PATCH /api/mantenimiento/proveedores/:id', 'A'],
  // Mantenimiento: personal, almacenamiento, catálogos, configuración y auditoría
  ['POST /api/mantenimiento/personal', 'A'],
  ['GET /api/mantenimiento/personal', 'A'],
  ['GET /api/mantenimiento/personal/:id', 'A'],
  ['PATCH /api/mantenimiento/personal/:id', 'A'],
  ['PATCH /api/mantenimiento/personal/:id/desactivar', 'A'],
  ['PATCH /api/mantenimiento/personal/:id/activar', 'A'],
  ['PATCH /api/mantenimiento/personal/:id/clave', 'A'],
  ['POST /api/mantenimiento/storage/upload-url', 'AT'],
  ['POST /api/mantenimiento/storage/evidencias/confirmar', 'AT'],
  ['POST /api/mantenimiento/storage/download-url', 'AT'],
  ['GET /api/mantenimiento/catalogos-texto', 'AST'],
  ['GET /api/mantenimiento/catalogos-texto/:id', 'AST'],
  ['PUT /api/mantenimiento/catalogos-texto/:id', 'AS'],
  ['POST /api/mantenimiento/catalogos-texto/:id/items', 'AS'],
  // Formulario de campo configurable (§4, §7.7, §13): vínculos y etiquetas como los catálogos de texto; los campos de
  // cada bloque los define solo el Administrador (§4) y el técnico los descarga.
  ['PUT /api/mantenimiento/catalogos-texto/:id/vinculos', 'AS'],
  ['GET /api/mantenimiento/etiquetas-catalogo', 'AST'],
  ['PUT /api/mantenimiento/etiquetas-catalogo/:id', 'A'],
  ['GET /api/mantenimiento/catalogos-personalizados', 'A'],
  ['POST /api/mantenimiento/catalogos-personalizados/:id', 'A'],
  ['PATCH /api/mantenimiento/catalogos-personalizados/:id/:codigo', 'A'],
  ['GET /api/mantenimiento/campos-personalizados', 'AST'],
  ['POST /api/mantenimiento/campos-personalizados', 'A'],
  ['PATCH /api/mantenimiento/campos-personalizados/:id', 'A'],
  ['GET /api/mantenimiento/configuracion-formulario', 'AST'],
  ['GET /api/mantenimiento/configuracion', 'AS'],
  ['PATCH /api/mantenimiento/configuracion', 'A'],
  ['GET /api/mantenimiento/auditoria', 'A'],
  // Operaciones
  ['GET /api/operaciones/agenda', 'AST'],
  ['GET /api/operaciones/agenda/sedes-activas', 'AST'],
  ['GET /api/operaciones/agenda/servicios/:servicioId/ultima-visita', 'AST'],
  // Programación de visitas (GAF-72): la hacen Administración y Supervisión; el Técnico las ve en su agenda
  ['POST /api/operaciones/visitas', 'AS'],
  ['GET /api/operaciones/visitas', 'AS'],
  ['GET /api/operaciones/visitas/tecnicos', 'AS'],
  ['PATCH /api/operaciones/visitas/:id', 'AS'],
  ['DELETE /api/operaciones/visitas/:id', 'AS'],
  ['POST /api/operaciones/inspecciones', 'AST'],
  ['GET /api/operaciones/inspecciones', 'AST'],
  ['GET /api/operaciones/inspecciones/mis-servicios', 'AST'],
  ['GET /api/operaciones/inspecciones/solicitudes-correccion', 'AS'],
  ['GET /api/operaciones/inspecciones/:id', 'AST'],
  ['GET /api/operaciones/inspecciones/:id/datos-correccion', 'AST'],
  ['POST /api/operaciones/inspecciones/:id/cerrar', 'AST'],
  ['POST /api/operaciones/inspecciones/:id/solicitar-correccion', 'AST'],
  ['GET /api/operaciones/inspecciones/:id/auditoria', 'A'],
  ['POST /api/operaciones/inspecciones/:id/sincronizar', 'AST'],
  // Fases 2 a 5 y expediente heredado
  ['GET /api/documentos', 'AS'],
  ['GET /api/documentos/:id', 'AS'],
  ['GET /api/documentos/:id/contenido', 'AS'],
  ['GET /api/documentos/:id/contenido-reporte', 'AS'],
  // Spec §4: el Administrador o el Supervisor corrige el contenido del informe antes de aprobarlo.
  ['GET /api/documentos/:id/contenido/edicion', 'AS'],
  ['PUT /api/documentos/:id/contenido', 'AS'],
  // Spec §4, §6.1, §9: el Administrador o el Supervisor elige los anexos y las fotografías del PDF antes de aprobar.
  ['GET /api/documentos/:id/seleccion-pdf', 'AS'],
  ['PUT /api/documentos/:id/seleccion-pdf', 'AS'],
  ['GET /api/documentos/:id/evidencias/:evidenciaId/archivo', 'AS'],
  ['POST /api/documentos', 'AS'],
  ['POST /api/documentos/:id/transicion', 'AS'],
  ['POST /api/documentos/:id/pdf', 'AS'],
  ['GET /api/documentos/:id/pdf', 'AS'],
  // GAF-51 (C4): solo el Administrador modifica (reabre) un documento aprobado; sus PDF anteriores los descargan A y S
  ['POST /api/documentos/:id/reabrir', 'A'],
  ['GET /api/documentos/:id/pdf/versiones/:version', 'AS'],
  // GAF-63: el Reporte de Inspección de Roedores lo generan Administración y Supervisión desde el mapa murino.
  ['POST /api/documentos/reportes-roedores', 'AS'],
  // Spec §8.3: vista previa (borrador) del PDF de un reporte en revisión u observado; la piden y la ven quienes revisan.
  ['POST /api/documentos/:id/vista-previa', 'AS'],
  ['GET /api/documentos/:id/vista-previa/:solicitudId', 'AS'],
  ['GET /api/documentos/:id/vista-previa/:solicitudId/pdf', 'AS'],
  // Spec §4: quienes revisan corrigen el reporte antes de aprobarlo regenerándolo con el mapa murino actual.
  ['POST /api/documentos/:id/regenerar-reporte', 'AS'],
  // Certificado de Saneamiento Ambiental: lo emiten Administración y Supervisión sobre un informe aprobado.
  ['POST /api/documentos/:id/certificado', 'AS'],
  ['POST /api/cliente-expediente/clientes', 'A'],
  // Mapa Murino por proyecto (GAF-62): el Técnico titular de una visita activa del proyecto también gestiona planos e imágenes desde la app
  ['GET /api/mapa-murino/sede-inicial', 'AS'],
  ['POST /api/mapa-murino/proyectos/:proyectoId/planos', 'AST'],
  ['GET /api/mapa-murino/proyectos/:proyectoId/planos', 'AST'],
  ['GET /api/mapa-murino/planos/:planoId/visitas', 'AST'],
  ['GET /api/mapa-murino/planos/:planoId/visitas/:visitaId', 'AST'],
  ['PUT /api/mapa-murino/planos/:planoId/visitas/:visitaId', 'AST'],
  // GAF-101: imagen de fondo del plano y estaciones ubicadas sobre ella; el Técnico titular también las gestiona en campo.
  ['POST /api/mapa-murino/planos/:planoId/imagen/subida', 'AST'],
  ['PUT /api/mapa-murino/planos/:planoId/imagen', 'AST'],
  ['PUT /api/mapa-murino/planos/:planoId/estaciones/:estacionId/ubicacion', 'AST'],
  // GAF-62: estado del mapa de lo sincronizado desde el campo; lo consulta quien puede sincronizar.
  ['GET /api/mapa-murino/inspecciones/:inspeccionId/sincronizacion', 'AST'],
  ['GET /api/estadisticas/clientes/:id/resumen', 'AS'],
  // GAF-71: resumen de clientes y control de actividades del panel de control (solo lectura).
  ['GET /api/estadisticas/clientes/resumen', 'AS'],
  ['GET /api/estadisticas/actividades', 'AS'],
  // GAF-74: alertas activas del panel de control, calculadas en cada consulta (solo lectura).
  ['GET /api/estadisticas/alertas', 'AS'],
  // GAF-106: gráficos DRT del panel de control (solo lectura).
  ['GET /api/estadisticas/drt', 'AS'],
  // Servicios por tipo y consumo mensual de insumos del panel de control (solo lectura).
  ['GET /api/estadisticas/servicios-por-tipo', 'AS'],
  ['GET /api/estadisticas/consumo-insumos', 'AS'],
  // Spec §10.1: clientes sin servicio en 90+ días por tipo de servicio (solo lectura).
  ['GET /api/estadisticas/clientes/sin-servicio', 'AS'],
  // Spec §1 y §3: expediente acumulativo del cliente, historial completo y carpeta de PDF (solo lectura).
  ['GET /api/estadisticas/clientes/:id/historial', 'AS'],
  ['GET /api/estadisticas/clientes/:id/carpeta', 'AS'],
  ['GET /api/estadisticas/clientes/:clienteId/recomendaciones', 'AS'],
  ['PATCH /api/estadisticas/clientes/:clienteId/recomendaciones/cumplimiento', 'AS'],
  // Inventario (Fase 5, decisión C5): entradas y umbrales solo el Administrador; Supervisor consulta y recibe alertas.
  // El descuento por consumo no tiene ruta: ocurre al cerrar cada inspección (GAF-78).
  ['GET /api/inventario/stock', 'AS'],
  ['POST /api/inventario/entradas', 'A'],
  ['PUT /api/inventario/insumos/:id/umbral', 'A'],
  ['GET /api/inventario/movimientos', 'AS'],
  ['GET /api/inventario/alertas', 'AS'],
  // GAF-75 (C6): el registro de auditoría completo solo lo consulta y lo exporta el Administrador.
  ['GET /api/auditoria', 'A'],
  ['GET /api/auditoria/exportar', 'A'],
];

/**
 * GAF-93: denegar por defecto. Esta prueba falla si alguien agrega una ruta sin decidir quién entra.
 */
describe('Cobertura de protección de rutas (GAF-93)', () => {
  let moduleRef: TestingModule;
  let rutas: RutaRegistrada[];

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    rutas = enumerarRutas(moduleRef.get(ModulesContainer, { strict: false }));
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('encuentra las rutas de todos los módulos (la enumeración no está vacía por error)', () => {
    const controladores = new Set(rutas.map((r) => r.controlador));
    for (const esperado of [
      'AuthController',
      'MantenimientoController',
      'OperacionesController',
      'AgendaController',
      'VisitasController',
      'DocumentosController',
      'ClienteExpedienteController',
      'PlanosMapaController',
      'EstadisticasController',
      'InventarioController',
      'RegistroAuditoriaController',
    ]) {
      expect(controladores).toContain(esperado);
    }
    expect(rutas.length).toBeGreaterThanOrEqual(60);
  });

  it('toda ruta es pública o declara al menos un rol', () => {
    const sinProteger = rutas
      .filter((r) => !r.publica && r.roles.length === 0)
      .map((r) => `${r.metodo} ${r.ruta} (${r.controlador}.${r.handler})`);

    expect(sinProteger).toEqual([]);
  });

  it('las únicas rutas públicas son el login y el chequeo de salud', () => {
    const publicas = rutas.filter((r) => r.publica).map((r) => `${r.metodo} ${r.ruta}`);

    expect(publicas.sort()).toEqual(['GET /api/health', 'POST /api/auth/login']);
  });

  it('ninguna ruta pública declara roles, y los roles declarados son cargos válidos', () => {
    const validos = ['ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR'];
    for (const ruta of rutas) {
      if (ruta.publica) expect(ruta.roles).toEqual([]);
      for (const rol of ruta.roles) expect(validos).toContain(rol);
    }
  });

  it('AuthGuard y RolesGuard están registrados como guards globales, en ese orden', () => {
    const globales: unknown[] = [];
    for (const modulo of moduleRef.get(ModulesContainer, { strict: false }).values()) {
      for (const [token, proveedor] of modulo.providers) {
        if (typeof token === 'string' && token.startsWith(`${APP_GUARD as string}`)) {
          globales.push(proveedor.metatype);
        }
      }
    }

    expect(globales).toEqual([AuthGuard, RolesGuard]);
  });

  it('los roles de cada ruta coinciden con la matriz de la especificación (§12) y las decisiones de GAF-93', () => {
    const letras: Record<string, string> = { ADMINISTRADOR: 'A', SUPERVISOR: 'S', TECNICO_OPERADOR: 'T' };
    const actual = rutas.map((r): [string, string] => [
      `${r.metodo} ${r.ruta}`,
      r.publica ? 'público' : r.roles.map((rol) => letras[rol]).sort().join(''),
    ]);
    const ordenar = (filas: Array<[string, string]>) => [...filas].sort((a, b) => a[0].localeCompare(b[0]));

    expect(ordenar(actual)).toEqual(ordenar(MATRIZ_ESPERADA));
  });

  it('el Técnico no escribe en Mantenimiento y el Supervisor solo escribe en catálogos de texto (§12)', () => {
    const escrituras = rutas.filter(
      (r) =>
        r.ruta.startsWith('/api/mantenimiento/') &&
        r.metodo !== 'GET' &&
        !r.ruta.endsWith('/storage/download-url') &&
        // El técnico sube y lee fotos y firmas: AutorizarEvidenciaUseCase limita la clave a
        // inspections/INS_<id>/photos|signatures de inspecciones donde participa (subida solo si está abierta).
        !r.ruta.endsWith('/storage/upload-url') &&
        // GAF-39: confirma la llegada de sus fotos y firmas (misma regla de clave y participación).
        !r.ruta.endsWith('/storage/evidencias/confirmar'),
    );

    for (const ruta of escrituras) {
      expect({ ruta: `${ruta.metodo} ${ruta.ruta}`, tecnico: ruta.roles.includes('TECNICO_OPERADOR') }).toEqual({
        ruta: `${ruta.metodo} ${ruta.ruta}`,
        tecnico: false,
      });
      expect({
        ruta: `${ruta.metodo} ${ruta.ruta}`,
        supervisor: ruta.roles.includes('SUPERVISOR'),
      }).toEqual({
        ruta: `${ruta.metodo} ${ruta.ruta}`,
        supervisor: ruta.ruta.includes('/catalogos-texto/'),
      });
    }
  });

  it('la auditoría y los cambios de stock son solo del Administrador (decisión C5)', () => {
    const sensibles = rutas.filter((r) => /auditoria/.test(r.ruta) || (/\/inventario\//.test(r.ruta) && r.metodo !== 'GET'));

    expect(sensibles.length).toBeGreaterThanOrEqual(4);
    for (const ruta of sensibles) expect(ruta.roles).toEqual(['ADMINISTRADOR']);
  });

  it('el inventario no lo ve el Técnico Operador: el Supervisor consulta y recibe las alertas (decisión C5)', () => {
    const lecturas = rutas.filter((r) => /\/inventario\//.test(r.ruta) && r.metodo === 'GET');

    expect(lecturas.length).toBeGreaterThanOrEqual(3);
    for (const ruta of lecturas) expect([...ruta.roles].sort()).toEqual(['ADMINISTRADOR', 'SUPERVISOR']);
  });
});
