import { describe, expect, it } from 'vitest';
import {
  EstacionSchema,
  EstadoVisitaEstacionSchema,
  LEYENDA_ESTADO_VISITA,
  LEYENDA_TIPO_DISPOSITIVO,
  TIPOS_DISPOSITIVO,
  TipoDispositivoElegibleSchema,
  TipoDispositivoSchema,
  estadoVisitaDe,
  estadoVisitaDeEstacion,
  resolverTipoDispositivo,
  tipoDispositivoDeEstacion,
  tipoDispositivoDesdeTipoEstacion,
  tipoEstacionDe,
} from './estacion';

const valida = {
  id: '11111111-1111-1111-1111-111111111111',
  numero: 12,
  tipoEstacion: 'CEBO_RATICIDA',
  colorIcono: 'ROJO',
  colorAura: 'VERDE',
} as const;

describe('EstacionSchema', () => {
  it('acepta una estación válida con aura VERDE', () => {
    expect(EstacionSchema.safeParse(valida).success).toBe(true);
  });

  it('rechaza un colorAura fuera del dominio conocido', () => {
    expect(EstacionSchema.safeParse({ ...valida, colorAura: 'AZUL' }).success).toBe(false);
  });

  it('rechaza número de estación negativo', () => {
    expect(EstacionSchema.safeParse({ ...valida, numero: -1, colorIcono: 'VERDE', colorAura: 'SIN_COLOR' }).success).toBe(false);
  });

  it('acepta cebo raticida (círculo) y otra trampa (cuadrado)', () => {
    expect(EstacionSchema.safeParse({ ...valida, tipoEstacion: 'CEBO_RATICIDA' }).success).toBe(true);
    expect(EstacionSchema.safeParse({ ...valida, tipoEstacion: 'TRAMPA_MECANICA' }).success).toBe(true);
  });

  it('rechaza una estación sin tipo o con un tipo desconocido', () => {
    const { tipoEstacion: _omitido, ...sinTipo } = valida;
    expect(EstacionSchema.safeParse(sinTipo).success).toBe(false);
    expect(EstacionSchema.safeParse({ ...valida, tipoEstacion: 'PEGAMENTO' }).success).toBe(false);
  });

  it('acepta el tipo de dispositivo y el estado en la visita; ambos opcionales para los reportes ya congelados', () => {
    expect(EstacionSchema.safeParse({ ...valida, tipoDispositivo: 'TRAMPA_GOLPE', estadoVisita: 'SIN_INSPECCION' }).success).toBe(true);
    expect(EstacionSchema.safeParse(valida).success).toBe(true);
    expect(EstacionSchema.safeParse({ ...valida, estadoVisita: 'ROTA' }).success).toBe(false);
    expect(EstacionSchema.safeParse({ ...valida, tipoDispositivo: 'JAULA' }).success).toBe(false);
  });
});

describe('GAF-102 · tipo de dispositivo', () => {
  it('ofrece al técnico los 4 tipos de la leyenda de GAFER, en orden', () => {
    expect(TIPOS_DISPOSITIVO).toEqual(['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA']);
    expect(TipoDispositivoElegibleSchema.safeParse('TRAMPA_SIN_ESPECIFICAR').success).toBe(false);
  });

  it('admite en el mapa la trampa sin especificar de las estaciones anteriores', () => {
    expect(TipoDispositivoSchema.safeParse('TRAMPA_SIN_ESPECIFICAR').success).toBe(true);
    expect(TipoDispositivoSchema.safeParse('JAULA').success).toBe(false);
  });

  it('lleva el tipo de estación anterior (círculo o cuadrado) a un tipo de dispositivo', () => {
    expect(tipoDispositivoDesdeTipoEstacion('CEBO_RATICIDA')).toBe('CEBO_RATICIDA');
    // "Trampa mecánica" era cualquier otra trampa (§5.2): no se sabe cuál, y no se inventa.
    expect(tipoDispositivoDesdeTipoEstacion('TRAMPA_MECANICA')).toBe('TRAMPA_SIN_ESPECIFICAR');
  });

  it('deriva la forma anterior del tipo de dispositivo: solo el cebo raticida es círculo', () => {
    expect(tipoEstacionDe('CEBO_RATICIDA')).toBe('CEBO_RATICIDA');
    for (const t of ['TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR'] as const) {
      expect(tipoEstacionDe(t)).toBe('TRAMPA_MECANICA');
    }
  });

  describe('resolverTipoDispositivo', () => {
    it('usa el tipo de dispositivo declarado aunque la estación tuviera otro', () => {
      expect(resolverTipoDispositivo({ tipoDispositivo: 'TRAMPA_GOMA' }, 'CEBO_RATICIDA')).toBe('TRAMPA_GOMA');
      expect(resolverTipoDispositivo({ tipoDispositivo: 'TRAMPA_GOLPE', tipoEstacion: 'CEBO_RATICIDA' })).toBe('TRAMPA_GOLPE');
    });

    it('sin tipo declarado conserva el que la estación ya tenía', () => {
      expect(resolverTipoDispositivo({}, 'TRAMPA_CAPTURA')).toBe('TRAMPA_CAPTURA');
      expect(resolverTipoDispositivo({})).toBeUndefined();
    });

    it('una app anterior que solo envía la forma conserva el tipo si la forma coincide', () => {
      expect(resolverTipoDispositivo({ tipoEstacion: 'TRAMPA_MECANICA' }, 'TRAMPA_GOMA')).toBe('TRAMPA_GOMA');
      expect(resolverTipoDispositivo({ tipoEstacion: 'CEBO_RATICIDA' }, 'CEBO_RATICIDA')).toBe('CEBO_RATICIDA');
    });

    it('una app anterior que cambia la forma o instala una estación toma el tipo de esa forma', () => {
      expect(resolverTipoDispositivo({ tipoEstacion: 'CEBO_RATICIDA' }, 'TRAMPA_GOMA')).toBe('CEBO_RATICIDA');
      expect(resolverTipoDispositivo({ tipoEstacion: 'TRAMPA_MECANICA' }, 'CEBO_RATICIDA')).toBe('TRAMPA_SIN_ESPECIFICAR');
      expect(resolverTipoDispositivo({ tipoEstacion: 'TRAMPA_MECANICA' })).toBe('TRAMPA_SIN_ESPECIFICAR');
    });
  });
});

describe('GAF-102 · estado de la estación en la visita', () => {
  const sinConsumo = { huboConsumo: false } as const;

  it('tiene los 4 estados de la leyenda de GAFER', () => {
    expect(EstadoVisitaEstacionSchema.options).toEqual(['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION', 'CAMBIO_CEBO']);
  });

  it('sin consumo y en buen estado: sin actividad', () => {
    expect(estadoVisitaDe(sinConsumo)).toBe('SIN_ACTIVIDAD');
    expect(estadoVisitaDe({ ...sinConsumo, estadoFisico: 'BUENAS_CONDICIONES', estadoEstacion: 'SIN_ACTIVIDAD' })).toBe('SIN_ACTIVIDAD');
  });

  it('con consumo (cebo consumido o trampa con captura): con actividad', () => {
    expect(estadoVisitaDe({ huboConsumo: true })).toBe('CON_ACTIVIDAD');
    expect(estadoVisitaDe({ huboConsumo: false, estadoEstacion: 'CON_CONSUMO' })).toBe('CON_ACTIVIDAD');
  });

  it('sin acceso o extraviada: sin inspección', () => {
    expect(estadoVisitaDe({ ...sinConsumo, estadoEstacion: 'SIN_ACCESO' })).toBe('SIN_INSPECCION');
    expect(estadoVisitaDe({ ...sinConsumo, estadoEstacion: 'EXTRAVIADA' })).toBe('SIN_INSPECCION');
  });

  it('en malas condiciones y sin consumo: cambio de cebo por mal estado', () => {
    expect(estadoVisitaDe({ ...sinConsumo, estadoFisico: 'MALAS_CONDICIONES' })).toBe('CAMBIO_CEBO');
  });

  it('precedencia: sin inspección > con actividad > cambio de cebo > sin actividad', () => {
    expect(estadoVisitaDe({ huboConsumo: true, estadoFisico: 'MALAS_CONDICIONES', estadoEstacion: 'SIN_ACCESO' })).toBe('SIN_INSPECCION');
    expect(estadoVisitaDe({ huboConsumo: true, estadoFisico: 'MALAS_CONDICIONES' })).toBe('CON_ACTIVIDAD');
    expect(estadoVisitaDe({ huboConsumo: false, estadoFisico: 'MALAS_CONDICIONES', estadoEstacion: 'EXTRAVIADA' })).toBe('SIN_INSPECCION');
  });

  it('la visita de instalación (sin inspección registrada) queda sin actividad: el cebo es nuevo', () => {
    expect(estadoVisitaDe(null)).toBe('SIN_ACTIVIDAD');
  });

  it('el estado de las estaciones guardadas antes de GAF-102 se lee del ícono', () => {
    expect(estadoVisitaDeEstacion({ colorIcono: 'ROJO' })).toBe('CON_ACTIVIDAD');
    expect(estadoVisitaDeEstacion({ colorIcono: 'VERDE' })).toBe('SIN_ACTIVIDAD');
    expect(estadoVisitaDeEstacion({ colorIcono: 'VERDE', estadoVisita: 'CAMBIO_CEBO' })).toBe('CAMBIO_CEBO');
  });

  it('el tipo de las estaciones guardadas antes de GAF-102 se lee de su forma', () => {
    expect(tipoDispositivoDeEstacion({ tipoEstacion: 'TRAMPA_MECANICA' })).toBe('TRAMPA_SIN_ESPECIFICAR');
    expect(tipoDispositivoDeEstacion({ tipoEstacion: 'TRAMPA_MECANICA', tipoDispositivo: 'TRAMPA_GOMA' })).toBe('TRAMPA_GOMA');
  });
});

describe('GAF-102 · leyenda', () => {
  it('nombra y colorea cada tipo y cada estado, en el orden de la leyenda', () => {
    expect(LEYENDA_TIPO_DISPOSITIVO.CEBO_RATICIDA).toEqual({ texto: 'Cebo raticida', color: expect.stringMatching(/^#[0-9a-f]{6}$/) });
    expect(Object.keys(LEYENDA_TIPO_DISPOSITIVO)).toEqual([...TipoDispositivoSchema.options]);
    expect(Object.keys(LEYENDA_ESTADO_VISITA)).toEqual([...EstadoVisitaEstacionSchema.options]);
    expect(LEYENDA_ESTADO_VISITA.CAMBIO_CEBO.texto).toBe('Cambio de cebo por mal estado');
    for (const { color } of [...Object.values(LEYENDA_TIPO_DISPOSITIVO), ...Object.values(LEYENDA_ESTADO_VISITA)]) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
