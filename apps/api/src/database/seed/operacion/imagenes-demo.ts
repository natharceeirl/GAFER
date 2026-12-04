/**
 * imagenes-demo.ts
 * Imágenes PNG FICTICIAS para la demo de operación (seed-operacion-demo): plano de planta con ambientes, "fotos" de
 * evidencia y firmas. Se dibujan por código (sin archivos ni planos reales) con un codificador PNG mínimo.
 */
import { deflateSync } from 'zlib';

export type Rgb = readonly [number, number, number];

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

export function crc32(datos: Buffer): number {
  let c = 0xffffffff;
  for (const byte of datos) c = TABLA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloque(tipo: string, datos: Buffer): Buffer {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/** Lienzo RGB de 8 bits con primitivas de dibujo simples. */
export class Lienzo {
  readonly pixeles: Uint8Array;

  constructor(
    readonly ancho: number,
    readonly alto: number,
    fondo: Rgb = [255, 255, 255],
  ) {
    if (!Number.isInteger(ancho) || !Number.isInteger(alto) || ancho <= 0 || alto <= 0) {
      throw new RangeError('El lienzo necesita ancho y alto enteros positivos');
    }
    this.pixeles = new Uint8Array(ancho * alto * 3);
    this.rectangulo(0, 0, ancho, alto, fondo);
  }

  punto(x: number, y: number, color: Rgb): void {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= this.ancho || py >= this.alto) return;
    const i = (py * this.ancho + px) * 3;
    this.pixeles[i] = color[0];
    this.pixeles[i + 1] = color[1];
    this.pixeles[i + 2] = color[2];
  }

  color(x: number, y: number): Rgb {
    const i = (y * this.ancho + x) * 3;
    return [this.pixeles[i], this.pixeles[i + 1], this.pixeles[i + 2]];
  }

  rectangulo(x: number, y: number, ancho: number, alto: number, color: Rgb): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.ancho, Math.round(x + ancho));
    const y1 = Math.min(this.alto, Math.round(y + alto));
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) this.punto(px, py, color);
  }

  circulo(cx: number, cy: number, radio: number, color: Rgb): void {
    for (let py = Math.floor(cy - radio); py <= Math.ceil(cy + radio); py++) {
      for (let px = Math.floor(cx - radio); px <= Math.ceil(cx + radio); px++) {
        if ((px - cx) ** 2 + (py - cy) ** 2 <= radio * radio) this.punto(px, py, color);
      }
    }
  }

  /** Segmento con grosor: se pinta un círculo en cada paso. */
  linea(x0: number, y0: number, x1: number, y1: number, grosor: number, color: Rgb): void {
    const pasos = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= pasos; i++) {
      const t = i / pasos;
      this.circulo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, grosor / 2, color);
    }
  }

  aPng(): Buffer {
    const filas = Buffer.alloc((this.ancho * 3 + 1) * this.alto);
    for (let y = 0; y < this.alto; y++) {
      const inicio = y * (this.ancho * 3 + 1);
      filas[inicio] = 0; // sin filtro
      Buffer.from(this.pixeles.buffer, this.pixeles.byteOffset + y * this.ancho * 3, this.ancho * 3).copy(filas, inicio + 1);
    }
    const cabecera = Buffer.alloc(13);
    cabecera.writeUInt32BE(this.ancho, 0);
    cabecera.writeUInt32BE(this.alto, 4);
    cabecera[8] = 8; // bits por canal
    cabecera[9] = 2; // RGB
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      bloque('IHDR', cabecera),
      bloque('IDAT', deflateSync(filas)),
      bloque('IEND', Buffer.alloc(0)),
    ]);
  }
}

/** Generador pseudoaleatorio determinista (mulberry32): la misma semilla da la misma imagen. */
export function aleatorio(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ambiente rectangular del plano de demostración, en píxeles de la imagen. */
export interface Ambiente {
  x: number;
  y: number;
  ancho: number;
  alto: number;
  piso: Rgb;
}

export const PLANO_DEMO = {
  ancho: 800,
  alto: 500,
  ambientes: [
    { x: 40, y: 40, ancho: 320, alto: 200, piso: [235, 240, 248] },
    { x: 360, y: 40, ancho: 400, alto: 200, piso: [244, 238, 226] },
    { x: 40, y: 240, ancho: 220, alto: 220, piso: [232, 244, 234] },
    { x: 260, y: 240, ancho: 300, alto: 220, piso: [246, 236, 240] },
    { x: 560, y: 240, ancho: 200, alto: 220, piso: [238, 238, 238] },
  ] as Ambiente[],
} as const;

/**
 * Plano de planta ficticio: ambientes con piso de distinto tono, muros, vanos de puerta y racks dibujados como bloques.
 * Las estaciones del seed se ubican cerca de estos muros (las coordenadas coinciden con la cuadrícula del plano).
 */
export function dibujarPlanoPlanta(): Buffer {
  const { ancho, alto, ambientes } = PLANO_DEMO;
  const lienzo = new Lienzo(ancho, alto, [252, 252, 250]);
  const muro: Rgb = [70, 74, 82];
  for (const a of ambientes) lienzo.rectangulo(a.x, a.y, a.ancho, a.alto, a.piso);
  // Racks y mesas (bloques grises) dentro de algunos ambientes.
  for (let i = 0; i < 4; i++) lienzo.rectangulo(400 + i * 85, 80, 40, 120, [196, 200, 206]);
  for (let i = 0; i < 3; i++) lienzo.rectangulo(70, 280 + i * 55, 150, 22, [205, 214, 206]);
  lienzo.rectangulo(300, 300, 220, 110, [222, 210, 214]);
  // Muros perimetrales e interiores.
  for (const a of ambientes) {
    lienzo.linea(a.x, a.y, a.x + a.ancho, a.y, 6, muro);
    lienzo.linea(a.x, a.y + a.alto, a.x + a.ancho, a.y + a.alto, 6, muro);
    lienzo.linea(a.x, a.y, a.x, a.y + a.alto, 6, muro);
    lienzo.linea(a.x + a.ancho, a.y, a.x + a.ancho, a.y + a.alto, 6, muro);
  }
  // Vanos de puerta (se "borran" tramos de muro con el color del piso).
  const vanos: Array<[number, number, number, number, Rgb]> = [
    [180, 236, 50, 9, ambientes[0].piso],
    [500, 236, 50, 9, ambientes[1].piso],
    [256, 330, 9, 50, ambientes[2].piso],
    [556, 330, 9, 50, ambientes[3].piso],
    [360, 455, 70, 10, [252, 252, 250]],
  ];
  for (const [x, y, w, h, c] of vanos) lienzo.rectangulo(x, y, w, h, c);
  return lienzo.aPng();
}

/**
 * "Foto" de evidencia ficticia: pared y piso con textura, zócalo y una estación (caja oscura) o un equipo, según la
 * semilla. Pensada para ilustrar el informe, no para parecer una fotografía real.
 */
export function dibujarFotoEvidencia(semilla: number, ancho = 480, alto = 360): Buffer {
  const azar = aleatorio(semilla);
  const pared: Rgb = [200 + Math.floor(azar() * 40), 196 + Math.floor(azar() * 40), 180 + Math.floor(azar() * 40)];
  const piso: Rgb = [120 + Math.floor(azar() * 50), 110 + Math.floor(azar() * 40), 100 + Math.floor(azar() * 30)];
  const lienzo = new Lienzo(ancho, alto, pared);
  const horizonte = Math.round(alto * (0.55 + azar() * 0.15));
  lienzo.rectangulo(0, horizonte, ancho, alto - horizonte, piso);
  lienzo.rectangulo(0, horizonte - 10, ancho, 10, [90, 90, 96]);
  for (let i = 0; i < 1800; i++) {
    const x = Math.floor(azar() * ancho);
    const y = Math.floor(azar() * alto);
    const base = lienzo.color(x, y);
    const d = Math.floor(azar() * 24) - 12;
    lienzo.punto(x, y, [clamp(base[0] + d), clamp(base[1] + d), clamp(base[2] + d)]);
  }
  const cx = Math.round(ancho * (0.25 + azar() * 0.5));
  if (semilla % 2 === 0) {
    // Estación cebadera: caja negra con tapa y ranura.
    lienzo.rectangulo(cx - 50, horizonte + 10, 100, 55, [28, 30, 34]);
    lienzo.rectangulo(cx - 54, horizonte + 4, 108, 10, [48, 50, 56]);
    lienzo.rectangulo(cx - 12, horizonte + 36, 24, 14, [10, 10, 12]);
    lienzo.rectangulo(cx - 40, horizonte + 22, 18, 6, [200, 40, 40]);
  } else {
    // Equipo de aplicación: tanque y lanza.
    lienzo.rectangulo(cx - 30, horizonte - 90, 60, 120, [40, 120, 70]);
    lienzo.circulo(cx, horizonte - 90, 30, [40, 120, 70]);
    lienzo.linea(cx + 30, horizonte - 40, cx + 120, horizonte - 120, 6, [60, 60, 60]);
  }
  return lienzo.aPng();
}

/** Firma manuscrita ficticia: un trazo continuo hecho de senos, determinista por semilla. */
export function dibujarFirma(semilla: number, ancho = 360, alto = 140, tinta: Rgb = [20, 40, 120]): Buffer {
  const azar = aleatorio(semilla);
  const lienzo = new Lienzo(ancho, alto, [255, 255, 255]);
  const f1 = 2 + azar() * 3;
  const f2 = 5 + azar() * 6;
  const a1 = 18 + azar() * 14;
  const a2 = 6 + azar() * 8;
  let previo: [number, number] | null = null;
  for (let i = 0; i <= 260; i++) {
    const t = i / 260;
    const x = 30 + t * (ancho - 60);
    const y = alto / 2 + Math.sin(t * Math.PI * f1) * a1 + Math.sin(t * Math.PI * f2 + azar() * 0.2) * a2;
    if (previo) lienzo.linea(previo[0], previo[1], x, y, 3, tinta);
    previo = [x, y];
  }
  lienzo.linea(40, alto - 28, ancho - 60, alto - 34, 2, tinta);
  return lienzo.aPng();
}

function clamp(v: number): number {
  return Math.max(0, Math.min(255, v));
}
