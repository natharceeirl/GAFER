import { describe, expect, it } from 'vitest';
import {
  DocumentoDetalleSchema,
  DocumentoResumenSchema,
  DocumentoSchema,
  ETIQUETAS_ESTADO_DOCUMENTO,
  EstadoDocumentoSchema,
  TEXTO_SIN_NUMERO_DOCUMENTO,
  codigoDocumentoVisible,
  codigoEnFrase,
  MOTIVO_OBSERVACION_MINIMO,
  MOTIVO_TRANSICION_MAXIMO,
  ReabrirDocumentoSchema,
  TransicionDocumentoSchema,
  motivoDeReapertura,
  VersionPdfDocumentoSchema,
  ESTADOS_CON_VISTA_PREVIA,
  EstadoVistaPreviaSchema,
  MENSAJE_VISTA_PREVIA_SIN_RESPUESTA,
  TIEMPO_MAXIMO_VISTA_PREVIA_MS,
  admiteVistaPrevia,
} from './documento';
import { esperarFallaEn } from './pruebas';

describe('TransicionDocumentoSchema (GAF-48: observar exige motivo)', () => {
  it('aprobar o enviar no exige motivo', () => {
    expect(TransicionDocumentoSchema.safeParse({ nuevoEstado: 'APROBADO' }).success).toBe(true);
    expect(TransicionDocumentoSchema.safeParse({ nuevoEstado: 'ENVIADO' }).success).toBe(true);
  });
  it('observar sin motivo falla por el campo motivo', () => {
    esperarFallaEn(TransicionDocumentoSchema, { nuevoEstado: 'OBSERVADO' }, 'motivo');
  });
  it('observar con un motivo demasiado corto (sin contar espacios) falla por motivo', () => {
    esperarFallaEn(TransicionDocumentoSchema, { nuevoEstado: 'OBSERVADO', motivo: `  ${'x'.repeat(MOTIVO_OBSERVACION_MINIMO - 1)}  ` }, 'motivo');
  });
  it('observar con un motivo suficiente lo acepta recortado', () => {
    const res = TransicionDocumentoSchema.safeParse({ nuevoEstado: 'OBSERVADO', motivo: '  Falta la firma del cliente  ' });
    expect(res.success && res.data.motivo).toBe('Falta la firma del cliente');
  });
  it('el motivo no supera 500 caracteres', () => {
    esperarFallaEn(TransicionDocumentoSchema, { nuevoEstado: 'APROBADO', motivo: 'x'.repeat(501) }, 'motivo');
  });
  it('rechaza un estado desconocido por nuevoEstado', () => {
    esperarFallaEn(TransicionDocumentoSchema, { nuevoEstado: 'PENDIENTE' }, 'nuevoEstado');
  });
});

describe('DocumentoSchema (contrato original)', () => {
  it('sigue aceptando la forma original', () => {
    const ok = DocumentoSchema.safeParse({
      id: '11111111-1111-1111-1111-111111111111',
      clienteId: '22222222-2222-2222-2222-222222222222',
      tipo: 'INFORME',
      numeroCorrelativo: 3,
      estado: 'BORRADOR',
    });
    expect(ok.success).toBe(true);
  });
  it('sin aprobar, el número correlativo es null (se asigna al aprobar)', () => {
    const sinNumero = { id: '11111111-1111-1111-1111-111111111111', clienteId: '22222222-2222-2222-2222-222222222222', tipo: 'INFORME', numeroCorrelativo: null, estado: 'ENVIADO_A_REVISION' };
    expect(DocumentoSchema.safeParse(sinNumero).success).toBe(true);
  });
  it('los seis estados del flujo siguen vigentes y se suma ANULADO', () => expect(EstadoDocumentoSchema.options).toHaveLength(7));
});

const resumen = {
  id: 'd1',
  codigo: 'INF-2026-0001',
  cliente: 'KAPPA',
  proyecto: 'PLANTA_SUR',
  tipo: 'INFORME',
  estado: 'ENVIADO_A_REVISION',
  fecha: '2026-09-20',
};

describe('DocumentoResumenSchema (bandeja de aprobación)', () => {
  it('acepta un resumen válido', () => expect(DocumentoResumenSchema.safeParse(resumen).success).toBe(true));
  it('antes de aprobar el documento no tiene código: llega como null (spec §2)', () => {
    expect(DocumentoResumenSchema.safeParse({ ...resumen, codigo: null }).success).toBe(true);
    esperarFallaEn(DocumentoResumenSchema, { ...resumen, codigo: '' }, 'codigo');
  });
  it('rechaza tipo, estado y fecha inválidos por su campo', () => {
    esperarFallaEn(DocumentoResumenSchema, { ...resumen, tipo: 'ACTA' }, 'tipo');
    esperarFallaEn(DocumentoResumenSchema, { ...resumen, estado: 'PENDIENTE' }, 'estado');
    esperarFallaEn(DocumentoResumenSchema, { ...resumen, fecha: '20/09/2026' }, 'fecha');
  });
});

const detalle = {
  ...resumen,
  diagnostico: 'Actividad de roedores en almacén',
  trabajosRealizados: 'Reposición de cebos',
  insumosUsados: [{ producto: 'Producto X', lote: 'L-1', cantidad: '200 g', concentracion: '0.005%' }],
  personal: [{ nombre: 'Luis Quispe', cargo: 'Técnico Operador' }],
  accionesCorrectivas: ['Sellar ingresos'],
  observaciones: '',
  recomendaciones: 'Mantener orden',
  fotos: 4,
  numeroCertificado: 'CERT-001',
  vencimientoCertificado: '2027-03-20',
  firmaCliente: 'Carlos Ramos',
};

describe('DocumentoDetalleSchema', () => {
  it('acepta un detalle sin campos opcionales de revisión y aprobación', () => expect(DocumentoDetalleSchema.safeParse(detalle).success).toBe(true));
  it('acepta los campos opcionales de sincronización, observación y aprobación (C7, C13, C14, C15)', () => {
    const completo = {
      ...detalle,
      fotosRecibidas: 3,
      fotosSeleccionadas: [0, 2],
      comentarioObservacion: 'Corregir lote',
      firmaDirector: 'Ing. Salas',
      generados: ['informe.pdf'],
      anexos: ['ficha.pdf'],
    };
    expect(DocumentoDetalleSchema.safeParse(completo).success).toBe(true);
  });
  it('rechaza número de fotos negativo o fraccionario', () => {
    esperarFallaEn(DocumentoDetalleSchema, { ...detalle, fotos: -1 }, 'fotos');
    esperarFallaEn(DocumentoDetalleSchema, { ...detalle, fotos: 1.5 }, 'fotos');
  });
  it('rechaza un insumo usado sin lote', () => {
    esperarFallaEn(DocumentoDetalleSchema, { ...detalle, insumosUsados: [{ producto: 'K', cantidad: '1', concentracion: '1' }] }, 'insumosUsados.0.lote');
  });
});

describe('ReabrirDocumentoSchema (GAF-51; spec §7.7: motivo predefinido del catálogo)', () => {
  it('exige elegir un motivo del catálogo de motivos de modificación', () => {
    for (const cuerpo of [{}, { motivoCatalogo: '' }, { motivoCatalogo: '   ' }, { motivo: 'El cliente reporta un error en el lote' }]) {
      esperarFallaEn(ReabrirDocumentoSchema, cuerpo, 'motivoCatalogo');
    }
  });

  it('acepta el motivo del catálogo con un detalle opcional, sin espacios sobrantes', () => {
    expect(ReabrirDocumentoSchema.parse({ motivoCatalogo: ' Solicitud del cliente ' })).toEqual({ motivoCatalogo: 'Solicitud del cliente' });
    expect(ReabrirDocumentoSchema.parse({ motivoCatalogo: 'Solicitud del cliente', detalle: '  Lote del cebo errado ' })).toEqual({
      motivoCatalogo: 'Solicitud del cliente',
      detalle: 'Lote del cebo errado',
    });
  });

  it('el motivo completo (catálogo y detalle) no supera el máximo del historial', () => {
    esperarFallaEn(ReabrirDocumentoSchema, { motivoCatalogo: 'Solicitud del cliente', detalle: 'x'.repeat(MOTIVO_TRANSICION_MAXIMO) }, 'detalle');
  });

  it('motivoDeReapertura arma el texto que queda en el historial', () => {
    expect(motivoDeReapertura({ motivoCatalogo: 'Solicitud del cliente' })).toBe('Solicitud del cliente');
    expect(motivoDeReapertura({ motivoCatalogo: 'Solicitud del cliente', detalle: ' Lote errado ' })).toBe('Solicitud del cliente — Lote errado');
    expect(motivoDeReapertura({ motivoCatalogo: 'Solicitud del cliente', detalle: '  ' })).toBe('Solicitud del cliente');
  });
});

describe('VersionPdfDocumentoSchema (GAF-51: PDF anteriores del documento)', () => {
  const version = {
    version: 1,
    sha256: 'a'.repeat(64),
    generadoAt: '2026-11-24T15:00:00.000Z',
    aprobadoPor: { usuario: 'SUP.UNO', rol: 'SUPERVISOR' },
    reemplazadoPor: { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
    motivo: 'El cliente reporta un error en el lote',
    reemplazadoAt: '2026-11-25T10:00:00.000Z',
  };

  it('acepta una versión completa, con aprobador y fecha de emisión opcionales (nulos)', () => {
    expect(VersionPdfDocumentoSchema.parse(version)).toEqual(version);
    expect(VersionPdfDocumentoSchema.safeParse({ ...version, aprobadoPor: null, generadoAt: null }).success).toBe(true);
  });

  it('rechaza una huella que no es SHA-256 hexadecimal o una versión no positiva', () => {
    expect(VersionPdfDocumentoSchema.safeParse({ ...version, sha256: 'abc' }).success).toBe(false);
    expect(VersionPdfDocumentoSchema.safeParse({ ...version, version: 0 }).success).toBe(false);
  });
});

describe('ETIQUETAS_ESTADO_DOCUMENTO', () => {
  it('da una etiqueta legible a cada estado del documento', () => {
    for (const estado of EstadoDocumentoSchema.options) expect(ETIQUETAS_ESTADO_DOCUMENTO[estado]).toMatch(/^[A-ZÁÉÍÓÚ][a-záéíóúñ ]+$/);
    expect(ETIQUETAS_ESTADO_DOCUMENTO.ENVIADO_A_REVISION).toBe('En revisión');
    expect(ETIQUETAS_ESTADO_DOCUMENTO.OBSERVADO).toBe('Observado');
  });
});

describe('Código de un documento sin número (spec §2: el número se asigna al aprobar)', () => {
  it('muestra el código si lo tiene', () => {
    expect(codigoDocumentoVisible('INFORME-KAPPA-014-2026')).toBe('INFORME-KAPPA-014-2026');
    expect(codigoEnFrase('INFORME-KAPPA-014-2026')).toBe('INFORME-KAPPA-014-2026');
  });

  it('sin código explica que el número se asigna al aprobar, nunca «null»', () => {
    for (const codigo of [null, undefined, '']) {
      expect(codigoDocumentoVisible(codigo)).toBe(TEXTO_SIN_NUMERO_DOCUMENTO);
      expect(codigoEnFrase(codigo)).toBe('sin número');
    }
    expect(TEXTO_SIN_NUMERO_DOCUMENTO).toBe('Sin número (se asigna al aprobar)');
  });
});

describe('Vista previa (borrador) del PDF de un reporte en revisión (spec §8.3)', () => {
  it('solo existe para el Reporte de Inspección de Roedores en revisión u observado', () => {
    expect(ESTADOS_CON_VISTA_PREVIA).toEqual(['ENVIADO_A_REVISION', 'OBSERVADO']);
    expect(admiteVistaPrevia('REPORTE', 'ENVIADO_A_REVISION')).toBe(true);
    expect(admiteVistaPrevia('REPORTE', 'OBSERVADO')).toBe(true);
    for (const estado of ['BORRADOR', 'CERRADO', 'APROBADO', 'ENVIADO', 'ANULADO'] as const) {
      expect(admiteVistaPrevia('REPORTE', estado)).toBe(false);
    }
    // El informe ya muestra su contenido editable en la revisión: no lleva vista previa.
    expect(admiteVistaPrevia('INFORME', 'ENVIADO_A_REVISION')).toBe(false);
    expect(admiteVistaPrevia('INFORME', 'OBSERVADO')).toBe(false);
  });

  it('el estado de una solicitud es pendiente, lista o con error', () => {
    const lista = { solicitudId: '7f1c2a8e-3b4d-4c5e-9f60-718293a4b5c6', estado: 'LISTA', error: null };
    expect(EstadoVistaPreviaSchema.parse(lista)).toEqual(lista);
    expect(EstadoVistaPreviaSchema.safeParse({ ...lista, estado: 'GENERADO' }).success).toBe(false);
  });

  it('tiene un tiempo máximo de espera y un mensaje claro si el servicio de PDF no responde', () => {
    expect(TIEMPO_MAXIMO_VISTA_PREVIA_MS).toBe(120_000);
    expect(MENSAJE_VISTA_PREVIA_SIN_RESPUESTA).toBe(
      'No se pudo generar la vista previa: el servicio de PDF no respondió. Intente de nuevo.',
    );
  });
});
