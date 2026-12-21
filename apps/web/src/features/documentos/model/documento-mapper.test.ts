import { describe, expect, it } from 'vitest';
import {
  admiteVistaPrevia,
  detalleDeApi,
  etiquetaPdf,
  etiquetaTipoDocumento,
  motivoAprobacionBloqueada,
  filaDeApi,
  puedeEmitirCertificado,
  puedeGestionarPdf,
  puedeReabrirDocumento,
  type DocumentoDetalleApi,
  type DocumentoResumenApi,
} from './documento-mapper';

const resumen: DocumentoResumenApi = {
  id: 'd1111111-1111-4111-8111-111111111111',
  codigo: 'INFORME-KAPPA-014-2026',
  clienteId: 'a1111111-1111-4111-8111-111111111111',
  cliente: 'Kappa Renovación S.A.',
  proyecto: 'Planta Chilca',
  tipo: 'INFORME',
  numeroCorrelativo: 14,
  estado: 'ENVIADO_A_REVISION',
  fecha: '2026-11-24',
};

describe('filaDeApi', () => {
  it('conserva los datos legibles de la bandeja', () => {
    expect(filaDeApi(resumen)).toEqual({
      id: resumen.id,
      codigo: resumen.codigo,
      clienteId: resumen.clienteId,
      cliente: 'Kappa Renovación S.A.',
      proyecto: 'Planta Chilca',
      tipo: 'INFORME',
      estado: 'ENVIADO_A_REVISION',
      fecha: '2026-11-24',
      pdfEstado: null,
    });
  });

  it('trae el estado del PDF de la fila, si el API lo informa', () => {
    expect(filaDeApi({ ...resumen, pdfEstado: 'GENERADO' }).pdfEstado).toBe('GENERADO');
  });

  it('un documento sin sede muestra un texto neutro en lugar de null', () => {
    expect(filaDeApi({ ...resumen, proyecto: null }).proyecto).toBe('Sin sede');
  });

  it('acepta el tipo CERTIFICADO que devuelve el API', () => {
    expect(filaDeApi({ ...resumen, tipo: 'CERTIFICADO' }).tipo).toBe('CERTIFICADO');
  });
});

describe('detalleDeApi', () => {
  const detalle: DocumentoDetalleApi = {
    ...resumen,
    transiciones: [
      { estadoAnterior: null, estadoNuevo: 'BORRADOR', actorId: null, actorUsuario: 'TEC.UNO', actorRol: 'TECNICO_OPERADOR', motivo: null, fecha: '2026-11-24T15:00:00.000Z' },
      { estadoAnterior: 'BORRADOR', estadoNuevo: 'CERRADO', actorId: 'x', actorUsuario: 'TEC.UNO', actorRol: 'TECNICO_OPERADOR', motivo: 'Listo', fecha: '2026-11-24T16:00:00.000Z' },
    ],
    pdf: { estado: null, generadoAt: null, error: null },
  };

  it('agrega la fila y traduce el historial', () => {
    const r = detalleDeApi(detalle);
    expect(r.fila.codigo).toBe(resumen.codigo);
    expect(r.historial).toHaveLength(2);
    expect(r.historial[0]).toMatchObject({ estadoAnterior: null, estadoNuevo: 'BORRADOR', usuario: 'TEC.UNO', rol: 'Técnico Operador', motivo: null });
    expect(r.historial[1]).toMatchObject({ estadoAnterior: 'BORRADOR', motivo: 'Listo' });
    expect(r.pdf).toEqual({ estado: null, generadoAt: null, error: null });
  });

  it('GAF-39: resume las evidencias de la inspección con sus pendientes; sin evidencias, lista vacía', () => {
    const evidencia = (id: string, tipo: 'PHOTO' | 'SIGNATURE', estado: 'PENDIENTE' | 'RECIBIDA') => ({
      id,
      tipo,
      storageKey: `inspections/INS_x/photos/${id}.jpg`,
      capturadaEn: '2026-11-30T14:05:00.000Z',
      estado,
      recibidaEn: estado === 'RECIBIDA' ? '2026-11-30T15:00:00.000Z' : null,
    });
    const r = detalleDeApi({
      ...detalle,
      evidencias: [evidencia('f1', 'PHOTO', 'RECIBIDA'), evidencia('f2', 'PHOTO', 'PENDIENTE'), evidencia('s1', 'SIGNATURE', 'PENDIENTE')],
    });
    expect(r.evidencias.items.map((e) => [e.id, e.etiqueta, e.estado])).toEqual([
      ['f1', 'Foto', 'RECIBIDA'],
      ['f2', 'Foto', 'PENDIENTE'],
      ['s1', 'Firma', 'PENDIENTE'],
    ]);
    expect(r.evidencias.pendientes).toBe(2);
    expect(detalleDeApi(detalle).evidencias).toEqual({ items: [], pendientes: 0 });
  });

  it('un rol desconocido se muestra tal cual', () => {
    const r = detalleDeApi({ ...detalle, transiciones: [{ ...detalle.transiciones[0], actorRol: 'OTRO' }] });
    expect(r.historial[0].rol).toBe('OTRO');
  });
});

describe('etiquetaPdf', () => {
  it.each([
    [null, 'Sin generar'],
    ['PENDIENTE', 'Pendiente'],
    ['GENERANDO', 'Generando'],
    ['GENERADO', 'Generado'],
    ['ERROR', 'Con error'],
  ] as const)('%s -> %s', (estado, texto) => {
    expect(etiquetaPdf(estado)).toBe(texto);
  });
});

describe('puedeGestionarPdf', () => {
  it('solo Administrador y Supervisor', () => {
    expect(puedeGestionarPdf('ADMINISTRADOR')).toBe(true);
    expect(puedeGestionarPdf('SUPERVISOR')).toBe(true);
    expect(puedeGestionarPdf('TECNICO_OPERADOR')).toBe(false);
  });
});

describe('versiones anteriores del PDF (GAF-51)', () => {
  const base: DocumentoDetalleApi = { ...resumen, transiciones: [], pdf: { estado: null, generadoAt: null, error: null } };
  const version = {
    version: 1,
    sha256: 'a'.repeat(64),
    generadoAt: '2026-11-24T15:00:00.000Z',
    aprobadoPor: { usuario: 'SUP.UNO', rol: 'SUPERVISOR' },
    reemplazadoPor: { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
    motivo: 'El cliente reporta un error en el lote',
    reemplazadoAt: '2026-11-25T10:00:00.000Z',
  };

  it('traduce las versiones con roles legibles, y sin versiones devuelve una lista vacía', () => {
    expect(detalleDeApi(base).versionesPdf).toEqual([]);
    expect(detalleDeApi({ ...base, versionesPdf: [version] }).versionesPdf).toEqual([
      {
        version: 1,
        sha256: 'a'.repeat(64),
        generadoAt: '2026-11-24T15:00:00.000Z',
        aprobadoPor: 'SUP.UNO · Supervisor',
        reemplazadoPor: 'ADM.UNO · Administrador',
        motivo: 'El cliente reporta un error en el lote',
        reemplazadoAt: '2026-11-25T10:00:00.000Z',
      },
    ]);
    expect(detalleDeApi({ ...base, versionesPdf: [{ ...version, aprobadoPor: null }] }).versionesPdf[0].aprobadoPor).toBeNull();
  });

  it('solo el Administrador reabre un documento aprobado o enviado, y no mientras su PDF se genera', () => {
    const generado = { estado: 'GENERADO' as const, generadoAt: null, error: null };
    expect(puedeReabrirDocumento('ADMINISTRADOR', 'APROBADO', generado)).toBe(true);
    expect(puedeReabrirDocumento('ADMINISTRADOR', 'ENVIADO', generado)).toBe(true);
    expect(puedeReabrirDocumento('ADMINISTRADOR', 'APROBADO', { ...generado, estado: null })).toBe(true);
    expect(puedeReabrirDocumento('SUPERVISOR', 'APROBADO', generado)).toBe(false);
    expect(puedeReabrirDocumento('TECNICO_OPERADOR', 'APROBADO', generado)).toBe(false);
    expect(puedeReabrirDocumento('ADMINISTRADOR', 'ENVIADO_A_REVISION', generado)).toBe(false);
    expect(puedeReabrirDocumento('ADMINISTRADOR', 'APROBADO', { ...generado, estado: 'PENDIENTE' })).toBe(false);
    expect(puedeReabrirDocumento('ADMINISTRADOR', 'APROBADO', { ...generado, estado: 'GENERANDO' })).toBe(false);
  });
});

describe('certificado de saneamiento', () => {
  const detalle: DocumentoDetalleApi = {
    ...resumen,
    transiciones: [],
    pdf: { estado: null, generadoAt: null, error: null },
  };
  const certificado = { requerido: true, emitible: true, motivoNoEmitible: null, emitido: null };

  it('el detalle trae el certificado del informe y los datos del certificado; sin ellos, null', () => {
    expect(detalleDeApi({ ...detalle, certificado }).certificado).toEqual(certificado);
    expect(detalleDeApi(detalle).certificado).toBeNull();
    expect(detalleDeApi(detalle).datosCertificado).toBeNull();
  });

  it('etiqueta legible de cada tipo de documento', () => {
    expect(etiquetaTipoDocumento('INFORME')).toBe('Informe');
    expect(etiquetaTipoDocumento('REPORTE')).toBe('Reporte');
    expect(etiquetaTipoDocumento('CERTIFICADO')).toBe('Certificado');
  });

  it('solo Administrador y Supervisor emiten, y solo si el API dice que es emitible', () => {
    expect(puedeEmitirCertificado('SUPERVISOR', certificado)).toBe(true);
    expect(puedeEmitirCertificado('ADMINISTRADOR', certificado)).toBe(true);
    expect(puedeEmitirCertificado('TECNICO_OPERADOR', certificado)).toBe(false);
    expect(puedeEmitirCertificado('SUPERVISOR', { ...certificado, emitible: false })).toBe(false);
    expect(puedeEmitirCertificado('SUPERVISOR', null)).toBe(false);
  });
});

describe('motivoAprobacionBloqueada', () => {
  const evidencia = (etiqueta: 'Foto' | 'Firma' | 'Plano', estado: 'PENDIENTE' | 'RECIBIDA') => ({
    id: `${etiqueta}-${Math.random()}`,
    etiqueta,
    capturadaEn: '2026-11-24T15:00:00.000Z',
    estado,
    recibidaEn: null,
  });
  const de = (items: ReturnType<typeof evidencia>[]) => ({ items, pendientes: items.filter((e) => e.estado === 'PENDIENTE').length });

  it('sin evidencias pendientes no hay motivo', () => {
    expect(motivoAprobacionBloqueada(de([evidencia('Foto', 'RECIBIDA')]))).toBeNull();
  });

  it('nombra lo que falta, en singular o plural', () => {
    expect(motivoAprobacionBloqueada(de([evidencia('Foto', 'PENDIENTE')]))).toBe('Falta 1 foto por llegar');
    expect(motivoAprobacionBloqueada(de([evidencia('Foto', 'PENDIENTE'), evidencia('Foto', 'PENDIENTE'), evidencia('Foto', 'RECIBIDA')]))).toBe(
      'Faltan 2 fotos por llegar',
    );
    expect(motivoAprobacionBloqueada(de([evidencia('Foto', 'PENDIENTE'), evidencia('Foto', 'PENDIENTE'), evidencia('Firma', 'PENDIENTE')]))).toBe(
      'Faltan 2 fotos y 1 firma por llegar',
    );
    expect(motivoAprobacionBloqueada(de([evidencia('Firma', 'PENDIENTE'), evidencia('Plano', 'PENDIENTE'), evidencia('Foto', 'PENDIENTE')]))).toBe(
      'Faltan 1 foto, 1 firma y 1 plano por llegar',
    );
  });
});

describe('admiteVistaPrevia', () => {
  it('solo en revisión u observado: antes no hay contenido y, aprobado, ya existe el PDF final', () => {
    expect(admiteVistaPrevia('ENVIADO_A_REVISION')).toBe(true);
    expect(admiteVistaPrevia('OBSERVADO')).toBe(true);
    for (const estado of ['BORRADOR', 'CERRADO', 'APROBADO', 'ENVIADO', 'ANULADO'] as const) expect(admiteVistaPrevia(estado)).toBe(false);
  });
});
