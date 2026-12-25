import { describe, expect, it } from 'vitest';
import {
  CrearReporteRoedoresSchema,
  ReporteRoedoresCreadoSchema,
  HISTORIAL_REPORTE_ROEDORES,
  ReporteRoedoresSchema,
  type ReporteRoedores,
} from './reporte-roedores';

const PROYECTO = '11111111-1111-4111-8111-111111111111';
const VISITA = '22222222-2222-4222-8222-222222222222';

const inspeccion = (fecha: string, huboConsumo: boolean) => ({
  fecha,
  tipoCebo: 'Bloque',
  cantidadGramos: 20,
  lote: 'L-1',
  vencimiento: '2027-01-01',
  huboConsumo,
});

function reporte(extra: Partial<ReporteRoedores> = {}): ReporteRoedores {
  return {
    version: 1,
    proyectoId: PROYECTO,
    visitaId: VISITA,
    fechaVisita: '2026-03-04',
    periodo: { desde: '2026-03-01', hasta: '2026-03-04' },
    planos: [
      {
        planoId: 'plano-1',
        nombre: 'Planta baja',
        puntos: [
          { x: 0, y: 0 },
          { x: 320, y: 0 },
          { x: 320, y: 256 },
        ],
        cerrado: true,
        estaciones: [
          {
            estacion: { id: '33333333-3333-4333-8333-333333333333', numero: 1, tipoEstacion: 'CEBO_RATICIDA', colorIcono: 'ROJO', colorAura: 'AMARILLO' },
            posicion: { x: 64, y: 64 },
            historial: [inspeccion('2026-03-02', true), inspeccion('2026-03-03', true)],
          },
        ],
        resumen: {
          estaciones: 1,
          circulos: 1,
          cuadrados: 0,
          icono: { VERDE: 0, ROJO: 1 },
          aura: { SIN_COLOR: 0, VERDE: 0, AMARILLO: 1, NARANJA: 0, ROJO: 0 },
          desde: '2026-03-01',
          hasta: '2026-03-04',
        },
        irradiacion: [
          {
            estacionId: '33333333-3333-4333-8333-333333333333',
            posicion: { x: 64, y: 64 },
            colorAura: 'AMARILLO',
            radio: 100,
            intensidad: 0.22,
          },
        ],
      },
    ],
    planosSinRegistro: [],
    ...extra,
  };
}

describe('CrearReporteRoedoresSchema', () => {
  it('pide el proyecto y, opcionalmente, la visita del reporte', () => {
    expect(CrearReporteRoedoresSchema.parse({ proyectoId: PROYECTO, visitaId: VISITA })).toEqual({ proyectoId: PROYECTO, visitaId: VISITA });
    expect(CrearReporteRoedoresSchema.parse({ proyectoId: PROYECTO })).toEqual({ proyectoId: PROYECTO });
  });

  it('rechaza un proyecto o una visita que no son UUID, nombrando el campo', () => {
    const sinProyecto = CrearReporteRoedoresSchema.safeParse({});
    expect(sinProyecto.success).toBe(false);
    expect(sinProyecto.error?.issues[0]).toMatchObject({ path: ['proyectoId'], message: 'El campo proyectoId es obligatorio' });

    const visitaMala = CrearReporteRoedoresSchema.safeParse({ proyectoId: PROYECTO, visitaId: 'v1' });
    expect(visitaMala.success).toBe(false);
    expect(visitaMala.error?.issues[0]).toMatchObject({ path: ['visitaId'], message: 'El visitaId debe ser un UUID válido' });
  });
});

describe('ReporteRoedoresSchema (datos congelados del reporte)', () => {
  it('acepta el mapa de cada plano con su resumen, su irradiación y el historial de cada estación', () => {
    expect(ReporteRoedoresSchema.parse(reporte())).toEqual(reporte());
  });

  it('el historial de consumo de una estación lleva a lo sumo las últimas 4 inspecciones', () => {
    expect(HISTORIAL_REPORTE_ROEDORES).toBe(4);
    const base = reporte();
    const cinco = ['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05'].map((f) => inspeccion(f, false));
    const conCinco = { ...base, planos: [{ ...base.planos[0], estaciones: [{ ...base.planos[0].estaciones[0], historial: cinco }] }] };
    expect(ReporteRoedoresSchema.safeParse(conCinco).success).toBe(false);
  });

  it('exige al menos un plano con registro en la visita', () => {
    expect(ReporteRoedoresSchema.safeParse(reporte({ planos: [] })).success).toBe(false);
  });

  it('un reporte congelado antes de GAF-101 (sin imagen en sus planos) sigue siendo válido: se dibuja sobre la cuadrícula', () => {
    const datos = ReporteRoedoresSchema.parse(reporte());
    expect(datos.planos[0].imagen).toBeUndefined();
  });

  it('congela la versión de la imagen del plano que aplica a la visita y la posición relativa de cada estación sobre ella', () => {
    const base = reporte();
    const imagen = {
      version: 2,
      storageKey: 'planos/plano-1/44444444-4444-4444-8444-444444444444.png',
      contentType: 'image/png' as const,
      vigenteDesde: '2026-03-01',
      ubicaciones: [{ estacionId: '33333333-3333-4333-8333-333333333333', posicion: { x: 0.25, y: 0.75 } }],
    };
    const conImagen = { ...base, planos: [{ ...base.planos[0], imagen }] };
    expect(ReporteRoedoresSchema.parse(conImagen).planos[0].imagen).toEqual(imagen);
    const sinImagen = { ...base, planos: [{ ...base.planos[0], imagen: null }] };
    expect(ReporteRoedoresSchema.parse(sinImagen).planos[0].imagen).toBeNull();
  });

  it('rechaza una imagen congelada con una posición fuera de la imagen o con un formato que no es PNG ni JPEG', () => {
    const base = reporte();
    const imagen = {
      version: 1,
      storageKey: 'planos/plano-1/a.png',
      contentType: 'image/png',
      vigenteDesde: '2026-03-01',
      ubicaciones: [{ estacionId: 'e1', posicion: { x: 1.2, y: 0.5 } }],
    };
    const fuera = { ...base, planos: [{ ...base.planos[0], imagen }] };
    expect(ReporteRoedoresSchema.safeParse(fuera).success).toBe(false);
    const gif = { ...base, planos: [{ ...base.planos[0], imagen: { ...imagen, contentType: 'image/gif', ubicaciones: [] } }] };
    expect(ReporteRoedoresSchema.safeParse(gif).success).toBe(false);
  });

  it('solo admite la versión 1 del formato', () => {
    expect(ReporteRoedoresSchema.safeParse({ ...reporte(), version: 2 }).success).toBe(false);
  });
});

describe('GAF-102 · leyenda de tipos y estados en el reporte', () => {
  it('pide opcionalmente si el reporte lleva el aura', () => {
    expect(CrearReporteRoedoresSchema.parse({ proyectoId: PROYECTO, incluirAura: false })).toEqual({ proyectoId: PROYECTO, incluirAura: false });
    expect(CrearReporteRoedoresSchema.safeParse({ proyectoId: PROYECTO, incluirAura: 'no' }).success).toBe(false);
  });

  it('congela cómo se dibujan los marcadores y si se muestra el aura; los reportes anteriores no lo traen', () => {
    const conPresentacion = reporte({ presentacion: { marcador: 'TIPO_Y_ESTADO', aura: false } });
    expect(ReporteRoedoresSchema.parse(conPresentacion).presentacion).toEqual({ marcador: 'TIPO_Y_ESTADO', aura: false });
    expect(ReporteRoedoresSchema.parse(reporte()).presentacion).toBeUndefined();
  });

  it('el resumen puede contar las estaciones por tipo de dispositivo y por estado', () => {
    const base = reporte();
    const resumen = {
      ...base.planos[0].resumen,
      porTipo: { CEBO_RATICIDA: 1, TRAMPA_GOMA: 0, TRAMPA_GOLPE: 0, TRAMPA_CAPTURA: 0, TRAMPA_SIN_ESPECIFICAR: 0 },
      porEstado: { SIN_ACTIVIDAD: 0, CON_ACTIVIDAD: 1, SIN_INSPECCION: 0, CAMBIO_CEBO: 0 },
    };
    const datos = ReporteRoedoresSchema.parse({ ...base, planos: [{ ...base.planos[0], resumen }] });
    expect(datos.planos[0].resumen.porEstado).toEqual(resumen.porEstado);
    expect(datos.planos[0].resumen.porTipo?.CEBO_RATICIDA).toBe(1);
  });
});

describe('ReporteRoedoresCreadoSchema', () => {
  it('el reporte recién creado queda en revisión sin número ni código: se asignan al aprobarlo (spec §2)', () => {
    const creado = { id: '11111111-1111-4111-8111-111111111111', codigo: null, numeroCorrelativo: null, estado: 'ENVIADO_A_REVISION', visitaId: 'v4', fechaVisita: '2026-02-04' };
    expect(ReporteRoedoresCreadoSchema.parse(creado)).toEqual(creado);
  });
});
