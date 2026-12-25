import type { Mock } from 'vitest';
import type {
  ActividadTecnico,
  Alerta,
  ClienteSinServicio,
  ConsumoInsumosResponse,
  EstadisticasDrtResponse,
  ResumenClienteFila,
  ServiciosPorTipoResponse,
} from '@gafer/contracts';
import type { DocumentoResumenApi } from '../../documentos/model/documento-mapper';

export const TECNICO_ID = '55555555-5555-4555-8555-555555555555';
export const OTRO_TECNICO_ID = '66666666-6666-4666-8666-666666666666';
export const CLIENTE_ID = '11111111-1111-4111-8111-111111111111';
export const PROYECTO_ID = '77777777-7777-4777-8777-777777777777';

export function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

export function filaCliente(cambios: Partial<ResumenClienteFila> = {}): ResumenClienteFila {
  return {
    clienteId: CLIENTE_ID,
    codigoCorto: 'KAPPA',
    razonSocial: 'Kappa Energía S.A.',
    ultimoServicio: '2026-11-10',
    proximaVisita: '2026-11-25',
    proximoVencimiento: '2026-12-10',
    visitasProgramadas: 4,
    visitasEjecutadas: 3,
    cumplimiento: 75,
    consumosRecientes: [],
    ...cambios,
  };
}

export function filaTecnico(cambios: Partial<ActividadTecnico> = {}): ActividadTecnico {
  return {
    tecnicoId: TECNICO_ID,
    tecnicoNombre: 'Juan Perez Gomez',
    visitasProgramadas: 4,
    visitasEjecutadas: 3,
    cumplimiento: 75,
    inspeccionesCerradas: 5,
    inspeccionesAbiertas: 1,
    ...cambios,
  };
}

/** Alertas de ejemplo (GAF-74), una por tipo de entidad. */
export const ALERTAS = {
  estacion: {
    id: 'ESTACION_AURA_ROJA:e1',
    categoria: 'ESTACION_AURA_ROJA',
    severidad: 'ALTA',
    entidad: {
      tipo: 'ESTACION',
      estacionId: '88888888-8888-4888-8888-888888888888',
      numero: 7,
      planoId: '44444444-4444-4444-8444-444444444444',
      planoNombre: 'Patio',
      proyectoId: PROYECTO_ID,
      proyectoNombre: 'PLANTA_NORTE',
      clienteId: CLIENTE_ID,
      codigoCorto: 'KAPPA',
    },
    mensaje: 'KAPPA: la estación 7 del plano Patio (PLANTA_NORTE) está en aura roja',
    fecha: '2026-11-28',
  },
  certificado: {
    id: 'CERTIFICADO_POR_VENCER:s1',
    categoria: 'CERTIFICADO_POR_VENCER',
    severidad: 'MEDIA',
    entidad: { tipo: 'CLIENTE', clienteId: CLIENTE_ID, codigoCorto: 'KAPPA', servicioId: '22222222-2222-4222-8222-222222222222' },
    mensaje: 'KAPPA: el certificado de DRT (PLANTA_NORTE) vence en 7 días',
    fecha: '2026-12-10',
  },
  documento: {
    id: 'DOCUMENTO_PENDIENTE:d1',
    categoria: 'DOCUMENTO_PENDIENTE',
    severidad: 'MEDIA',
    entidad: { tipo: 'DOCUMENTO', documentoId: '33333333-3333-4333-8333-333333333333', codigo: 'INF-KAPPA-001-2026', clienteId: CLIENTE_ID, codigoCorto: 'KAPPA' },
    mensaje: 'KAPPA: el documento INF-KAPPA-001-2026 espera revisión hace 50 h',
    fecha: '2026-12-01',
  },
  sinServicio: {
    id: 'CLIENTE_SIN_SERVICIO:c2',
    categoria: 'CLIENTE_SIN_SERVICIO',
    severidad: 'BAJA',
    entidad: { tipo: 'CLIENTE', clienteId: '99999999-9999-4999-8999-999999999999', codigoCorto: 'SIGMA', servicioId: null },
    mensaje: 'SIGMA: sin servicio hace 95 días (último el 2026-08-30)',
    fecha: '2026-08-30',
  },
} satisfies Record<string, Alerta>;

export const ALERTA_CORRECCION = {
  ...ALERTAS.documento,
  id: 'CORRECCION_SOLICITADA:d1',
  categoria: 'CORRECCION_SOLICITADA',
  mensaje: 'KAPPA: Inés López pide corregir INF-KAPPA-001-2026: Falta una observación.',
} satisfies Alerta;

export function documentoApi(parcial: Partial<DocumentoResumenApi> = {}): DocumentoResumenApi {
  return {
    id: 'd1111111-1111-4111-8111-111111111111',
    codigo: 'INFORME-KAPPA-014-2026',
    clienteId: CLIENTE_ID,
    cliente: 'Kappa Renovación S.A.',
    proyecto: 'Planta Chilca',
    tipo: 'INFORME',
    numeroCorrelativo: 14,
    estado: 'ENVIADO_A_REVISION',
    fecha: '2026-11-24',
    ...parcial,
  };
}

interface Respuestas {
  clientes?: Response;
  actividades?: Response;
  tecnicos?: Response;
  alertas?: Response;
  documentos?: Response;
  drt?: Response;
  serviciosPorTipo?: Response;
  consumoInsumos?: Response;
  sinServicio?: Response;
}

/**
 * Responde las rutas de estadísticas (GAF-71 y GAF-74), la lista de documentos por estado, la lista de técnicos de
 * programación y las visitas del día (vacías).
 */
export function simularApiEstadisticas(
  fetchMock: Mock,
  datos: {
    clientes?: ResumenClienteFila[];
    tecnicos?: ActividadTecnico[];
    alertas?: Alerta[];
    documentos?: DocumentoResumenApi[];
    drt?: EstadisticasDrtResponse;
    serviciosPorTipo?: ServiciosPorTipoResponse;
    consumoInsumos?: ConsumoInsumosResponse;
    /** Clientes sin servicio en 90+ días de cada tipo de servicio ('' = todos). */
    sinServicio?: Record<string, ClienteSinServicio[]>;
    /** Cartera de clientes y sedes de cada cliente para los filtros (GAF-106). */
    cartera?: Array<{ id: string; codigoCorto: string; razonSocial: string }>;
    sedes?: Record<string, Array<{ id: string; nombre: string }>>;
    respuestas?: Respuestas;
  } = {},
) {
  fetchMock.mockImplementation(async (entrada: RequestInfo | URL) => {
    const url = new URL(String(entrada));
    const consulta = Object.fromEntries(url.searchParams.entries());
    if (url.pathname.endsWith('/estadisticas/clientes/resumen')) {
      return datos.respuestas?.clientes ?? json(200, { desde: consulta.desde, hasta: consulta.hasta, clientes: datos.clientes ?? [] });
    }
    if (url.pathname.endsWith('/estadisticas/clientes/sin-servicio')) {
      const tipo = consulta.tipoServicio ?? '';
      return (
        datos.respuestas?.sinServicio ??
        json(200, { hoy: '2026-12-03', diasUmbral: 90, tipoServicio: tipo || null, clientes: datos.sinServicio?.[tipo] ?? [] })
      );
    }
    if (url.pathname.endsWith('/estadisticas/actividades')) {
      const tecnicos = (datos.tecnicos ?? []).filter((t) => !consulta.tecnicoId || t.tecnicoId === consulta.tecnicoId);
      return datos.respuestas?.actividades ?? json(200, { desde: consulta.desde, hasta: consulta.hasta, tecnicos });
    }
    if (url.pathname.endsWith('/estadisticas/alertas')) {
      return datos.respuestas?.alertas ?? json(200, { hoy: '2026-12-03', anticipacionCertificadoPorDefecto: 30, alertas: datos.alertas ?? [] });
    }
    if (url.pathname.endsWith('/documentos')) {
      return datos.respuestas?.documentos ?? json(200, (datos.documentos ?? []).filter((d) => !consulta.estado || d.estado === consulta.estado));
    }
    if (url.pathname.endsWith('/operaciones/visitas/tecnicos')) {
      return (
        datos.respuestas?.tecnicos ??
        json(200, {
          tecnicos: [
            { id: TECNICO_ID, nombreCompleto: 'Juan Perez Gomez' },
            { id: OTRO_TECNICO_ID, nombreCompleto: 'Ana Torres Ruiz' },
          ],
        })
      );
    }
    if (url.pathname.endsWith('/operaciones/visitas')) return json(200, { total: 0, items: [] });
    if (url.pathname.endsWith('/estadisticas/drt')) {
      return datos.respuestas?.drt ?? json(200, datos.drt ?? respuestaDrtVacia(consulta.desde, consulta.hasta));
    }
    if (url.pathname.endsWith('/estadisticas/servicios-por-tipo')) {
      return datos.respuestas?.serviciosPorTipo ?? json(200, datos.serviciosPorTipo ?? serviciosPorTipoVacio(consulta.desde, consulta.hasta));
    }
    if (url.pathname.endsWith('/estadisticas/consumo-insumos')) {
      return (
        datos.respuestas?.consumoInsumos ??
        json(200, datos.consumoInsumos ?? { desde: consulta.desde, hasta: consulta.hasta, insumos: [], consumosSinConvertir: 0 })
      );
    }
    if (url.pathname.endsWith('/mantenimiento/clientes')) {
      const items = (datos.cartera ?? []).map((c) => ({ ...c, ruc: '20000000001', giroNegocio: 'Industria', estado: 'ACTIVO' }));
      return json(200, { total: items.length, items });
    }
    const sedesDe = url.pathname.match(/\/mantenimiento\/proyectos\/cliente\/([^/]+)$/);
    if (sedesDe) return json(200, datos.sedes?.[sedesDe[1]] ?? []);
    return json(404, { statusCode: 404, message: 'Ruta no simulada' });
  });
}

/** GAF-106: respuesta DRT sin inspecciones en el período. */
export function respuestaDrtVacia(desde: string, hasta: string): EstadisticasDrtResponse {
  return {
    desde,
    hasta,
    situacionActual: { inspecciones: 0, puntosControl: 0, sinMovimiento: 0, conConsumo: 0, sinAcceso: 0, extraviadas: 0, trampasActivadas: 0 },
    ultimasInspecciones: [],
    resumenMensual: [],
    consumoMensualCebo: [],
    porArea: [],
    areasDisponibles: [],
  };
}

/** GAF-106: respuesta DRT de ejemplo con dos inspecciones de una sede y dos áreas (datos ficticios). */
export function respuestaDrt(): EstadisticasDrtResponse {
  const conteo = { puntosControl: 10, sinMovimiento: 6, conConsumo: 2, sinAcceso: 1, extraviadas: 1 };
  const cebo = { ceboColocadoGramos: 400, ceboConsumidoGramos: 50, ceboRepuestoGramos: 45 };
  const inspeccion = {
    proyectoId: PROYECTO_ID,
    proyectoNombre: 'SEDE_NORTE',
    clienteCodigoCorto: 'QA1',
    especiesDetectadas: [],
    trampasActivadas: 1,
    ...conteo,
    ...cebo,
  };
  return {
    desde: '2026-10-01',
    hasta: '2026-11-20',
    situacionActual: { inspecciones: 1, ...conteo, trampasActivadas: 1 },
    ultimasInspecciones: [
      { ...inspeccion, inspeccionId: 'c1111111-1111-4111-8111-111111111111', codigoInspeccion: 'INS-0001', fecha: '2026-10-15' },
      { ...inspeccion, inspeccionId: 'c2222222-2222-4222-8222-222222222222', codigoInspeccion: 'INS-0002', fecha: '2026-11-12' },
    ],
    resumenMensual: [
      { mes: '2026-10', inspecciones: 1, ...conteo, trampasActivadas: 1, inspeccionesConRoedores: 0 },
      { mes: '2026-11', inspecciones: 1, ...conteo, trampasActivadas: 1, inspeccionesConRoedores: 0 },
    ],
    consumoMensualCebo: [
      { mes: '2026-10', ...cebo },
      { mes: '2026-11', ...cebo },
    ],
    porArea: [
      { area: 'Almacén', puntosControl: 12, sinMovimiento: 8, conConsumo: 3, sinAcceso: 1, extraviadas: 0, ceboConsumidoGramos: 70 },
      { area: null, puntosControl: 8, sinMovimiento: 4, conConsumo: 1, sinAcceso: 1, extraviadas: 2, ceboConsumidoGramos: 30 },
    ],
    areasDisponibles: ['Almacén'],
  };
}

const SIN_SERVICIOS = { DSF: 0, DSS: 0, DRT: 0, LRA: 0, LTG: 0, LTS: 0, LAM: 0 };

/** Servicios por tipo sin inspecciones ejecutadas en el período. */
export function serviciosPorTipoVacio(desde: string, hasta: string): ServiciosPorTipoResponse {
  return { desde, hasta, total: 0, totales: SIN_SERVICIOS, porMes: [] };
}

/** Servicios por tipo de ejemplo: dos meses con desratización y desinfección (datos ficticios). */
export function respuestaServiciosPorTipo(): ServiciosPorTipoResponse {
  return {
    desde: '2026-10-01',
    hasta: '2026-11-20',
    total: 5,
    totales: { ...SIN_SERVICIOS, DRT: 3, DSF: 2 },
    porMes: [
      { mes: '2026-10', total: 2, porTipo: { ...SIN_SERVICIOS, DRT: 1, DSF: 1 } },
      { mes: '2026-11', total: 3, porTipo: { ...SIN_SERVICIOS, DRT: 2, DSF: 1 } },
    ],
  };
}

export const INSUMO_CIPER = 'a1111111-1111-4111-8111-111111111111';
export const INSUMO_GEL = 'a2222222-2222-4222-8222-222222222222';

/** Consumo de insumos de ejemplo: un líquido en litros y un gel en gramos (datos ficticios). */
export function respuestaConsumoInsumos(): ConsumoInsumosResponse {
  return {
    desde: '2026-10-01',
    hasta: '2026-11-20',
    insumos: [
      {
        insumoId: INSUMO_CIPER,
        nombre: 'Cipermetrina 25 EC',
        unidad: 'L',
        inspecciones: 4,
        total: 2.75,
        porMes: [
          { mes: '2026-10', cantidad: 1.25 },
          { mes: '2026-11', cantidad: 1.5 },
        ],
      },
      {
        insumoId: INSUMO_GEL,
        nombre: 'Gel cucarachicida',
        unidad: 'G',
        inspecciones: 2,
        total: 300,
        porMes: [
          { mes: '2026-10', cantidad: 0 },
          { mes: '2026-11', cantidad: 300 },
        ],
      },
    ],
    consumosSinConvertir: 1,
  };
}

/** Parámetros de consulta de las llamadas a una ruta. */
export function consultasA(fetchMock: Mock, ruta: string): URLSearchParams[] {
  return fetchMock.mock.calls.map((c) => new URL(String(c[0]))).filter((u) => u.pathname.endsWith(ruta)).map((u) => u.searchParams);
}
