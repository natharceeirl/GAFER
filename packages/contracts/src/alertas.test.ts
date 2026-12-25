import { describe, expect, it } from 'vitest';
import { AlertaSchema, AlertasResponseSchema, REGLAS_ALERTAS } from './alertas';
import { esperarFallaEn } from './pruebas';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const SERVICIO = '22222222-2222-4222-8222-222222222222';
const DOCUMENTO = '33333333-3333-4333-8333-333333333333';
const PLANO = '44444444-4444-4444-8444-444444444444';
const ESTACION = '55555555-5555-4555-8555-555555555555';
const PROYECTO = '66666666-6666-4666-8666-666666666666';

const certificado = {
  id: `CERTIFICADO_POR_VENCER:${SERVICIO}`,
  categoria: 'CERTIFICADO_POR_VENCER',
  severidad: 'MEDIA',
  entidad: { tipo: 'CLIENTE', clienteId: CLIENTE, codigoCorto: 'QA001', servicioId: SERVICIO },
  mensaje: 'El certificado de DRT vence en 5 días',
  fecha: '2026-12-08',
};

describe('AlertaSchema (GAF-74)', () => {
  it('un vencimiento de certificado puede enlazar al certificado emitido de ese servicio', () => {
    const conCertificado = { ...certificado, entidad: { ...certificado.entidad, certificadoId: DOCUMENTO } };
    expect(AlertaSchema.parse(conCertificado)).toEqual(conCertificado);
    const sinEmitir = { ...certificado, entidad: { ...certificado.entidad, certificadoId: null } };
    expect(AlertaSchema.parse(sinEmitir)).toEqual(sinEmitir);
    expect(AlertaSchema.safeParse({ ...certificado, entidad: { ...certificado.entidad, certificadoId: 'x' } }).success).toBe(false);
  });

  it('valida una alerta de cada tipo de entidad', () => {
    expect(AlertaSchema.parse(certificado)).toEqual(certificado);

    const documento = {
      id: `DOCUMENTO_PENDIENTE:${DOCUMENTO}`,
      categoria: 'DOCUMENTO_PENDIENTE',
      severidad: 'MEDIA',
      entidad: { tipo: 'DOCUMENTO', documentoId: DOCUMENTO, codigo: 'INF-QA001-001-2026', clienteId: CLIENTE, codigoCorto: 'QA001' },
      mensaje: 'El documento INF-QA001-001-2026 espera revisión hace 50 h',
      fecha: '2026-12-01',
    };
    expect(AlertaSchema.parse(documento)).toEqual(documento);
    // Un documento en revisión aún no tiene número (se asigna al aprobar).
    const sinNumero = { ...documento, entidad: { ...documento.entidad, codigo: null } };
    expect(AlertaSchema.parse(sinNumero)).toEqual(sinNumero);

    const estacion = {
      id: `ESTACION_AURA_ROJA:${ESTACION}`,
      categoria: 'ESTACION_AURA_ROJA',
      severidad: 'ALTA',
      entidad: {
        tipo: 'ESTACION',
        estacionId: ESTACION,
        numero: 7,
        planoId: PLANO,
        planoNombre: 'Planta baja',
        proyectoId: PROYECTO,
        proyectoNombre: 'PLANTA_001',
        clienteId: CLIENTE,
        codigoCorto: 'QA001',
      },
      mensaje: 'La estación 7 del plano Planta baja está en aura roja',
      fecha: '2026-12-02',
    };
    expect(AlertaSchema.parse(estacion)).toEqual(estacion);
  });

  it('spec §7.5: valida la alerta de mantenimiento programado de un equipo', () => {
    const equipo = {
      id: `EQUIPO_MANTENIMIENTO:${PLANO}`,
      categoria: 'EQUIPO_MANTENIMIENTO',
      severidad: 'MEDIA',
      entidad: { tipo: 'EQUIPO', equipoId: PLANO, codigoInterno: 'EQ-NEB-01', nombre: 'Nebulizadora' },
      mensaje: 'EQ-NEB-01 (Nebulizadora): el mantenimiento programado vence en 5 días',
      fecha: '2026-12-08',
    };
    expect(AlertaSchema.parse(equipo)).toEqual(equipo);
    esperarFallaEn(AlertaSchema, { ...equipo, entidad: { ...equipo.entidad, equipoId: 'x' } }, 'entidad.equipoId');
  });

  it('valida las alertas de inventario sobre un insumo (GAF-79)', () => {
    const stockBajo = {
      id: `STOCK_BAJO:${PLANO}`,
      categoria: 'STOCK_BAJO',
      severidad: 'MEDIA',
      entidad: { tipo: 'INSUMO', insumoId: PLANO, nombreComercial: 'Producto Demo', inspeccionId: null },
      mensaje: 'Producto Demo: quedan 2 L (umbral 5 L)',
      fecha: '2026-12-03',
    };
    expect(AlertaSchema.parse(stockBajo)).toEqual(stockBajo);
    const sinConversion = { ...stockBajo, categoria: 'CONSUMO_SIN_CONVERSION', entidad: { ...stockBajo.entidad, inspeccionId: SERVICIO } };
    expect(AlertaSchema.parse(sinConversion)).toEqual(sinConversion);
  });

  it('valida una solicitud de corrección que enlaza al informe', () => {
    const correccion = {
      id: `CORRECCION_SOLICITADA:${DOCUMENTO}`,
      categoria: 'CORRECCION_SOLICITADA',
      severidad: 'MEDIA',
      entidad: { tipo: 'DOCUMENTO', documentoId: DOCUMENTO, codigo: 'INF-QA001-001-2026', clienteId: CLIENTE, codigoCorto: 'QA001' },
      mensaje: 'QA001: Inés López pide corregir INF-QA001-001-2026: Falta una observación.',
      fecha: '2026-12-01',
    };
    expect(AlertaSchema.parse(correccion)).toEqual(correccion);
  });

  it('rechaza una categoría o severidad desconocida, una fecha mal formada y un id de entidad inválido', () => {
    esperarFallaEn(AlertaSchema, { ...certificado, categoria: 'OTRA' }, 'categoria');
    esperarFallaEn(AlertaSchema, { ...certificado, severidad: 'CRITICA' }, 'severidad');
    esperarFallaEn(AlertaSchema, { ...certificado, fecha: '08/12/2026' }, 'fecha');
    esperarFallaEn(AlertaSchema, { ...certificado, entidad: { ...certificado.entidad, clienteId: 'c1' } }, 'entidad.clienteId');
  });
});

describe('AlertasResponseSchema (GAF-74)', () => {
  it('incluye la fecha de cálculo, la anticipación por defecto y las alertas', () => {
    const respuesta = { hoy: '2026-12-03', anticipacionCertificadoPorDefecto: 30, alertas: [certificado] };
    expect(AlertasResponseSchema.parse(respuesta)).toEqual(respuesta);
    esperarFallaEn(AlertasResponseSchema, { ...respuesta, anticipacionCertificadoPorDefecto: 0 }, 'anticipacionCertificadoPorDefecto');
  });

  it('publica los umbrales de las reglas', () => {
    expect(REGLAS_ALERTAS).toEqual({
      anticipacionCertificadoPorDefecto: 30,
      horasDocumentoPendiente: 48,
      diasClienteSinServicio: 90,
      claveAnticipacionCliente: 'anticipacionAlertaDias',
      claveAnticipacionSistema: 'diasAnticipacionAlertaCertificado',
    });
  });
});
