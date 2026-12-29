import type { Mock } from 'vitest';
import { motivoDeReapertura, type ContenidoReporteRoedores } from '@gafer/contracts';
import type { DocumentoDetalleApi, DocumentoResumenApi, PdfApi } from '../model/documento-mapper';

export function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

export const ID_DOC = 'd1111111-1111-4111-8111-111111111111';
export const SOLICITUD_VISTA_PREVIA = 'e2222222-2222-4222-8222-222222222222';

export function resumenApi(parcial: Partial<DocumentoResumenApi> = {}): DocumentoResumenApi {
  return {
    id: ID_DOC,
    codigo: 'INFORME-KAPPA-014-2026',
    clienteId: 'a1111111-1111-4111-8111-111111111111',
    cliente: 'Kappa Renovación S.A.',
    proyecto: 'Planta Chilca',
    tipo: 'INFORME',
    numeroCorrelativo: 14,
    estado: 'ENVIADO_A_REVISION',
    fecha: '2026-11-24',
    pdfEstado: null,
    ...parcial,
  };
}

export function detalleApi(parcial: Partial<DocumentoDetalleApi> = {}, pdf: Partial<PdfApi> = {}): DocumentoDetalleApi {
  return {
    ...resumenApi(),
    transiciones: [
      { estadoAnterior: null, estadoNuevo: 'BORRADOR', actorId: null, actorUsuario: 'TEC.UNO', actorRol: 'TECNICO_OPERADOR', motivo: null, fecha: '2026-11-24T15:00:00.000Z' },
      { estadoAnterior: 'CERRADO', estadoNuevo: 'ENVIADO_A_REVISION', actorId: null, actorUsuario: 'TEC.UNO', actorRol: 'TECNICO_OPERADOR', motivo: 'Listo para revisión', fecha: '2026-11-24T18:30:00.000Z' },
    ],
    pdf: { estado: null, generadoAt: null, error: null, ...pdf },
    ...parcial,
  };
}

/** Reporte de un plano con dos estaciones, una con consumo, y lo registrado en su visita. */
export function contenidoReporteApi(parcial: Partial<ContenidoReporteRoedores> = {}): ContenidoReporteRoedores {
  const estacion = (numero: number, huboConsumo: boolean): ContenidoReporteRoedores['planos'][number]['estaciones'][number] => ({
    estacion: {
      id: `f000000${numero}-1111-4111-8111-111111111111`, numero, tipoEstacion: 'CEBO_RATICIDA', tipoDispositivo: 'CEBO_RATICIDA',
      colorIcono: huboConsumo ? 'ROJO' : 'VERDE', colorAura: huboConsumo ? 'AMARILLO' : 'SIN_COLOR', estadoVisita: huboConsumo ? 'CON_ACTIVIDAD' : 'SIN_ACTIVIDAD',
    },
    posicion: { x: 0, y: 0 },
    tendencia: huboConsumo ? 'SUBE' : 'IGUAL',
    historial: [{ fecha: '2026-11-24', tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, huboConsumo, ...(huboConsumo ? { porcentajeConsumo: 50 as const, observaciones: 'Cebo roído' } : {}) }],
  });
  return {
    fechaVisita: '2026-11-24',
    periodo: { desde: '2026-08-24', hasta: '2026-11-24' },
    planosSinRegistro: ['Azotea'],
    presentacion: { marcador: 'TIPO_Y_ESTADO', aura: true },
    planos: [{
      planoId: 'plano-1', nombre: 'Planta baja', estaciones: [estacion(1, true), estacion(2, false)],
      resumen: { estaciones: 2, circulos: 2, cuadrados: 0, icono: { ROJO: 1, VERDE: 1 }, aura: { AMARILLO: 1, SIN_COLOR: 1 }, desde: '2026-08-24', hasta: '2026-11-24' },
    }],
    estadisticas: {
      visitaAcumulada: 3,
      porZona: [{ zona: 'Planta baja', estaciones: 2, conConsumo: 1 }],
      insumos: [{ rodenticida: 'BLOQUE_10G', lote: 'L-1', vencimiento: '2027-06-01', estaciones: 1, cantidadRepuestaGramos: 10 }],
      cumplimiento: { realizadas: 3, programadas: 12, porcentaje: 25, desde: '2026-09-01', hasta: '2027-08-31' },
    },
    visita: {
      servicio: { tipo: 'DRT', fecha: '2026-11-24', horaInicio: '08:00:00', horaFin: '09:30:00', areas: null, areaSegunContrato: false },
      personal: [{ nombre: 'María Paredes', cargo: 'TECNICO_OPERADOR' }],
      insumos: [], equipos: [], metodos: [], detalleServicio: null,
      diagnostico: { estadoGeneral: null, nivelInfestacion: null, hallazgos: [], detalle: null },
      accionesCorrectivas: [], observaciones: ['Restos de comida junto al almacén'], recomendaciones: ['Sellar la puerta'],
      condicionesAmbientales: { temperatura: '18', humedad: null, viento: null },
      conformidad: { contacto: null, cargo: null, responsableNoDisponible: null, motivo: null, observacionesCliente: null },
      drt: null, imagenes: [],
    },
    accionesPendientes: [{ recomendacion: 'Sellar la puerta', desde: '2026-09-15', visitas: 3 }],
    ...parcial,
  };
}

/** Simula el API de documentos sobre un `fetch` simulado, con estado mutable para las acciones. */
export function simularApiDocumentos(
  fetchMock: Mock,
  inicial: {
    detalle?: DocumentoDetalleApi;
    lista?: DocumentoResumenApi[];
    transicion?: Response;
    pdf?: Response;
    descarga?: Response;
    reabrir?: Response;
    descargaVersion?: Response;
    /** Spec §7.7: items del catálogo "Motivos de modificación" que ve el diálogo de reapertura. */
    motivosModificacion?: string[];
    /** Spec §8.3: vista previa (borrador): respuesta del pedido, estados sucesivos de la consulta, motivo del error y archivo. */
    vistaPrevia?: { pedido?: Response; estados?: Array<'PENDIENTE' | 'LISTA' | 'ERROR'>; error?: string; archivo?: Response };
    /** Spec §4: respuesta de regenerar el reporte de roedores; por defecto, regenera y lo deja en revisión. */
    regenerar?: Response;
    /** Contenido de un reporte de roedores. */
    contenidoReporte?: ContenidoReporteRoedores;
  } = {},
) {
  const estado = { detalle: inicial.detalle ?? detalleApi(), lista: inicial.lista ?? [resumenApi()] };
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const ruta = new URL(String(url)).pathname.replace('/api', '');
    const metodo = init?.method ?? 'GET';
    if (metodo === 'POST' && ruta.endsWith('/transicion')) {
      if (inicial.transicion) return inicial.transicion;
      const { nuevoEstado, motivo } = JSON.parse(String(init?.body));
      const transicion = {
        estadoAnterior: estado.detalle.estado,
        estadoNuevo: nuevoEstado,
        actorId: null,
        actorUsuario: 'SUP.UNO',
        actorRol: 'SUPERVISOR',
        motivo: motivo ?? null,
        fecha: '2026-11-25T09:00:00.000Z',
      };
      estado.detalle = { ...estado.detalle, estado: nuevoEstado, transiciones: [...estado.detalle.transiciones, transicion] };
      estado.lista = estado.lista.map((d) => ({ ...d, estado: nuevoEstado }));
      return json(200, { id: estado.detalle.id, estado: nuevoEstado });
    }
    if (metodo === 'POST' && ruta.endsWith('/regenerar-reporte')) {
      if (inicial.regenerar) return inicial.regenerar.clone();
      const transicion = {
        estadoAnterior: estado.detalle.estado,
        estadoNuevo: 'ENVIADO_A_REVISION' as const,
        actorId: null,
        actorUsuario: 'SUP.UNO',
        actorRol: 'SUPERVISOR',
        motivo: 'Reporte regenerado con los datos actuales del mapa murino',
        fecha: '2026-11-25T09:00:00.000Z',
      };
      estado.detalle = { ...estado.detalle, estado: 'ENVIADO_A_REVISION', transiciones: [...estado.detalle.transiciones, transicion] };
      const visita = estado.detalle.correccionReporte;
      return json(200, { id: estado.detalle.id, estado: 'ENVIADO_A_REVISION', codigo: null, version: 2, visitaId: visita?.visitaId, fechaVisita: visita?.fechaVisita });
    }
    if (metodo === 'GET' && ruta === '/mantenimiento/catalogos-texto') {
      const items = inicial.motivosModificacion ?? ['Error de digitación en campo', 'Solicitud del cliente'];
      return json(200, [{ id: 'motivos-modificacion', titulo: 'Motivos de modificación', items, soloAdministrador: true }]);
    }
    if (metodo === 'POST' && ruta.endsWith('/reabrir')) {
      if (inicial.reabrir) return inicial.reabrir;
      const motivo = motivoDeReapertura(JSON.parse(String(init?.body)));
      const transicion = {
        estadoAnterior: estado.detalle.estado,
        estadoNuevo: 'OBSERVADO' as const,
        actorId: null,
        actorUsuario: 'ADM.UNO',
        actorRol: 'ADMINISTRADOR',
        motivo,
        fecha: '2026-11-25T09:00:00.000Z',
      };
      const anterior = estado.detalle.pdf;
      const versionesPdf = [...(estado.detalle.versionesPdf ?? [])];
      if (anterior.estado === 'GENERADO') {
        versionesPdf.push({
          version: anterior.version ?? 1,
          sha256: 'a'.repeat(64),
          generadoAt: anterior.generadoAt,
          aprobadoPor: { usuario: 'SUP.UNO', rol: 'SUPERVISOR' },
          reemplazadoPor: { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
          motivo,
          reemplazadoAt: '2026-11-25T09:00:00.000Z',
        });
      }
      estado.detalle = {
        ...estado.detalle,
        estado: 'OBSERVADO',
        transiciones: [...estado.detalle.transiciones, transicion],
        pdf: { estado: null, generadoAt: null, error: null, version: (anterior.version ?? 1) + 1 },
        versionesPdf,
      };
      return json(201, { id: estado.detalle.id, estado: 'OBSERVADO', versionPdf: (anterior.version ?? 1) + 1 });
    }
    if (ruta.includes('/vista-previa')) {
      const vista = inicial.vistaPrevia ?? {};
      if (metodo === 'POST') return vista.pedido?.clone() ?? json(202, { solicitudId: SOLICITUD_VISTA_PREVIA, estado: 'PENDIENTE', error: null });
      if (ruta.endsWith('/pdf')) return vista.archivo?.clone() ?? new Response('%PDF-1.4 BORRADOR', { status: 200, headers: { 'Content-Type': 'application/pdf' } });
      const estados = vista.estados ?? ['LISTA'];
      const actual = estados.length > 1 ? (estados.shift() as string) : estados[0];
      return json(200, { solicitudId: SOLICITUD_VISTA_PREVIA, estado: actual, error: actual === 'ERROR' ? (vista.error ?? 'imagen corrupta') : null });
    }
    if (metodo === 'GET' && /\/pdf\/versiones\/\d+$/.test(ruta)) {
      return inicial.descargaVersion?.clone() ?? new Response('%PDF-1.4 v1', { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    }
    if (metodo === 'POST' && ruta.endsWith('/pdf')) {
      if (inicial.pdf) return inicial.pdf;
      estado.detalle = { ...estado.detalle, pdf: { estado: 'PENDIENTE', generadoAt: null, error: null } };
      return json(202, { id: estado.detalle.id, pdfEstado: 'PENDIENTE' });
    }
    if (metodo === 'GET' && ruta.endsWith('/pdf')) {
      return inicial.descarga?.clone() ?? new Response('%PDF-1.4', { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    }
    if (metodo === 'GET' && ruta.endsWith('/contenido-reporte')) return json(200, inicial.contenidoReporte ?? contenidoReporteApi());
    if (metodo === 'GET' && ruta === '/documentos') return json(200, estado.lista);
    if (metodo === 'GET' && ruta.startsWith('/documentos/')) return json(200, estado.detalle);
    return json(404, { message: 'No se encontró el registro solicitado.' });
  });
  return estado;
}

export function llamadasApi(fetchMock: Mock, metodo: string, sufijo: string) {
  return fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === metodo && new URL(String(url)).pathname.endsWith(sufijo));
}
