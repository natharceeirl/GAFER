import { inflateSync } from 'zlib';
import { aleatorio, crc32, dibujarFirma, dibujarFotoEvidencia, dibujarPlanoPlanta, Lienzo, PLANO_DEMO } from './imagenes-demo';
import { esImagenFirma } from '../../../documentos/domain/firma-imagen';

/** Lee un PNG RGB de 8 bits sin filtros (el que produce Lienzo) y devuelve sus dimensiones y píxeles. */
function leerPng(png: Buffer) {
  const ancho = png.readUInt32BE(16);
  const alto = png.readUInt32BE(20);
  const datos: Buffer[] = [];
  let i = 8;
  while (i < png.length) {
    const largo = png.readUInt32BE(i);
    const tipo = png.subarray(i + 4, i + 8).toString('ascii');
    const cuerpo = png.subarray(i + 8, i + 8 + largo);
    expect(png.readUInt32BE(i + 8 + largo)).toBe(crc32(png.subarray(i + 4, i + 8 + largo)));
    if (tipo === 'IDAT') datos.push(cuerpo);
    i += 12 + largo;
  }
  const filas = inflateSync(Buffer.concat(datos));
  const pixel = (x: number, y: number) => {
    const base = y * (ancho * 3 + 1) + 1 + x * 3;
    return [filas[base], filas[base + 1], filas[base + 2]];
  };
  return { ancho, alto, filas, pixel };
}

describe('imagenes-demo (PNG ficticios del seed de operación)', () => {
  it('crc32 coincide con el valor de referencia', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });

  it('el lienzo produce un PNG válido con los píxeles dibujados', () => {
    const lienzo = new Lienzo(4, 3, [255, 255, 255]);
    lienzo.rectangulo(1, 1, 2, 1, [10, 20, 30]);
    const png = leerPng(lienzo.aPng());

    expect([png.ancho, png.alto]).toEqual([4, 3]);
    expect(png.filas.length).toBe((4 * 3 + 1) * 3);
    expect(png.pixel(0, 0)).toEqual([255, 255, 255]);
    expect(png.pixel(1, 1)).toEqual([10, 20, 30]);
    expect(png.pixel(2, 1)).toEqual([10, 20, 30]);
    expect(png.pixel(3, 1)).toEqual([255, 255, 255]);
  });

  it('rechaza dimensiones inválidas', () => {
    expect(() => new Lienzo(0, 10)).toThrow(RangeError);
  });

  it('el plano de planta tiene el tamaño declarado y muros oscuros en el perímetro', () => {
    const png = leerPng(dibujarPlanoPlanta());
    expect([png.ancho, png.alto]).toEqual([PLANO_DEMO.ancho, PLANO_DEMO.alto]);
    const [r] = png.pixel(40, 100);
    expect(r).toBeLessThan(100);
  });

  it('fotos y firmas son PNG que el PDF acepta y son deterministas por semilla', () => {
    const foto = dibujarFotoEvidencia(7);
    const firma = dibujarFirma(7);
    expect(esImagenFirma(foto)).toBe(true);
    expect(esImagenFirma(firma)).toBe(true);
    expect(dibujarFotoEvidencia(7).equals(foto)).toBe(true);
    expect(dibujarFotoEvidencia(8).equals(foto)).toBe(false);
    expect(foto.length).toBeLessThan(1024 * 1024);
  });

  it('el generador pseudoaleatorio repite la secuencia con la misma semilla', () => {
    const a = aleatorio(1);
    const b = aleatorio(1);
    const serie = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(serie);
    serie.forEach((v) => expect(v).toBeGreaterThanOrEqual(0));
    serie.forEach((v) => expect(v).toBeLessThan(1));
  });
});
