/**
 * GAFER Mobile — Marca de agua de fotos de evidencia (B6).
 * Funciones puras (texto, fecha EXIF vs captura, geometría) y el render con Skia (superficie offscreen).
 * El render nunca bloquea al técnico: si falla, `marcarFotoSegura` devuelve la foto original y lo registra.
 */
import { ImageFormat, matchFont, PaintStyle, Skia } from '@shopify/react-native-skia';
import { log } from '../../../shared/log';
import { base64ABytes } from '../../../shared/utils/base64';
import type { FotoCapturada } from './captura-fotos';

/** Lado mayor máximo de la foto marcada (reduce peso para la subida). */
export const LADO_MAYOR_MAXIMO_PX = 1600;
export const CALIDAD_JPEG_MARCA = 80;

export interface ContextoMarcaAgua {
  sedeNombre: string;
  tipoServicioNombre: string;
  /** Instante de captura (por defecto, ahora). */
  ahora?: Date;
}

export interface FechaMarca {
  fecha: Date;
  /** True si la fecha viene del EXIF de una foto de galería. */
  deGaleria: boolean;
}

export interface LineasMarca {
  linea1: string;
  linea2: string;
}

export interface GeometriaMarca {
  anchoSalida: number;
  altoSalida: number;
  alturaFranja: number;
  tamanoTexto1: number;
  tamanoTexto2: number;
  margen: number;
  anchoLogo: number;
}

const dos = (n: number) => String(n).padStart(2, '0');

/** DD/MM/AAAA HH:mm en hora local del dispositivo. */
export function formatearFechaMarca(fecha: Date): string {
  return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}/${fecha.getFullYear()} ${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
}

/** Interpreta "YYYY:MM:DD HH:MM:SS" (EXIF DateTimeOriginal) como hora local; null si es inválido. */
export function parsearFechaExif(valor: unknown): Date | null {
  if (typeof valor !== 'string') return null;
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(valor.trim());
  if (!m) return null;
  const [anio, mes, dia, hora, min, seg] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  if (anio < 1990 || mes < 1 || mes > 12 || dia < 1 || dia > 31 || hora > 23 || min > 59 || seg > 59) return null;
  const f = new Date(anio, mes - 1, dia, hora, min, seg);
  return f.getMonth() === mes - 1 && f.getDate() === dia ? f : null;
}

/** Cámara: fecha de captura. Galería: EXIF DateTimeOriginal si existe (marcada "(galería)"); si no, ahora. */
export function elegirFechaMarca(
  origen: 'CAMARA' | 'GALERIA',
  exifDateTimeOriginal: unknown,
  ahora: Date,
): FechaMarca {
  if (origen === 'GALERIA') {
    const exif = parsearFechaExif(exifDateTimeOriginal);
    if (exif) return { fecha: exif, deGaleria: true };
  }
  return { fecha: ahora, deGaleria: false };
}

export function textoMarcaAgua(fecha: FechaMarca, sedeNombre: string, tipoServicioNombre: string): LineasMarca {
  const f = formatearFechaMarca(fecha.fecha);
  return {
    linea1: fecha.deGaleria ? `${f} (galería)` : f,
    linea2: [sedeNombre.trim(), tipoServicioNombre.trim()].filter(Boolean).join(' · '),
  };
}

/** Escala la foto a un lado mayor ≤ 1600 px (sin ampliar) y deriva tamaños proporcionales al ancho de salida. */
export function calcularGeometriaMarca(ancho: number, alto: number): GeometriaMarca {
  const escala = Math.min(1, LADO_MAYOR_MAXIMO_PX / Math.max(ancho, alto, 1));
  const anchoSalida = Math.max(1, Math.round(ancho * escala));
  const altoSalida = Math.max(1, Math.round(alto * escala));
  const tamanoTexto1 = Math.max(12, Math.round(anchoSalida * 0.034));
  const tamanoTexto2 = Math.max(10, Math.round(anchoSalida * 0.028));
  const margen = Math.round(tamanoTexto1 * 0.6);
  const alturaFranja = Math.round(tamanoTexto1 + tamanoTexto2 + margen * 2.2);
  const anchoLogo = Math.round(alturaFranja * 1.5);
  return { anchoSalida, altoSalida, alturaFranja, tamanoTexto1, tamanoTexto2, margen, anchoLogo };
}

/** Recorta con "…" para que el texto quepa en `anchoMax`. */
function ajustarTexto(texto: string, anchoMax: number, medir: (t: string) => number): string {
  if (medir(texto) <= anchoMax) return texto;
  let t = texto;
  while (t.length > 1 && medir(`${t}…`) > anchoMax) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/**
 * Dibuja la foto con la franja inferior (logo "GAFER" de texto a la izquierda) y devuelve el JPEG.
 * No hay logo gráfico en el repo: se dibuja una insignia de texto "GAFER".
 */
export async function renderizarMarcaAgua(
  foto: FotoCapturada,
  lineas: LineasMarca,
): Promise<Uint8Array> {
  const datos = foto.buffer
    ? Skia.Data.fromBytes(foto.buffer)
    : foto.base64
      ? Skia.Data.fromBytes(base64ABytes(foto.base64.replace(/^data:[^,]+,/, '')))
      : await Skia.Data.fromURI(foto.uri);
  const imagen = Skia.Image.MakeImageFromEncoded(datos);
  if (!imagen) throw new Error('No se pudo decodificar la imagen para la marca de agua.');

  const g = calcularGeometriaMarca(imagen.width(), imagen.height());
  const superficie = Skia.Surface.MakeOffscreen(g.anchoSalida, g.altoSalida);
  if (!superficie) throw new Error('No se pudo crear la superficie offscreen de Skia.');
  const canvas = superficie.getCanvas();

  const pintura = Skia.Paint();
  pintura.setAntiAlias(true);
  canvas.drawImageRect(
    imagen,
    Skia.XYWHRect(0, 0, imagen.width(), imagen.height()),
    Skia.XYWHRect(0, 0, g.anchoSalida, g.altoSalida),
    pintura,
  );

  const yFranja = g.altoSalida - g.alturaFranja;
  const franja = Skia.Paint();
  franja.setColor(Skia.Color('rgba(0,0,0,0.55)'));
  canvas.drawRect(Skia.XYWHRect(0, yFranja, g.anchoSalida, g.alturaFranja), franja);

  // Insignia de texto "GAFER" (sustituto del logo gráfico).
  const alturaInsignia = g.alturaFranja - g.margen;
  const insignia = Skia.Paint();
  insignia.setColor(Skia.Color('#E85D04'));
  insignia.setStyle(PaintStyle.Fill);
  canvas.drawRect(Skia.XYWHRect(g.margen, yFranja + g.margen / 2, g.anchoLogo, alturaInsignia), insignia);
  const fuenteLogo = matchFont({ fontFamily: 'sans-serif', fontSize: Math.round(alturaInsignia * 0.42), fontWeight: 'bold' });
  const blanco = Skia.Paint();
  blanco.setColor(Skia.Color('#FFFFFF'));
  const anchoTextoLogo = fuenteLogo.measureText('GAFER').width;
  canvas.drawText(
    'GAFER',
    g.margen + (g.anchoLogo - anchoTextoLogo) / 2,
    yFranja + g.margen / 2 + alturaInsignia * 0.65,
    blanco,
    fuenteLogo,
  );

  const xTexto = g.margen * 2 + g.anchoLogo;
  const anchoDisponible = g.anchoSalida - xTexto - g.margen;
  const fuente1 = matchFont({ fontFamily: 'sans-serif', fontSize: g.tamanoTexto1, fontWeight: 'bold' });
  const fuente2 = matchFont({ fontFamily: 'sans-serif', fontSize: g.tamanoTexto2 });
  const l1 = ajustarTexto(lineas.linea1, anchoDisponible, (t) => fuente1.measureText(t).width);
  const l2 = ajustarTexto(lineas.linea2, anchoDisponible, (t) => fuente2.measureText(t).width);
  canvas.drawText(l1, xTexto, yFranja + g.margen + g.tamanoTexto1 * 0.85, blanco, fuente1);
  canvas.drawText(l2, xTexto, yFranja + g.margen * 1.4 + g.tamanoTexto1 + g.tamanoTexto2 * 0.85, blanco, fuente2);

  superficie.flush();
  const snapshot = superficie.makeImageSnapshot();
  return snapshot.encodeToBytes(ImageFormat.JPEG, CALIDAD_JPEG_MARCA);
}

export interface MarcadorFotoPort {
  marcar(foto: FotoCapturada, origen: 'CAMARA' | 'GALERIA', contexto: ContextoMarcaAgua): Promise<FotoCapturada>;
}

export const marcadorSkia: MarcadorFotoPort = {
  async marcar(foto, origen, contexto) {
    const fecha = elegirFechaMarca(origen, foto.exifFechaOriginal, contexto.ahora ?? new Date());
    const lineas = textoMarcaAgua(fecha, contexto.sedeNombre, contexto.tipoServicioNombre);
    const bytes = await renderizarMarcaAgua(foto, lineas);
    return {
      ...foto,
      uri: foto.uri,
      buffer: bytes,
      base64: undefined,
      mimeType: 'image/jpeg',
      tamanoBytes: bytes.byteLength,
      nombre: foto.nombre.replace(/\.[^./]+$/, '') + '.jpg',
    };
  },
};

/** Marca la foto; si el render falla, devuelve la original y lo registra (nunca bloquea al técnico). */
export async function marcarFotoSegura(
  foto: FotoCapturada,
  origen: 'CAMARA' | 'GALERIA',
  contexto: ContextoMarcaAgua,
  marcador: MarcadorFotoPort = marcadorSkia,
): Promise<FotoCapturada> {
  try {
    return await marcador.marcar(foto, origen, contexto);
  } catch (err) {
    log.warn('No se pudo aplicar la marca de agua; se guarda la foto sin marca.', err);
    return foto;
  }
}
