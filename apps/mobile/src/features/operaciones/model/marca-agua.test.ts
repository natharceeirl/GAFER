import { beforeEach, describe, expect, it, vi } from 'vitest';
import { offscreen } from '../../../test-utils/mocks/react-native-skia';
import * as logModulo from '../../../shared/log';
import {
  calcularGeometriaMarca,
  elegirFechaMarca,
  formatearFechaMarca,
  marcarFotoSegura,
  marcadorSkia,
  parsearFechaExif,
  textoMarcaAgua,
} from './marca-agua';

const ahora = new Date(2026, 11, 4, 9, 5, 0);
const foto = { uri: 'file:///x/foto.png', nombre: 'foto.png', mimeType: 'image/png', buffer: new Uint8Array([1, 2, 3]) };
const ctx = { sedeNombre: 'Planta Norte', tipoServicioNombre: 'Desratización', ahora };

describe('marca de agua: funciones puras', () => {
  it('formatea DD/MM/AAAA HH:mm con ceros', () => {
    expect(formatearFechaMarca(ahora)).toBe('04/12/2026 09:05');
  });

  it('parsea EXIF válido como hora local y rechaza inválidos', () => {
    const f = parsearFechaExif('2025:03:07 14:30:59');
    expect(f && [f.getFullYear(), f.getMonth(), f.getDate(), f.getHours(), f.getMinutes()]).toEqual([2025, 2, 7, 14, 30]);
    expect(parsearFechaExif('0000:00:00 00:00:00')).toBeNull();
    expect(parsearFechaExif('2025:02:31 10:00:00')).toBeNull();
    expect(parsearFechaExif(undefined)).toBeNull();
    expect(parsearFechaExif('basura')).toBeNull();
  });

  it('cámara usa la captura aunque haya EXIF; galería usa EXIF y se marca; sin EXIF cae a ahora', () => {
    expect(elegirFechaMarca('CAMARA', '2025:03:07 14:30:59', ahora)).toEqual({ fecha: ahora, deGaleria: false });
    const g = elegirFechaMarca('GALERIA', '2025:03:07 14:30:59', ahora);
    expect(g.deGaleria).toBe(true);
    expect(formatearFechaMarca(g.fecha)).toBe('07/03/2025 14:30');
    expect(elegirFechaMarca('GALERIA', undefined, ahora)).toEqual({ fecha: ahora, deGaleria: false });
  });

  it('compone las líneas de texto', () => {
    expect(textoMarcaAgua({ fecha: ahora, deGaleria: false }, 'Planta Norte', 'DRT')).toEqual({
      linea1: '04/12/2026 09:05',
      linea2: 'Planta Norte · DRT',
    });
    expect(textoMarcaAgua({ fecha: ahora, deGaleria: true }, ' ', 'DRT').linea1).toBe('04/12/2026 09:05 (galería)');
    expect(textoMarcaAgua({ fecha: ahora, deGaleria: true }, ' ', 'DRT').linea2).toBe('DRT');
  });

  it('escala el lado mayor a 1600 sin ampliar y el texto es proporcional al ancho', () => {
    const grande = calcularGeometriaMarca(4000, 3000);
    expect([grande.anchoSalida, grande.altoSalida]).toEqual([1600, 1200]);
    const vertical = calcularGeometriaMarca(3000, 4000);
    expect([vertical.anchoSalida, vertical.altoSalida]).toEqual([1200, 1600]);
    const chica = calcularGeometriaMarca(800, 600);
    expect([chica.anchoSalida, chica.altoSalida]).toEqual([800, 600]);
    expect(grande.tamanoTexto1).toBeGreaterThan(chica.tamanoTexto1);
    expect(grande.alturaFranja).toBeLessThan(grande.altoSalida / 4);
  });
});

describe('marca de agua: render Skia (doble)', () => {
  beforeEach(() => {
    offscreen.imagenDecodificada = true;
    offscreen.ancho = 4000;
    offscreen.alto = 3000;
    offscreen.ultimaSuperficie = null;
    vi.restoreAllMocks();
  });

  it('dibuja imagen, franja, logo y textos; exporta JPEG calidad 80 a 1600 px', async () => {
    const r = await marcadorSkia.marcar({ ...foto, origen: 'GALERIA', exifFechaOriginal: '2025:03:07 14:30:59' }, 'GALERIA', ctx);
    const s = offscreen.ultimaSuperficie!;
    expect([s.ancho, s.alto]).toEqual([1600, 1200]);
    expect(s.calidad).toBe(80);
    expect(s.operaciones.map((o) => o.tipo)).toEqual(['imagen', 'rect', 'rect', 'texto', 'texto', 'texto']);
    const textos = s.operaciones.filter((o) => o.tipo === 'texto').map((o) => o.args[0]);
    expect(textos).toEqual(['GAFER', '07/03/2025 14:30 (galería)', 'Planta Norte · Desratización']);
    expect(r.mimeType).toBe('image/jpeg');
    expect(r.nombre).toBe('foto.jpg');
    expect(r.buffer).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    expect(r.base64).toBeUndefined();
  });

  it('si el render falla devuelve la foto original y lo registra', async () => {
    offscreen.imagenDecodificada = false;
    const warn = vi.spyOn(logModulo.log, 'warn');
    const r = await marcarFotoSegura(foto, 'CAMARA', ctx);
    expect(r).toBe(foto);
    expect(warn).toHaveBeenCalledOnce();
  });
});
