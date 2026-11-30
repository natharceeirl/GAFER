/**
 * GAFER Mobile — Firma de conformidad como imagen PNG.
 *
 * El informe en PDF solo dibuja firmas PNG o JPEG (ver `apps/api/src/documentos/domain/firma-imagen.ts`), así que la
 * firma se rasteriza aquí a un PNG real: trazos táctiles -> píxeles en escala de grises -> archivo PNG.
 * No usa dependencias nativas ni zlib: el flujo IDAT va en bloques "stored" (sin compresión), que cualquier
 * lector de PNG acepta. Una firma de 320x160 pesa unos 51 KB.
 */
import type { TrazoFirma } from './firma-svg';

const ALFABETO_BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_BLOQUE_STORED = 65535;
/** Tinta casi negra sobre fondo blanco (el PNG no lleva transparencia). */
const TINTA = 0x0f;
const FONDO = 0xff;
const GROSOR_TRAZO = 3;

let tablaCrc: number[] | null = null;

function crc32(bytes: number[]): number {
  if (!tablaCrc) {
    tablaCrc = [];
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tablaCrc.push(c >>> 0);
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = tablaCrc[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function chunk(tipo: string, datos: number[]): number[] {
  const nombre = [0, 1, 2, 3].map((i) => tipo.charCodeAt(i));
  return [...u32(datos.length), ...nombre, ...datos, ...u32(crc32([...nombre, ...datos]))];
}

/** Flujo zlib con bloques stored: cabecera 78 01, bloques sin comprimir y suma Adler-32. */
function zlibStored(crudo: Uint8Array): number[] {
  const salida: number[] = [0x78, 0x01];
  for (let i = 0; i < crudo.length; i += MAX_BLOQUE_STORED) {
    const fin = Math.min(i + MAX_BLOQUE_STORED, crudo.length);
    const largo = fin - i;
    const ultimo = fin === crudo.length ? 1 : 0;
    salida.push(ultimo, largo & 0xff, (largo >>> 8) & 0xff, ~largo & 0xff, (~largo >>> 8) & 0xff);
    for (let j = i; j < fin; j += 1) salida.push(crudo[j]);
  }
  if (crudo.length === 0) salida.push(1, 0, 0, 0xff, 0xff);
  salida.push(...u32(adler32(crudo)));
  return salida;
}

function bytesABase64(bytes: number[]): string {
  let salida = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const tieneB1 = i + 1 < bytes.length;
    const tieneB2 = i + 2 < bytes.length;
    const triple = (bytes[i] << 16) | ((tieneB1 ? bytes[i + 1] : 0) << 8) | (tieneB2 ? bytes[i + 2] : 0);
    salida += ALFABETO_BASE64[(triple >> 18) & 0x3f];
    salida += ALFABETO_BASE64[(triple >> 12) & 0x3f];
    salida += tieneB1 ? ALFABETO_BASE64[(triple >> 6) & 0x3f] : '=';
    salida += tieneB2 ? ALFABETO_BASE64[triple & 0x3f] : '=';
  }
  return salida;
}

/** Pinta un punto con el grosor del trazo (disco de radio GROSOR_TRAZO / 2). */
function estampar(pixeles: Uint8Array, ancho: number, alto: number, cx: number, cy: number): void {
  const r = GROSOR_TRAZO / 2;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(ancho - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(alto - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= (r + 0.35) ** 2) pixeles[y * ancho + x] = TINTA;
    }
  }
}

function trazarSegmento(
  pixeles: Uint8Array,
  ancho: number,
  alto: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  const pasos = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= pasos; i += 1) {
    const t = i / pasos;
    estampar(pixeles, ancho, alto, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
  }
}

/** Rasteriza los trazos y devuelve los bytes de un PNG en escala de grises de 8 bits. */
export function generarPngFirma(trazos: TrazoFirma[], ancho = 320, alto = 160): number[] {
  const validos = trazos.filter((trazo) => trazo.length >= 2);
  if (validos.length === 0) {
    throw new Error('Debe dibujar al menos un trazo en el recuadro de firma antes de confirmar.');
  }
  if (!Number.isInteger(ancho) || !Number.isInteger(alto) || ancho < 1 || alto < 1) {
    throw new Error('El tamaño del lienzo de firma debe ser un número entero positivo.');
  }

  const pixeles = new Uint8Array(ancho * alto).fill(FONDO);
  for (const trazo of validos) {
    for (let i = 1; i < trazo.length; i += 1) {
      trazarSegmento(pixeles, ancho, alto, trazo[i - 1].x, trazo[i - 1].y, trazo[i].x, trazo[i].y);
    }
  }

  // Cada fila va precedida por su byte de filtro (0 = sin filtro).
  const crudo = new Uint8Array((ancho + 1) * alto);
  for (let y = 0; y < alto; y += 1) {
    crudo[y * (ancho + 1)] = 0;
    crudo.set(pixeles.subarray(y * ancho, (y + 1) * ancho), y * (ancho + 1) + 1);
  }

  const ihdr = [...u32(ancho), ...u32(alto), 8, 0, 0, 0, 0];
  return [...FIRMA_PNG, ...chunk('IHDR', ihdr), ...chunk('IDAT', zlibStored(crudo)), ...chunk('IEND', [])];
}

/** Data URI `data:image/png;base64,...` de la firma, lista para guardarse y subirse al PDF. */
export function generarPngFirmaBase64(trazos: TrazoFirma[], ancho = 320, alto = 160): string {
  return `data:image/png;base64,${bytesABase64(generarPngFirma(trazos, ancho, alto))}`;
}
