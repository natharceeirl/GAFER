import { describe, it, expect } from 'vitest';
import { inflateSync } from 'node:zlib';
import { generarPngFirma, generarPngFirmaBase64 } from './firma-png';
import { esFirmaDataUriValida } from './firma-svg';

const TRAZO = [
  { x: 10, y: 20 },
  { x: 80, y: 60 },
  { x: 140, y: 30 },
];

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const b of buf) {
    crc ^= b;
    for (let k = 0; k < 8; k += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Lector mínimo de PNG: valida firma, CRC de cada chunk y devuelve cabecera y píxeles ya descomprimidos. */
function leerPng(bytes: number[]) {
  const buf = Buffer.from(bytes);
  expect([...buf.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let pos = 8;
  const idat: Buffer[] = [];
  let cabecera: { ancho: number; alto: number; profundidad: number; tipoColor: number } | null = null;
  let vistoIend = false;
  while (pos < buf.length) {
    const largo = buf.readUInt32BE(pos);
    const tipo = buf.toString('latin1', pos + 4, pos + 8);
    const datos = buf.subarray(pos + 8, pos + 8 + largo);
    expect(buf.readUInt32BE(pos + 8 + largo)).toBe(crc32(buf.subarray(pos + 4, pos + 8 + largo)));
    if (tipo === 'IHDR') {
      cabecera = { ancho: datos.readUInt32BE(0), alto: datos.readUInt32BE(4), profundidad: datos[8], tipoColor: datos[9] };
    } else if (tipo === 'IDAT') idat.push(datos);
    else if (tipo === 'IEND') vistoIend = true;
    pos += 12 + largo;
  }
  expect(vistoIend).toBe(true);
  expect(pos).toBe(buf.length);
  const crudo = inflateSync(Buffer.concat(idat));
  return { cabecera: cabecera!, crudo };
}

describe('firma-png: firma de conformidad como PNG real', () => {
  it('produce un PNG válido (chunks con CRC correcto, zlib legible y tamaño esperado)', () => {
    const { cabecera, crudo } = leerPng(generarPngFirma([TRAZO], 320, 160));
    expect(cabecera).toEqual({ ancho: 320, alto: 160, profundidad: 8, tipoColor: 0 });
    expect(crudo.length).toBe((320 + 1) * 160);
  });

  it('dibuja la tinta sobre los puntos del trazo y deja blanco el resto', () => {
    const { crudo } = leerPng(generarPngFirma([TRAZO], 320, 160));
    const pixel = (x: number, y: number) => crudo[y * 321 + 1 + x];
    expect(pixel(10, 20)).toBeLessThan(0x40);
    expect(pixel(80, 60)).toBeLessThan(0x40);
    expect(pixel(300, 150)).toBe(0xff);
    for (let y = 0; y < 160; y += 1) expect(crudo[y * 321]).toBe(0);
  });

  it('un lienzo grande se parte en varios bloques zlib y sigue siendo legible', () => {
    const { cabecera, crudo } = leerPng(generarPngFirma([TRAZO], 600, 300));
    expect(cabecera.ancho).toBe(600);
    expect(crudo.length).toBe(601 * 300);
  });

  it('el data URI se reconoce como firma válida; sin trazos con movimiento se rechaza', () => {
    const uri = generarPngFirmaBase64([TRAZO]);
    expect(uri.startsWith('data:image/png;base64,iVBORw0KGgo')).toBe(true);
    expect(esFirmaDataUriValida(uri)).toBe(true);
    expect(() => generarPngFirmaBase64([])).toThrow();
    expect(() => generarPngFirmaBase64([[{ x: 1, y: 1 }]])).toThrow();
    expect(() => generarPngFirma([TRAZO], 0, 10)).toThrow();
  });
});
