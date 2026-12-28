import { inflateSync } from 'zlib';
import PDFDocument from 'pdfkit';
import { pngRgba } from './png-rgba';

describe('pngRgba', () => {
  const pixeles = Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 10, 20, 30, 40]);

  it('arma un PNG RGBA de 8 bits con las medidas pedidas y los píxeles tal cual', () => {
    const png = pngRgba(2, 2, pixeles);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(png.toString('ascii', 12, 16)).toBe('IHDR');
    expect(png.readUInt32BE(16)).toBe(2);
    expect(png.readUInt32BE(20)).toBe(2);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6);

    const inicioIdat = png.indexOf('IDAT', 0, 'ascii');
    const largo = png.readUInt32BE(inicioIdat - 4);
    const crudo = inflateSync(png.subarray(inicioIdat + 4, inicioIdat + 4 + largo));
    expect(Array.from(crudo)).toEqual([0, ...pixeles.slice(0, 8), 0, ...pixeles.slice(8)]);
  });

  it('pdfkit lo abre como imagen con transparencia', () => {
    const doc = new PDFDocument();
    const imagen = (doc as unknown as { openImage(b: Buffer): { width: number; height: number } }).openImage(pngRgba(2, 2, pixeles));
    expect(imagen.width).toBe(2);
    expect(imagen.height).toBe(2);
  });

  it('rechaza un buffer que no corresponde a las medidas', () => {
    expect(() => pngRgba(3, 2, pixeles)).toThrow(/24 bytes/);
  });
});
