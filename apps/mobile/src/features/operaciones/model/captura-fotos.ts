/**
 * GAFER Mobile — Adaptador de Captura de Fotografías (Cámara / Galería)
 * Encapsula `expo-image-picker` tras un puerto hexagonal para permitir pruebas unitarias
 * sin módulos nativos y cumplir §13.1.1 (recuperación de captura pendiente en Android).
 */
import { obtenerCapturasInterrumpidas, type CapturasInterrumpidas, type ContextoCaptura } from './capturas-interrumpidas';

export interface FotoCapturada {
  uri: string;
  nombre: string;
  mimeType: string;
  tamanoBytes?: number;
  buffer?: Uint8Array;
  base64?: string;
  /** EXIF DateTimeOriginal ("YYYY:MM:DD HH:MM:SS"), solo si el picker lo entrega. */
  exifFechaOriginal?: string;
  /** Origen de la foto, para la marca de agua. */
  origen?: 'CAMARA' | 'GALERIA';
  /** Instante de la captura (ISO) si no es el actual: una foto rescatada se tomó antes. */
  capturadaEn?: string;
}

/** Foto que la cámara tomó mientras Android cerraba la app. `confirmar` la da por agregada al servicio. */
export interface CapturaRecuperada {
  foto: FotoCapturada;
  confirmar(): Promise<void>;
}

/** Máximo de fotos de evidencia por servicio (spec §6.1; el informe PDF lleva hasta 20). */
export const MAX_FOTOS_POR_SERVICIO = 20;

/** Cuántas fotos más se pueden agregar al servicio. */
export function cupoDeFotos(fotosActuales: number): number {
  return Math.max(0, MAX_FOTOS_POR_SERVICIO - fotosActuales);
}

export interface CapturadorFotosPort {
  /** El contexto dice para quién es la foto, por si Android cierra la app con la cámara abierta. */
  capturarDesdeCamara(contexto?: ContextoCaptura): Promise<FotoCapturada | null>;
  seleccionarDeGaleria(): Promise<FotoCapturada | null>;
  /** Selección múltiple en la galería, como máximo `limite` fotos. Lista vacía si el técnico cancela. */
  seleccionarVariasDeGaleria?(limite: number): Promise<FotoCapturada[]>;
  /** Fotos interrumpidas de esa sección, servicio y técnico; nunca las de otro. */
  recuperarCapturasPendientes?(contexto: ContextoCaptura): Promise<CapturaRecuperada[]>;
}

export interface ExpoImagePickerAssetLike {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number;
  base64?: string | null;
  exif?: Record<string, unknown> | null;
}

export interface ExpoImagePickerResultLike {
  canceled: boolean;
  assets: ExpoImagePickerAssetLike[] | null;
}

export interface ExpoImagePickerModuleLike {
  requestCameraPermissionsAsync(): Promise<{ granted: boolean }>;
  requestMediaLibraryPermissionsAsync(): Promise<{ granted: boolean }>;
  launchCameraAsync(options?: Record<string, unknown>): Promise<ExpoImagePickerResultLike>;
  launchImageLibraryAsync(options?: Record<string, unknown>): Promise<ExpoImagePickerResultLike>;
}

function cargarModuloExpoImagePicker(): ExpoImagePickerModuleLike {
  // Referencia estática literal obligatoria para que Metro incluya expo-image-picker en el bundle.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-image-picker') as ExpoImagePickerModuleLike;
}

function mapearAssetAFoto(asset: ExpoImagePickerAssetLike, origen: 'CAMARA' | 'GALERIA'): FotoCapturada {
  const nombreDesdeUri = asset.uri.split('/').pop() || `evidencia_${Date.now()}.jpg`;
  return {
    uri: asset.uri,
    nombre: asset.fileName || nombreDesdeUri,
    mimeType: asset.mimeType || 'image/jpeg',
    tamanoBytes: asset.fileSize,
    base64: asset.base64 ?? undefined,
    exifFechaOriginal:
      typeof asset.exif?.DateTimeOriginal === 'string' ? asset.exif.DateTimeOriginal : undefined,
    origen,
  };
}

/** Opens the native camera or gallery; a native failure becomes a message the technician can act on. */
export async function abrirSelectorNativo<T>(origen: 'CAMARA' | 'GALERIA', abrir: () => Promise<T>): Promise<T> {
  try {
    return await abrir();
  } catch {
    throw new Error(
      origen === 'CAMARA'
        ? 'La cámara del teléfono no respondió. Intente de nuevo o elija la imagen desde «Galería».'
        : 'La galería del teléfono no respondió. Intente de nuevo o use «Tomar foto».',
    );
  }
}

/**
 * Implementación nativa de captura de cámara y galería sobre `expo-image-picker`.
 */
export class ExpoImagePickerCapturador implements CapturadorFotosPort {
  private readonly pickerMod?: ExpoImagePickerModuleLike;
  private readonly interrumpidas: CapturasInterrumpidas;

  constructor(pickerMod?: ExpoImagePickerModuleLike, interrumpidas = obtenerCapturasInterrumpidas()) {
    this.pickerMod = pickerMod;
    this.interrumpidas = interrumpidas;
  }

  private obtenerPicker(): ExpoImagePickerModuleLike {
    return this.pickerMod ?? cargarModuloExpoImagePicker();
  }

  async capturarDesdeCamara(contexto?: ContextoCaptura): Promise<FotoCapturada | null> {
    const picker = this.obtenerPicker();
    const permiso = await picker.requestCameraPermissionsAsync();
    if (!permiso.granted) {
      throw new Error('Se requiere permiso de cámara para capturar fotografías de evidencia.');
    }

    await this.interrumpidas.iniciar(contexto);
    let resultado: ExpoImagePickerResultLike;
    try {
      resultado = await abrirSelectorNativo('CAMARA', () => picker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: false,
        exif: false,
      }));
    } finally {
      await this.interrumpidas.terminar();
    }

    if (resultado.canceled || !resultado.assets || resultado.assets.length === 0) {
      return null;
    }

    return mapearAssetAFoto(resultado.assets[0], 'CAMARA');
  }

  async seleccionarDeGaleria(): Promise<FotoCapturada | null> {
    const picker = this.obtenerPicker();
    const permiso = await picker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) {
      throw new Error('Se requiere permiso de galería para seleccionar fotografías de evidencia.');
    }

    await this.interrumpidas.iniciar();
    const resultado = await abrirSelectorNativo('GALERIA', () => picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: false,
      exif: true,
    }));

    if (resultado.canceled || !resultado.assets || resultado.assets.length === 0) {
      return null;
    }

    return mapearAssetAFoto(resultado.assets[0], 'GALERIA');
  }

  async seleccionarVariasDeGaleria(limite: number): Promise<FotoCapturada[]> {
    if (limite <= 0) return [];
    const picker = this.obtenerPicker();
    const permiso = await picker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) {
      throw new Error('Se requiere permiso de galería para seleccionar fotografías de evidencia.');
    }

    await this.interrumpidas.iniciar();
    const resultado = await abrirSelectorNativo('GALERIA', () => picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: false,
      allowsMultipleSelection: true,
      selectionLimit: limite,
      orderedSelection: true,
      exif: true,
    }));

    if (resultado.canceled || !resultado.assets) return [];
    // `selectionLimit` no se respeta en todas las versiones de Android: el tope se aplica también aquí.
    return resultado.assets.slice(0, limite).map((asset) => mapearAssetAFoto(asset, 'GALERIA'));
  }

  async recuperarCapturasPendientes(contexto: ContextoCaptura): Promise<CapturaRecuperada[]> {
    return (await this.interrumpidas.pendientes(contexto)).map(({ captura, bytes, uri }) => ({
      foto: {
        uri,
        nombre: `${captura.id}.jpg`,
        mimeType: 'image/jpeg',
        tamanoBytes: bytes.byteLength,
        buffer: bytes,
        origen: 'CAMARA',
        capturadaEn: captura.capturadaEn,
      },
      confirmar: () => this.interrumpidas.olvidar(captura.id),
    }));
  }
}

let capturadorPorDefecto: CapturadorFotosPort | null = null;

export function obtenerCapturadorFotos(): CapturadorFotosPort {
  if (!capturadorPorDefecto) {
    capturadorPorDefecto = new ExpoImagePickerCapturador();
  }
  return capturadorPorDefecto;
}

export function configurarCapturadorFotos(capturador: CapturadorFotosPort | null): void {
  capturadorPorDefecto = capturador;
}
