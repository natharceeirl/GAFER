import { describe, expect, it } from 'vitest';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import type { MarcadorMapa } from '../../model/mapa-estaciones';
import type { OperacionDibujo } from '../../../../test-utils/mocks/react-native-skia';
import { colorNumeroMarcador, colorRellenoMarcador, COLOR_ICONO, crearPictureMarcadores } from './mapa-dibujo';

const RECT = { x: 0, y: 0, ancho: 400, alto: 200 };

const marcador = (extra: Partial<MarcadorMapa> = {}): MarcadorMapa => ({
  numero: 1,
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 0.5, y: 0.5 },
  colorIcono: 'VERDE',
  colorAura: 'SIN_COLOR',
  tipoDispositivo: 'CEBO_RATICIDA',
  enBorrador: false,
  reubicada: false,
  ...extra,
});

const operaciones = (m: MarcadorMapa[]) =>
  (crearPictureMarcadores(m, RECT, null, null, 400, 200) as unknown as { operaciones: OperacionDibujo[] }).operaciones;

describe('marcadores del plano con la leyenda de GAFER', () => {
  it('rellena el círculo según el estado en la visita y dibuja el triángulo del tipo de dispositivo', () => {
    for (const tipo of ['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR'] as const) {
      for (const estado of ['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION', 'CAMBIO_CEBO'] as const) {
        const ops = operaciones([marcador({ tipoDispositivo: tipo, estadoVisita: estado })]).filter((o) => o.estilo === 0);
        expect(ops.find((o) => o.tipo === 'ruta')?.color).toBe(LEYENDA_TIPO_DISPOSITIVO[tipo].color);
        expect(ops.find((o) => o.tipo === 'circulo')?.color).toBe(LEYENDA_ESTADO_VISITA[estado].color);
      }
    }
  });

  it('sin estado del servidor usa el color del ícono, como antes', () => {
    expect(colorRellenoMarcador(marcador({ colorIcono: 'ROJO' }))).toBe(COLOR_ICONO.ROJO);
    const ops = operaciones([marcador({ colorIcono: 'VERDE' })]).filter((o) => o.estilo === 0 && o.tipo === 'circulo');
    expect(ops[0].color).toBe(COLOR_ICONO.VERDE);
  });

  it('el número se lee en oscuro sobre los estados claros y en blanco sobre los demás', () => {
    expect(colorNumeroMarcador({ estadoVisita: 'SIN_INSPECCION' })).toBe('#1c1c1c');
    expect(colorNumeroMarcador({ estadoVisita: 'CAMBIO_CEBO' })).toBe('#1c1c1c');
    expect(colorNumeroMarcador({ estadoVisita: 'CON_ACTIVIDAD' })).toBe('#ffffff');
    expect(colorNumeroMarcador({})).toBe('#ffffff');
  });
});
