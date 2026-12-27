import { readFileSync } from 'fs';
import { join } from 'path';
import type PDFDocument from 'pdfkit';
import type { DatosInformePdf } from '@gafer/api';

type Doc = InstanceType<typeof PDFDocument>;

/**
 * Logo de GAFER que viaja con el worker (`apps/worker/assets`, copia del logo del menú de la web). La ruta vale igual
 * desde `src/pdf` (pruebas) que desde `dist/pdf` (build e imagen Docker).
 */
export const RUTA_LOGO_GAFER = join(__dirname, '..', '..', 'assets', 'logo-gafer.png');

const leidos = new Map<string, Buffer | null>();

/** Bytes del logo empaquetado; `null` si el archivo no está o no se puede leer (el PDF queda solo con texto). */
export function cargarLogoGafer(ruta = RUTA_LOGO_GAFER): Buffer | null {
  if (!leidos.has(ruta)) {
    let bytes: Buffer | null;
    try {
      bytes = readFileSync(ruta);
    } catch {
      bytes = null;
    }
    leidos.set(ruta, bytes);
  }
  return leidos.get(ruta) ?? null;
}

/** Imagen ya incrustada en el documento: se reutiliza en cada hoja sin volver a copiar los bytes. */
export interface LogoAbierto {
  readonly width: number;
  readonly height: number;
}

/**
 * Abre el logo del documento: el propio de la empresa (configuración del sistema) si es una imagen legible; si no, el
 * empaquetado. `null` si ninguno sirve: el membrete se dibuja solo con texto, nunca se cae el PDF por el logo.
 */
export function abrirLogo(doc: Doc, datos: Pick<DatosInformePdf, 'empresa'>, porDefecto: Buffer | null): LogoAbierto | null {
  for (const candidato of [datos.empresa.logo, porDefecto]) {
    if (!candidato) continue;
    try {
      return (doc as unknown as { openImage(src: Buffer): LogoAbierto }).openImage(candidato);
    } catch {
      // Imagen ilegible: se prueba la siguiente.
    }
  }
  return null;
}

/** Dibuja el logo con `alto` fijo (sin pasar de `anchoMax`) y devuelve el ancho que ocupó; 0 si no hay logo. */
export function dibujarLogo(doc: Doc, logo: LogoAbierto | null, x: number, y: number, alto: number, anchoMax = Infinity): number {
  if (!logo || logo.width <= 0 || logo.height <= 0) return 0;
  const escala = Math.min(alto / logo.height, anchoMax / logo.width);
  const ancho = logo.width * escala;
  try {
    doc.image(logo as unknown as Buffer, x, y, { width: ancho, height: logo.height * escala });
  } catch {
    return 0;
  }
  return ancho;
}
