import type { VisitaMapa } from '../../mapa-murino/domain/mapa';
import {
  alertasDeAuraRoja,
  alertasDeCertificados,
  alertasDeClientesSinServicio,
  alertasDeCorrecciones,
  alertasDeDocumentos,
  alertasDeMantenimientoEquipos,
  anticipacionDelCliente,
  anticipacionDelSistema,
  ordenarAlertas,
  type CertificadoServicio,
  type ClienteUltimoServicio,
  type DocumentoEnRevision,
  type PlanoConHistorial,
  type SolicitudCorreccionInforme,
} from './alertas';

const HOY = '2026-12-03';
const CLIENTE = '11111111-1111-4111-8111-111111111111';
const SERVICIO = '22222222-2222-4222-8222-222222222222';
const DOCUMENTO = '33333333-3333-4333-8333-333333333333';

function certificado(parcial: Partial<CertificadoServicio> = {}): CertificadoServicio {
  return {
    servicioId: SERVICIO,
    tipoServicio: 'DRT',
    proyectoNombre: 'PLANTA_001',
    clienteId: CLIENTE,
    codigoCorto: 'QA001',
    vence: '2026-12-13',
    anticipacionCliente: undefined,
    ...parcial,
  };
}

describe('anticipación del aviso de vencimiento (GAF-74)', () => {
  it('usa la del sistema si es un entero positivo; si no, 30 días', () => {
    expect(anticipacionDelSistema({ diasAnticipacionAlertaCertificado: 45 })).toBe(45);
    expect(anticipacionDelSistema({})).toBe(30);
    expect(anticipacionDelSistema({ diasAnticipacionAlertaCertificado: '45' })).toBe(30);
    expect(anticipacionDelSistema({ diasAnticipacionAlertaCertificado: 0 })).toBe(30);
  });

  it('la ficha del cliente manda sobre la del sistema cuando es un entero positivo', () => {
    expect(anticipacionDelCliente(10, 30)).toBe(10);
    expect(anticipacionDelCliente(undefined, 45)).toBe(45);
    expect(anticipacionDelCliente(-5, 45)).toBe(45);
    expect(anticipacionDelCliente(2.5, 45)).toBe(45);
    expect(anticipacionDelCliente('abc', 45)).toBe(45);
  });
});

describe('alertasDeCertificados (GAF-74)', () => {
  it('alerta cuando faltan tantos días como la anticipación o menos, y no antes', () => {
    expect(alertasDeCertificados([certificado({ vence: '2027-01-02' })], HOY, 30)).toHaveLength(1); // 30 días
    expect(alertasDeCertificados([certificado({ vence: '2027-01-03' })], HOY, 30)).toEqual([]); // 31 días

    const [alerta] = alertasDeCertificados([certificado()], HOY, 30);
    expect(alerta).toEqual({
      id: `CERTIFICADO_POR_VENCER:${SERVICIO}`,
      categoria: 'CERTIFICADO_POR_VENCER',
      severidad: 'MEDIA',
      entidad: { tipo: 'CLIENTE', clienteId: CLIENTE, codigoCorto: 'QA001', servicioId: SERVICIO },
      mensaje: 'QA001: el certificado de DRT (PLANTA_001) vence en 10 días',
      fecha: '2026-12-13',
    });
  });

  it('enlaza al certificado emitido para la inspección que vence, si se emitió', () => {
    const [alerta] = alertasDeCertificados([certificado({ certificadoId: DOCUMENTO })], HOY, 30);
    expect(alerta.entidad).toEqual({ tipo: 'CLIENTE', clienteId: CLIENTE, codigoCorto: 'QA001', servicioId: SERVICIO, certificadoId: DOCUMENTO });
    const [sinEmitir] = alertasDeCertificados([certificado({ certificadoId: null })], HOY, 30);
    expect(sinEmitir.entidad).not.toHaveProperty('certificadoId');
  });

  it('respeta la anticipación configurada en la ficha del cliente', () => {
    expect(alertasDeCertificados([certificado({ anticipacionCliente: 5 })], HOY, 30)).toEqual([]);
    expect(alertasDeCertificados([certificado({ anticipacionCliente: 10 })], HOY, 30)).toHaveLength(1);
  });

  it('un certificado vencido es de severidad alta; el que vence hoy todavía no', () => {
    const [vencido] = alertasDeCertificados([certificado({ vence: '2026-12-01' })], HOY, 30);
    expect(vencido).toMatchObject({ severidad: 'ALTA', mensaje: 'QA001: el certificado de DRT (PLANTA_001) venció hace 2 días' });
    const [hoy] = alertasDeCertificados([certificado({ vence: HOY })], HOY, 30);
    expect(hoy).toMatchObject({ severidad: 'MEDIA', mensaje: 'QA001: el certificado de DRT (PLANTA_001) vence hoy' });
    const [uno] = alertasDeCertificados([certificado({ vence: '2026-12-02' })], HOY, 30);
    expect(uno.mensaje).toBe('QA001: el certificado de DRT (PLANTA_001) venció hace 1 día');
  });
});

describe('alertasDeDocumentos (GAF-74)', () => {
  const AHORA = new Date('2026-12-03T15:00:00Z');
  const documento = (enviadoEn: string): DocumentoEnRevision => ({
    documentoId: DOCUMENTO,
    codigo: 'INF-QA001-001-2026',
    clienteId: CLIENTE,
    codigoCorto: 'QA001',
    enviadoEn: new Date(enviadoEn),
  });

  it('alerta solo cuando el documento lleva más de 48 horas en revisión', () => {
    expect(alertasDeDocumentos([documento('2026-12-01T15:00:00Z')], AHORA)).toEqual([]); // 48 h exactas
    const [alerta] = alertasDeDocumentos([documento('2026-12-01T13:00:00Z')], AHORA); // 50 h
    expect(alerta).toEqual({
      id: `DOCUMENTO_PENDIENTE:${DOCUMENTO}`,
      categoria: 'DOCUMENTO_PENDIENTE',
      severidad: 'MEDIA',
      entidad: { tipo: 'DOCUMENTO', documentoId: DOCUMENTO, codigo: 'INF-QA001-001-2026', clienteId: CLIENTE, codigoCorto: 'QA001' },
      mensaje: 'QA001: el documento INF-QA001-001-2026 espera revisión hace 50 h',
      fecha: '2026-12-01',
    });
  });

  it('un documento en revisión aún no tiene número: lo dice en lugar de mostrar «null» (spec §2)', () => {
    const [alerta] = alertasDeDocumentos([{ ...documento('2026-12-01T13:00:00Z'), codigo: null }], AHORA);
    expect(alerta.entidad).toMatchObject({ tipo: 'DOCUMENTO', codigo: null });
    expect(alerta.mensaje).toBe('QA001: el documento sin número espera revisión hace 50 h');
  });

  it('la fecha es la del envío en Lima, no en UTC', () => {
    const [alerta] = alertasDeDocumentos([documento('2026-11-30T02:00:00Z')], AHORA);
    expect(alerta.fecha).toBe('2026-11-29');
  });
});

describe('alertasDeCorrecciones', () => {
  const solicitud = (parcial: Partial<SolicitudCorreccionInforme> = {}): SolicitudCorreccionInforme => ({
    documentoId: DOCUMENTO,
    codigo: 'INF-QA001-001-2026',
    clienteId: CLIENTE,
    codigoCorto: 'QA001',
    solicitadoPor: 'Inés López',
    motivo: 'Falta una observación.',
    solicitadaEn: new Date('2026-12-03T02:00:00Z'),
    ultimaDevolucion: null,
    ...parcial,
  });

  it('alerta sobre el informe por una solicitud pendiente y usa su fecha en Lima', () => {
    expect(alertasDeCorrecciones([solicitud()])).toEqual([{
      id: `CORRECCION_SOLICITADA:${DOCUMENTO}`,
      categoria: 'CORRECCION_SOLICITADA',
      severidad: 'MEDIA',
      entidad: { tipo: 'DOCUMENTO', documentoId: DOCUMENTO, codigo: 'INF-QA001-001-2026', clienteId: CLIENTE, codigoCorto: 'QA001' },
      mensaje: 'QA001: Inés López pide corregir INF-QA001-001-2026: Falta una observación.',
      fecha: '2026-12-02',
    }]);
  });

  it('si el informe aún no tiene número (no se ha aprobado) lo dice en lugar de mostrar «null»', () => {
    const [alerta] = alertasDeCorrecciones([solicitud({ codigo: null })]);
    expect(alerta.mensaje).toBe('QA001: Inés López pide corregir el informe sin número: Falta una observación.');
  });

  it('oculta una solicitud si el informe se devolvió después', () => {
    const devuelta = solicitud({ ultimaDevolucion: new Date('2026-12-03T02:00:00.001Z') });
    expect(alertasDeCorrecciones([devuelta])).toEqual([]);
  });

  it('muestra solo la solicitud más reciente de cada informe', () => {
    const reciente = solicitud({ motivo: 'Motivo más reciente.', solicitadaEn: new Date('2026-12-03T04:00:00Z') });
    const otra = solicitud({ documentoId: SERVICIO });
    const alertas = alertasDeCorrecciones([reciente, solicitud(), otra]);
    expect(alertas.map((a) => a.id)).toEqual([`CORRECCION_SOLICITADA:${DOCUMENTO}`, `CORRECCION_SOLICITADA:${SERVICIO}`]);
    expect(alertas[0].mensaje).toMatch(/Motivo más reciente\.$/);
  });

  it('vuelve a alertar por una solicitud posterior a la devolución', () => {
    const ultimaDevolucion = new Date('2026-12-03T06:00:00Z');
    const nueva = solicitud({ ultimaDevolucion, solicitadaEn: new Date('2026-12-03T08:00:00Z'), motivo: 'Nueva corrección.' });
    expect(alertasDeCorrecciones([solicitud({ ultimaDevolucion }), nueva])).toEqual([
      expect.objectContaining({ fecha: '2026-12-03', mensaje: expect.stringMatching(/Nueva corrección\.$/) }),
    ]);
  });

  it('recorta el motivo a 200 caracteres, incluida la elipsis', () => {
    const [alerta] = alertasDeCorrecciones([solicitud({ motivo: 'á'.repeat(201) })]);
    expect(alerta.mensaje).toBe(`QA001: Inés López pide corregir INF-QA001-001-2026: ${'á'.repeat(199)}…`);
  });
});

describe('alertasDeClientesSinServicio (GAF-74)', () => {
  const cliente = (parcial: Partial<ClienteUltimoServicio>): ClienteUltimoServicio => ({
    clienteId: CLIENTE,
    codigoCorto: 'QA001',
    ultimoServicio: null,
    alta: '2026-01-01',
    ...parcial,
  });

  it('alerta desde los 90 días sin servicio', () => {
    expect(alertasDeClientesSinServicio([cliente({ ultimoServicio: '2026-09-05' })], HOY)).toEqual([]); // 89 días
    const [alerta] = alertasDeClientesSinServicio([cliente({ ultimoServicio: '2026-09-04' })], HOY); // 90 días
    expect(alerta).toEqual({
      id: `CLIENTE_SIN_SERVICIO:${CLIENTE}`,
      categoria: 'CLIENTE_SIN_SERVICIO',
      severidad: 'BAJA',
      entidad: { tipo: 'CLIENTE', clienteId: CLIENTE, codigoCorto: 'QA001', servicioId: null },
      mensaje: 'QA001: sin servicio hace 90 días (último el 2026-09-04)',
      fecha: '2026-09-04',
    });
  });

  it('un cliente que nunca recibió servicio cuenta desde su alta', () => {
    expect(alertasDeClientesSinServicio([cliente({ alta: '2026-11-01' })], HOY)).toEqual([]);
    const [alerta] = alertasDeClientesSinServicio([cliente({ alta: '2026-06-01' })], HOY);
    expect(alerta).toMatchObject({ fecha: '2026-06-01', mensaje: 'QA001: sin ningún servicio desde su alta hace 185 días' });
  });
});

describe('alertasDeAuraRoja (GAF-74)', () => {
  const ESTACION = '55555555-5555-4555-8555-555555555555';
  const OTRA = '77777777-7777-4777-8777-777777777777';
  const PLANO = '44444444-4444-4444-8444-444444444444';
  const PROYECTO = '66666666-6666-4666-8666-666666666666';

  const evento = (estacionId: string, numero: number, consumo: boolean | null) => ({
    estacionId,
    numero,
    planoId: PLANO,
    tipoEstacion: 'CEBO_RATICIDA' as const,
    posicion: { x: numero, y: 1 },
    instalada: consumo === null,
    reubicadaDesde: null,
    inspeccion:
      consumo === null
        ? null
        : consumo
          ? { tipoCebo: 'Bloque', cantidadGramos: 20, lote: 'L', vencimiento: '2027-01-01', huboConsumo: true, porcentajeConsumo: 50 }
          : { tipoCebo: 'Bloque', cantidadGramos: 20, lote: 'L', vencimiento: '2027-01-01', huboConsumo: false, estadoFisico: 'BUENAS_CONDICIONES' },
  });

  /** Instalación y luego una visita por cada valor: true con consumo, false sin consumo. */
  function plano(consumos: boolean[], otra: boolean[] = consumos.map(() => false)): PlanoConHistorial {
    const visitas = [
      { id: 'v0', fecha: '2026-11-01', tecnico: '', eventos: [evento(ESTACION, 1, null), evento(OTRA, 2, null)] },
      ...consumos.map((c, i) => ({
        id: `v${i + 1}`,
        fecha: `2026-11-${String(i + 2).padStart(2, '0')}`,
        tecnico: '',
        eventos: [evento(ESTACION, 1, c), evento(OTRA, 2, otra[i])],
      })),
    ] as unknown as VisitaMapa[];
    return { planoId: PLANO, planoNombre: 'Planta baja', proyectoId: PROYECTO, proyectoNombre: 'PLANTA_001', clienteId: CLIENTE, codigoCorto: 'QA001', visitas };
  }

  it('alerta por cada estación en aura ROJO en la última visita del plano', () => {
    expect(alertasDeAuraRoja([plano([true, true, true])])).toEqual([]); // NARANJA
    const [alerta, ...resto] = alertasDeAuraRoja([plano([true, true, true, true])]);
    expect(resto).toEqual([]);
    expect(alerta).toEqual({
      id: `ESTACION_AURA_ROJA:${ESTACION}`,
      categoria: 'ESTACION_AURA_ROJA',
      severidad: 'ALTA',
      entidad: {
        tipo: 'ESTACION',
        estacionId: ESTACION,
        numero: 1,
        planoId: PLANO,
        planoNombre: 'Planta baja',
        proyectoId: PROYECTO,
        proyectoNombre: 'PLANTA_001',
        clienteId: CLIENTE,
        codigoCorto: 'QA001',
      },
      mensaje: 'QA001: la estación 1 del plano Planta baja (PLANTA_001) está en aura roja',
      fecha: '2026-11-05',
    });
  });

  it('deja de alertar cuando una visita sin consumo baja el aura', () => {
    expect(alertasDeAuraRoja([plano([true, true, true, true, false])])).toEqual([]);
  });

  it('un plano sin visitas no alerta', () => {
    expect(alertasDeAuraRoja([{ ...plano([]), visitas: [] }])).toEqual([]);
  });
});

describe('alertasDeMantenimientoEquipos (spec §7.5)', () => {
  const EQUIPO = '77777777-7777-4777-8777-777777777777';
  const equipo = (proximo: string) => ({ equipoId: EQUIPO, codigoInterno: 'EQ-NEB-01', nombre: 'Nebulizadora', proximoMantenimiento: proximo });

  it('alerta dentro de la anticipación (MEDIA) y los vencidos (ALTA); fuera de la ventana no', () => {
    expect(alertasDeMantenimientoEquipos([equipo('2027-01-03')], HOY, 30)).toEqual([]);
    expect(alertasDeMantenimientoEquipos([equipo('2027-01-02')], HOY, 30)).toEqual([
      {
        id: `EQUIPO_MANTENIMIENTO:${EQUIPO}`,
        categoria: 'EQUIPO_MANTENIMIENTO',
        severidad: 'MEDIA',
        entidad: { tipo: 'EQUIPO', equipoId: EQUIPO, codigoInterno: 'EQ-NEB-01', nombre: 'Nebulizadora' },
        mensaje: 'EQ-NEB-01 (Nebulizadora): el mantenimiento programado vence en 30 días',
        fecha: '2027-01-02',
      },
    ]);
    expect(alertasDeMantenimientoEquipos([equipo(HOY)], HOY, 30)[0].mensaje).toBe('EQ-NEB-01 (Nebulizadora): el mantenimiento programado vence hoy');
    const vencido = alertasDeMantenimientoEquipos([equipo('2026-12-02')], HOY, 30)[0];
    expect(vencido).toMatchObject({ severidad: 'ALTA', mensaje: 'EQ-NEB-01 (Nebulizadora): el mantenimiento programado venció hace 1 día' });
  });
});

describe('ordenarAlertas (GAF-74)', () => {
  it('ordena por severidad, luego por fecha más antigua', () => {
    const base = alertasDeCertificados([certificado()], HOY, 30)[0];
    const alertas = [
      { ...base, id: 'baja', severidad: 'BAJA' as const, fecha: '2026-01-01' },
      { ...base, id: 'media-nueva', severidad: 'MEDIA' as const, fecha: '2026-12-02' },
      { ...base, id: 'alta', severidad: 'ALTA' as const, fecha: '2026-12-03' },
      { ...base, id: 'media-vieja', severidad: 'MEDIA' as const, fecha: '2026-11-02' },
    ];
    expect(ordenarAlertas(alertas).map((a) => a.id)).toEqual(['alta', 'media-vieja', 'media-nueva', 'baja']);
  });
});
