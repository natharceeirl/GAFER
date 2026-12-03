import type { Mock } from 'vitest';
import type { ActividadTecnico, Alerta, ResumenClienteFila } from '@gafer/contracts';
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
    codigoCorto: 'KALLPA',
    razonSocial: 'Kallpa Energía S.A.',
    ultimoServicio: '2026-11-10',
    proximaVisita: '2026-11-25',
    proximoVencimiento: '2026-12-10',
    visitasProgramadas: 4,
    visitasEjecutadas: 3,
    cumplimiento: 75,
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
      codigoCorto: 'KALLPA',
    },
    mensaje: 'KALLPA: la estación 7 del plano Patio (PLANTA_NORTE) está en aura roja',
    fecha: '2026-11-28',
  },
  certificado: {
    id: 'CERTIFICADO_POR_VENCER:s1',
    categoria: 'CERTIFICADO_POR_VENCER',
    severidad: 'MEDIA',
    entidad: { tipo: 'CLIENTE', clienteId: CLIENTE_ID, codigoCorto: 'KALLPA', servicioId: '22222222-2222-4222-8222-222222222222' },
    mensaje: 'KALLPA: el certificado de DRT (PLANTA_NORTE) vence en 7 días',
    fecha: '2026-12-10',
  },
  documento: {
    id: 'DOCUMENTO_PENDIENTE:d1',
    categoria: 'DOCUMENTO_PENDIENTE',
    severidad: 'MEDIA',
    entidad: { tipo: 'DOCUMENTO', documentoId: '33333333-3333-4333-8333-333333333333', codigo: 'INF-KALLPA-001-2026', clienteId: CLIENTE_ID, codigoCorto: 'KALLPA' },
    mensaje: 'KALLPA: el documento INF-KALLPA-001-2026 espera revisión hace 50 h',
    fecha: '2026-12-01',
  },
  sinServicio: {
    id: 'CLIENTE_SIN_SERVICIO:c2',
    categoria: 'CLIENTE_SIN_SERVICIO',
    severidad: 'BAJA',
    entidad: { tipo: 'CLIENTE', clienteId: '99999999-9999-4999-8999-999999999999', codigoCorto: 'SAMAY', servicioId: null },
    mensaje: 'SAMAY: sin servicio hace 95 días (último el 2026-08-30)',
    fecha: '2026-08-30',
  },
} satisfies Record<string, Alerta>;

export function documentoApi(parcial: Partial<DocumentoResumenApi> = {}): DocumentoResumenApi {
  return {
    id: 'd1111111-1111-4111-8111-111111111111',
    codigo: 'INFORME-KALLPA-014-2026',
    clienteId: CLIENTE_ID,
    cliente: 'Kallpa Generación S.A.',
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
    respuestas?: Respuestas;
  } = {},
) {
  fetchMock.mockImplementation(async (entrada: RequestInfo | URL) => {
    const url = new URL(String(entrada));
    const consulta = Object.fromEntries(url.searchParams.entries());
    if (url.pathname.endsWith('/estadisticas/clientes/resumen')) {
      return datos.respuestas?.clientes ?? json(200, { desde: consulta.desde, hasta: consulta.hasta, clientes: datos.clientes ?? [] });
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
    return json(404, { statusCode: 404, message: 'Ruta no simulada' });
  });
}

/** Parámetros de consulta de las llamadas a una ruta. */
export function consultasA(fetchMock: Mock, ruta: string): URLSearchParams[] {
  return fetchMock.mock.calls.map((c) => new URL(String(c[0]))).filter((u) => u.pathname.endsWith(ruta)).map((u) => u.searchParams);
}
