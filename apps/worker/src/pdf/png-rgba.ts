import { deflateSync } from 'zlib';

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(datos: Buffer): number {
  let c = 0xffffffff;
  for (const b of datos) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function trozo(tipo: string, datos: Buffer): Buffer {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const suma = Buffer.alloc(4);
  suma.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, suma]);
}

/**
 * PNG RGBA de 8 bits (sin premultiplicar) a partir de los píxeles fila por fila, con zlib de Node: pdfkit lo inserta
 * con su transparencia (máscara suave). Lo usa el mapa de calor del reporte, que se dibuja como una imagen sobre el plano.
 */
export function pngRgba(ancho: number, alto: number, pixeles: Uint8ClampedArray | Uint8Array): Buffer {
  if (pixeles.length !== ancho * alto * 4) throw new Error(`Se esperaban ${ancho * alto * 4} bytes RGBA y llegaron ${pixeles.length}`);
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera[8] = 8; // bits por canal
  cabecera[9] = 6; // RGBA
  const crudo = Buffer.alloc((ancho * 4 + 1) * alto);
  for (let fila = 0; fila < alto; fila++) {
    const destino = fila * (ancho * 4 + 1);
    crudo[destino] = 0; // sin filtro
    crudo.set(pixeles.subarray(fila * ancho * 4, (fila + 1) * ancho * 4), destino + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(crudo)),
    trozo('IEND', Buffer.alloc(0)),
  ]);
}
