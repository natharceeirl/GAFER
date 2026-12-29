import { describe, it, expect } from 'vitest';
import type { ActaServicioDrtBorrador, ItemEstacionPlanilla } from '@gafer/contracts';
import { claveEstacion, crearEstacionDrt } from './estaciones-drt';
import {
  CEBO_VISITA_VACIO,
  DRT_LOCAL_VACIO,
  aplicarResultadosCalculados,
  calcularResultadosDrt,
  ceboParaEstacion,
  ceboVisitaDesdeInsumos,
  componentesRaticidaAutorizados,
  drtLocalDesdeActa,
  estacionUsaCeboVisita,
  ceboVisitaEnActa,
  inferirTipoTrampaDesdeEstaciones,
  tipoTrampaSegunEstaciones,
  nivelInfestacionSugerido,
  proponerNivelInfestacionDrt,
  normalizarDrtLocal,
  propagarCeboVisita,
  renombrarClaveCeboPropio,
  resumenCebo,
  faltaEnCeboVisita,
  type CeboVisita,
} from './drt-visita';
import { hallazgosParaServicio } from './formulario-campo';

const cebo = (extra: Partial<CeboVisita> = {}): CeboVisita => ({
  ...CEBO_VISITA_VACIO,
  tipoCebo: 'BLOQUE_10G',
  cantidadGramos: 20,
  lote: 'L-1',
  vencimiento: '2027-05-01',
  ...extra,
});

const estacion = (numero: number, extra: Partial<ItemEstacionPlanilla> = {}): ItemEstacionPlanilla => ({
  ...crearEstacionDrt(numero),
  ...extra,
});

describe('inferirTipoTrampaDesdeEstaciones', () => {
  it('deja el tipo sin definir cuando no hay estaciones activas', () => {
    expect(inferirTipoTrampaDesdeEstaciones([])).toBeUndefined();
    expect(inferirTipoTrampaDesdeEstaciones([{ retirada: true, tipoDispositivo: 'TRAMPA_GOMA' }])).toBeUndefined();
  });

  it('devuelve NINGUNA si solo hay cebaderos e ignora las trampas retiradas', () => {
    expect(inferirTipoTrampaDesdeEstaciones([
      { tipoEstacion: 'CEBO_RATICIDA' },
      { retirada: true, tipoDispositivo: 'TRAMPA_GOLPE' },
    ])).toBe('NINGUNA');
  });

  it.each([
    { tipoDispositivo: 'TRAMPA_GOMA', esperado: 'PEGATINA' },
    { tipoDispositivo: 'TRAMPA_GOLPE', esperado: 'MECANICA' },
    { tipoDispositivo: 'TRAMPA_CAPTURA', esperado: 'JAULA' },
  ] as const)('infiere $tipoDispositivo como $esperado aunque también haya cebaderos', ({ tipoDispositivo, esperado }) => {
    expect(inferirTipoTrampaDesdeEstaciones([{ tipoDispositivo }, { tipoDispositivo: 'CEBO_RATICIDA' }, { tipoDispositivo }]))
      .toBe(esperado);
  });

  it('devuelve OTRA si hay distintos tipos de trampa activos', () => {
    expect(inferirTipoTrampaDesdeEstaciones([
      { tipoDispositivo: 'TRAMPA_GOMA' },
      { tipoDispositivo: 'TRAMPA_CAPTURA' },
    ])).toBe('OTRA');
  });
});

describe('ceboVisitaEnActa', () => {
  const acta = (planillaEstaciones: ItemEstacionPlanilla[]) =>
    ({ planillaEstaciones, roedoresDetectados: [] }) as unknown as Parameters<typeof ceboVisitaEnActa>[0];

  it('no declara un lote como aplicado si en la visita no se instaló ni se repuso cebo', () => {
    const r = ceboVisitaEnActa(acta([estacion(1, { cantidadGramos: 20, lote: 'L-1' })]), cebo());
    expect(r.lotes).toBeUndefined();
    expect(r.tipoCebo).toBe('BLOQUE_10G');
  });

  it('con reposición declara el lote y su vencimiento', () => {
    const r = ceboVisitaEnActa(acta([estacion(1, { cantidadReposicion: 10 })]), cebo());
    expect(r.lotes).toEqual([{ lote: 'L-1', vencimiento: '2027-05-01' }]);
  });
});

describe('tipoTrampaSegunEstaciones', () => {
  const cebadero = { tipoDispositivo: 'CEBO_RATICIDA' } as const;
  const goma = { tipoDispositivo: 'TRAMPA_GOMA' } as const;
  const golpe = { tipoDispositivo: 'TRAMPA_GOLPE' } as const;

  it('«Ninguna» propuesta con el primer cebadero se corrige al colocar después una trampa, aunque se reabra el borrador', () => {
    expect(tipoTrampaSegunEstaciones('NINGUNA', [cebadero, goma], undefined)).toBe('PEGATINA');
    expect(tipoTrampaSegunEstaciones('NINGUNA', [cebadero, goma, golpe], undefined)).toBeUndefined();
  });

  it('lo propuesto en esta sesión sigue a las estaciones; si se mezclan tipos, vuelve a preguntarse', () => {
    expect(tipoTrampaSegunEstaciones('PEGATINA', [goma, golpe], 'auto')).toBeUndefined();
    expect(tipoTrampaSegunEstaciones('PEGATINA', [cebadero], 'auto')).toBe('NINGUNA');
  });

  it('lo que eligió el técnico, o lo guardado que no se contradice, se respeta', () => {
    expect(tipoTrampaSegunEstaciones('NINGUNA', [goma], 'manual')).toBe('NINGUNA');
    expect(tipoTrampaSegunEstaciones('JAULA', [goma, golpe], undefined)).toBe('JAULA');
    expect(tipoTrampaSegunEstaciones(undefined, [], undefined)).toBeUndefined();
  });
});

describe('resultados DRT calculados desde las estaciones', () => {
  it('cuenta cebos y trampas por separado, por estado, y salta las estaciones retiradas', () => {
    const estaciones = [
      estacion(1),
      estacion(2, { estado: 'CON_CONSUMO', huboConsumo: true, porcentajeConsumo: 50, cantidadReposicion: 10 }),
      estacion(3, { estado: 'CON_CONSUMO', huboConsumo: true, porcentajeConsumo: 25, cantidadReposicion: 0 }),
      estacion(4, { estado: 'SIN_ACCESO' }),
      estacion(5, { estado: 'EXTRAVIADA' }),
      estacion(6, { tipoDispositivo: 'TRAMPA_GOMA' as never }),
      estacion(7, { tipoDispositivo: 'TRAMPA_CAPTURA' as never, estado: 'CON_CONSUMO', huboConsumo: true }),
      estacion(8, { retirada: true }),
    ];
    const r = calcularResultadosDrt(estaciones);
    expect(r).toMatchObject({
      totalEstaciones: 7,
      sinActividad: 2,
      conConsumo: 2,
      conCaptura: 1,
      sinAcceso: 1,
      extraviadas: 1,
      cebosInstalados: 5,
      cebosConsumidos: 2,
      cebosRepuestos: 1,
      trampasInstaladas: 2,
      trampasActivadas: 1,
    });
  });

  it('cuenta como repuesto todo cebo con reposición, aunque no tenga consumo (p. ej. en mal estado)', () => {
    const r = calcularResultadosDrt([
      estacion(1, { estado: 'CON_CONSUMO', huboConsumo: true, porcentajeConsumo: 50, cantidadReposicion: 10 }),
      estacion(2, { estado: 'SIN_ACTIVIDAD', estadoFisico: 'MALAS_CONDICIONES', cantidadReposicion: 20 }),
      estacion(3, { estado: 'SIN_ACTIVIDAD', cantidadReposicion: 0 }),
      estacion(4, { tipoDispositivo: 'TRAMPA_GOMA' as never, cantidadReposicion: 20 }),
    ]);
    expect(r).toMatchObject({ cebosConsumidos: 1, cebosRepuestos: 2 });
  });

  it('sin estaciones todo es 0', () => {
    expect(calcularResultadosDrt([])).toMatchObject({ cebosInstalados: 0, trampasInstaladas: 0, totalEstaciones: 0 });
  });

  it('el acta toma los totales calculados salvo los corregidos a mano', () => {
    const acta = {
      planillaEstaciones: [estacion(1), estacion(2, { estado: 'CON_CONSUMO', huboConsumo: true })],
      cebosInstalados: 99,
      cebosConsumidos: 7,
    } as unknown as ActaServicioDrtBorrador;
    const calculada = aplicarResultadosCalculados(acta, []);
    expect(calculada.cebosInstalados).toBe(2);
    expect(calculada.cebosConsumidos).toBe(1);
    expect(calculada.trampasActivadas).toBe(0);

    const conManual = aplicarResultadosCalculados(acta, ['cebosConsumidos']);
    expect(conManual.cebosConsumidos).toBe(7);
    expect(conManual.cebosInstalados).toBe(2);
    // Sin cambios, devuelve el mismo objeto.
    expect(aplicarResultadosCalculados(calculada, [])).toBe(calculada);
  });
});

describe('cebo de la visita y estaciones', () => {
  it('una estación nueva copia solo lo que la visita ya tiene', () => {
    expect(ceboParaEstacion(undefined)).toEqual({});
    expect(ceboParaEstacion(CEBO_VISITA_VACIO)).toEqual({});
    expect(ceboParaEstacion(cebo())).toEqual({
      tipoCebo: 'BLOQUE_10G',
      cantidadGramos: 20,
      lote: 'L-1',
      vencimiento: '2027-05-01',
    });
  });

  it('al cambiar el cebo de la visita se actualizan las estaciones sin cebo propio y no las demás', () => {
    const anterior = cebo();
    const nuevo = cebo({ lote: 'L-2', cantidadGramos: 30 });
    const sigue = estacion(1, ceboParaEstacion(anterior));
    const vacia = estacion(2);
    const marcada = estacion(3, ceboParaEstacion(anterior));
    const distinta = estacion(4, { ...ceboParaEstacion(anterior), lote: 'L-PROPIO' });
    const trampa = estacion(5, { tipoDispositivo: 'TRAMPA_GOMA' as never });
    const resultado = propagarCeboVisita([sigue, vacia, marcada, distinta, trampa], anterior, nuevo, ['#3']);
    expect(resultado.map((e) => e.lote)).toEqual(['L-2', 'L-2', 'L-1', 'L-PROPIO', '']);
    expect(resultado[0].cantidadGramos).toBe(30);
    expect(resultado[4]).toBe(trampa);
  });

  it('al cambiar el peso base recalcula el consumo de una estación con consumo', () => {
    const anterior = cebo();
    const con = estacion(1, {
      ...ceboParaEstacion(anterior),
      estado: 'CON_CONSUMO',
      huboConsumo: true,
      porcentajeConsumo: 50,
      consumoGramos: 10,
    });
    const [r] = propagarCeboVisita([con], anterior, cebo({ cantidadGramos: 40 }), []);
    expect(r.consumoGramos).toBe(20);
  });

  it('sin cambios devuelve el mismo arreglo', () => {
    const lista = [estacion(1, ceboParaEstacion(cebo()))];
    expect(propagarCeboVisita(lista, cebo(), cebo(), [])).toBe(lista);
  });

  it('una estación sigue el cebo de la visita solo si coincide y no tiene marca propia', () => {
    const c = cebo();
    const e = estacion(1, ceboParaEstacion(c));
    expect(estacionUsaCeboVisita(e, c, [])).toBe(true);
    expect(estacionUsaCeboVisita(e, c, ['#1'])).toBe(false);
    expect(estacionUsaCeboVisita({ ...e, lote: 'otro' }, c, [])).toBe(false);
  });

  it('resume el cebo en una línea y omite lo que falta', () => {
    const etiqueta = (t: string) => (t === 'BLOQUE_10G' ? 'Bloque 10g' : t);
    expect(resumenCebo(cebo(), etiqueta)).toBe('Bloque 10g · 20 g · Lote L-1 · vence 05/2027');
    expect(resumenCebo(CEBO_VISITA_VACIO, etiqueta)).toBe('sin datos todavía');
  });

  it('faltaEnCeboVisita nombra lo primero que falta', () => {
    expect(faltaEnCeboVisita(cebo())).toBeUndefined();
    expect(faltaEnCeboVisita(CEBO_VISITA_VACIO)).toBe('la formulación');
    expect(faltaEnCeboVisita({ ...cebo(), lote: ' ' })).toBe('el lote');
    expect(faltaEnCeboVisita({ ...cebo(), vencimiento: undefined })).toBe('el vencimiento del lote');
  });
});

describe('cebo propio al cambiar la clave de una estación (ubicarla en un plano o renumerarla)', () => {
  it('la clave vieja se reemplaza por la nueva en el mismo lugar', () => {
    expect(renombrarClaveCeboPropio(['p1#1', '#2', 'p1#5'], '#2', 'p1#3')).toEqual(['p1#1', 'p1#3', 'p1#5']);
  });

  it('sin la clave vieja la lista queda igual (misma referencia)', () => {
    const propias = ['p1#1'];
    expect(renombrarClaveCeboPropio(propias, '#2', 'p1#3')).toBe(propias);
  });

  it('no duplica la clave nueva si ya figuraba', () => {
    expect(renombrarClaveCeboPropio(['#2', 'p1#3'], '#2', 'p1#3')).toEqual(['p1#3']);
  });

  it('la estación renumerada conserva su cebo propio cuando cambia el cebo de la visita', () => {
    const propio = { tipoCebo: 'PELLET' as const, cantidadGramos: 50, lote: 'PROPIO', vencimiento: '2028-01-01' };
    const sinPlano = estacion(2, propio);
    const ubicada = { ...sinPlano, numero: 3, planoId: 'p1' };
    const propias = renombrarClaveCeboPropio([claveEstacion(sinPlano)], claveEstacion(sinPlano), claveEstacion(ubicada));
    const [despues] = propagarCeboVisita([ubicada], cebo(), cebo({ lote: 'L-2' }), propias, { actualizadoEn: 'x', actualizadoPor: 'y' });
    expect(despues).toMatchObject(propio);
  });
});

describe('datos locales de la visita en el borrador', () => {
  it('un borrador viejo (sin datos) o con basura abre con los valores por defecto', () => {
    expect(normalizarDrtLocal(undefined)).toEqual({ ceboVisita: CEBO_VISITA_VACIO, ceboPropio: [], resultadosManual: [] });
    const raro = normalizarDrtLocal({ ceboVisita: { tipoCebo: 'X', lote: 5 }, ceboPropio: ['a', 2, 'p1#3'], resultadosManual: ['cebosInstalados', 'nada'] });
    expect(raro.ceboVisita.tipoCebo).toBeUndefined();
    expect(raro.ceboVisita.lote).toBe('');
    expect(raro.ceboPropio).toEqual(['#2', 'p1#3']);
    expect(raro.resultadosManual).toEqual(['cebosInstalados']);
  });

  it('se restaura lo guardado', () => {
    const guardado = { ceboVisita: cebo({ segundoLote: true, lote2: 'L-9' }), ceboPropio: ['#3'], resultadosManual: ['cebosRepuestos'] };
    expect(normalizarDrtLocal(JSON.parse(JSON.stringify(guardado)))).toEqual(guardado);
  });

  it('desde un acta anterior toma el cebo de las estaciones y marca como propias las que difieren', () => {
    const acta = {
      tipoCebo: 'PELLETS',
      planillaEstaciones: [
        estacion(1, { tipoCebo: 'PELLETS', cantidadGramos: 10, lote: 'A', vencimiento: '2027-01-01' }),
        estacion(2, { tipoCebo: 'PELLETS', cantidadGramos: 10, lote: 'A', vencimiento: '2027-01-01' }),
        estacion(3, { tipoCebo: 'PELLETS', cantidadGramos: 10, lote: 'B', vencimiento: '2027-01-01' }),
        estacion(4),
      ],
    } as unknown as ActaServicioDrtBorrador;
    const local = drtLocalDesdeActa(acta);
    expect(local.ceboVisita).toMatchObject({ tipoCebo: 'PELLETS', cantidadGramos: 10, lote: 'A', vencimiento: '2027-01-01' });
    expect(local.ceboPropio).toEqual(['#3']);
  });

  it('formato viejo (números): pasa a la clave de la estación sin plano con ese número, o a la primera que lo tenga', () => {
    const conPlano = (n: number, planoId: string) => ({ ...estacion(n), planoId });
    const planilla = [conPlano(2, 'planta'), estacion(2), conPlano(5, 'almacen'), conPlano(5, 'planta')];
    const r = normalizarDrtLocal({ ceboPropio: [2, 5, 9, 2] }, planilla);
    // 2 -> la sin plano; 5 -> la primera con ese número; 9 -> sin estación, queda sin plano; el repetido no duplica.
    expect(r.ceboPropio).toEqual(['#2', 'almacen#5', '#9']);
  });

  it('el cebo propio de la 2 de Planta no afecta a la 2 de Almacén', () => {
    const anterior = cebo();
    const nuevo = cebo({ lote: 'L-2' });
    const planta = { ...estacion(2, ceboParaEstacion(anterior)), planoId: 'planta' };
    const almacen = { ...estacion(2, ceboParaEstacion(anterior)), planoId: 'almacen' };
    const resultado = propagarCeboVisita([planta, almacen], anterior, nuevo, ['planta#2']);
    expect(resultado[0].lote).toBe('L-1');
    expect(resultado[1].lote).toBe('L-2');
    expect(estacionUsaCeboVisita(planta, anterior, ['planta#2'])).toBe(false);
    expect(estacionUsaCeboVisita(almacen, anterior, ['planta#2'])).toBe(true);
  });

  it('prellena desde el insumo raticida autorizado si trae datos y deja vacío si no', () => {
    expect(ceboVisitaDesdeInsumos(undefined)).toEqual(CEBO_VISITA_VACIO);
    expect(ceboVisitaDesdeInsumos(['uuid-solo-id'])).toEqual(CEBO_VISITA_VACIO);
    expect(ceboVisitaDesdeInsumos([{ insumoId: 'x', nombreComercial: 'Cipermetrina 25', principioActivo: 'Cipermetrina' }])).toEqual(
      CEBO_VISITA_VACIO,
    );
    const sinDatos = ceboVisitaDesdeInsumos([
      { insumoId: 'x', nombreComercial: 'DemoRaticida X', principioActivo: 'Brodifacoum' },
    ]);
    // Solo el componente activo sale del catálogo (requisito 10); el resto queda vacío.
    expect(sinDatos).toEqual({ ...CEBO_VISITA_VACIO, componenteActivo: 'Brodifacoum' });
    // Bloque sin gramaje explícito infiere BLOQUE_10G por defecto; 5 g conserva BLOQUE_5G.
    expect(
      ceboVisitaDesdeInsumos([{ insumoId: 'x', nombreComercial: 'DemoRaticida Bloque B', principioActivo: 'Brodifacoum' }]).tipoCebo,
    ).toBe('BLOQUE_10G');
    expect(
      ceboVisitaDesdeInsumos([
        { insumoId: 'x', nombreComercial: 'DemoRaticida', principioActivo: 'Brodifacoum', presentacion: 'BLOQUE' } as never,
      ]).tipoCebo,
    ).toBe('BLOQUE_10G');
    expect(
      ceboVisitaDesdeInsumos([
        { insumoId: 'x', nombreComercial: 'DemoRaticida Bloque 5 g', principioActivo: 'Brodifacoum' },
      ]).tipoCebo,
    ).toBe('BLOQUE_5G');
    const conDatos = ceboVisitaDesdeInsumos([
      {
        insumoId: 'x',
        nombreComercial: 'DemoRaticida Bloque B',
        principioActivo: 'Brodifacoum',
        dosisReferencial: '1 bloque 10 g (20 g) por estación',
        lote: 'L-CAT',
        vencimiento: '2027-08-31',
        presentacion: 'BLOQUE',
      } as never,
    ]);
    expect(conDatos).toMatchObject({ tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L-CAT', vencimiento: '2027-08-31' });
  });

  it('toma el cebo de la última visita (§8.2) y el lote único vigente del inventario (D2a-2)', () => {
    const raticida = { insumoId: 'x', nombreComercial: 'DemoRaticida X', principioActivo: 'Brodifacoum' };
    const previo = { tipoCebo: 'BLOQUE_10G', componenteActivo: 'Brodifacoum', cantidadGramos: 20, lote: 'L-PREVIO', vencimiento: '2027-01-31' };

    // Sin inventario descargado: el de la última visita.
    expect(ceboVisitaDesdeInsumos([raticida], previo, '2026-12-01')).toMatchObject({
      tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L-PREVIO', vencimiento: '2027-01-31',
    });
    // Con un solo lote vigente en inventario: ese, con su vencimiento.
    const conInventario = { ...raticida, lotesDisponibles: [{ lote: 'L-NUEVO', cantidadDisponible: 40, unidadMedida: 'BLOQUE', fechaVencimiento: '2027-09-30' }] };
    expect(ceboVisitaDesdeInsumos([conInventario], previo, '2026-12-01')).toMatchObject({ lote: 'L-NUEVO', vencimiento: '2027-09-30', tipoCebo: 'BLOQUE_10G' });
    // Una formulación que ya no existe se ignora.
    expect(ceboVisitaDesdeInsumos([raticida], { ...previo, tipoCebo: 'RARO' }, '2026-12-01').tipoCebo).toBeUndefined();
  });

  it('lista principios activos únicos de los raticidas autorizados', () => {
    expect(
      componentesRaticidaAutorizados([
        'solo-id',
        { insumoId: 'i1', nombreComercial: 'Cipermetrina 25', principioActivo: 'Cipermetrina' },
        { insumoId: 'r1', nombreComercial: 'Klerat Bloque', principioActivo: 'Brodifacoum' },
        { insumoId: 'r2', nombreComercial: 'Otro Brodifacoum', principioActivo: 'brodifacoum ' },
        { insumoId: 'r3', nombreComercial: 'Roemat Bloque', principioActivo: 'Bromadiolona' },
        { insumoId: 'r4', nombreComercial: 'Raticida sin principio' },
      ]),
    ).toEqual(['Brodifacoum', 'Bromadiolona']);
    expect(componentesRaticidaAutorizados(undefined)).toEqual([]);
  });
});

describe('hallazgos por tipo de servicio', () => {
  it('un DRT no ofrece hallazgos de insectos; un DSS no ofrece los de roedores', () => {
    const drt = hallazgosParaServicio('DRT');
    expect(drt).toContain('Actividad de roedores en área perimetral');
    expect(drt.some((h) => /insectos/i.test(h))).toBe(false);
    const dss = hallazgosParaServicio('DSS');
    expect(dss).toContain('Presencia de insectos rastreros en trastienda');
    expect(dss.some((h) => /roedores/i.test(h))).toBe(false);
    // Los hallazgos generales se ofrecen siempre.
    expect(drt).toContain('Sin incidencias / Inspección conforme');
    expect(hallazgosParaServicio('LRA')).toContain('Residuos orgánicos acumulados');
  });

  it('conserva un hallazgo ya marcado aunque no corresponda, para poder quitarlo', () => {
    expect(hallazgosParaServicio('DRT', ['Presencia de insectos rastreros en trastienda'])).toContain(
      'Presencia de insectos rastreros en trastienda',
    );
  });
});

describe('nivel de infestación sugerido por el consumo (D2a-11)', () => {
  const NIVELES = ['Nulo', 'Bajo', 'Moderado', 'Alto'];
  const est = (numero: number, estado: ItemEstacionPlanilla['estado'], extra: Partial<ItemEstacionPlanilla> = {}): ItemEstacionPlanilla =>
    ({ numero, estado, ...extra });
  const estaciones = (activas: number, total: number) =>
    Array.from({ length: total }, (_, i) => est(i + 1, i < activas ? 'CON_CONSUMO' : 'SIN_ACTIVIDAD'));

  it.each([
    [0, 10, 'Nulo'],
    [1, 10, 'Bajo'],
    [3, 10, 'Moderado'],
    [4, 10, 'Alto'],
  ])('%i de %i estaciones con actividad sugieren «%s»', (activas, total, nivel) => {
    expect(nivelInfestacionSugerido(estaciones(activas, total), NIVELES, false)).toMatchObject({ nivel, activas, evaluadas: total });
  });

  it('no cuenta estaciones sin acceso, extraviadas ni retiradas; sin estaciones o en la instalación no sugiere', () => {
    const lista = [est(1, 'CON_CONSUMO'), est(2, 'SIN_ACCESO'), est(3, 'EXTRAVIADA'), est(4, 'CON_CONSUMO', { retirada: true }), est(5, 'SIN_ACTIVIDAD')];
    expect(nivelInfestacionSugerido(lista, NIVELES, false)).toMatchObject({ nivel: 'Alto', activas: 1, evaluadas: 2 });
    expect(nivelInfestacionSugerido([], NIVELES, false)).toBeUndefined();
    expect(nivelInfestacionSugerido(estaciones(1, 3), NIVELES, true)).toBeUndefined();
  });

  it('usa las opciones del catálogo («Medio» en lugar de «Moderado»); sin opción equivalente no sugiere', () => {
    expect(nivelInfestacionSugerido(estaciones(2, 10), ['Nulo', 'Bajo', 'Medio', 'Alto'], false)?.nivel).toBe('Medio');
    expect(nivelInfestacionSugerido(estaciones(2, 10), ['Leve', 'Grave'], false)).toBeUndefined();
  });

  it('propone el nivel mientras el técnico no elija otro; su elección no se pisa', () => {
    const f = { tipoServicio: 'DRT' as const, nivelInfestacion: '', drtLocal: { ...DRT_LOCAL_VACIO } };
    const propuesto = proponerNivelInfestacionDrt(f, { planillaEstaciones: estaciones(1, 10), primeraVisita: false }, NIVELES);
    expect(propuesto).toMatchObject({ nivelInfestacion: 'Bajo', drtLocal: { nivelSugerido: 'Bajo' } });
    const masActividad = proponerNivelInfestacionDrt(propuesto, { planillaEstaciones: estaciones(5, 10), primeraVisita: false }, NIVELES);
    expect(masActividad.nivelInfestacion).toBe('Alto');
    const elegido = { ...masActividad, nivelInfestacion: 'Moderado' };
    expect(proponerNivelInfestacionDrt(elegido, { planillaEstaciones: estaciones(0, 10), primeraVisita: false }, NIVELES)).toBe(elegido);
  });
});
