/**
 * Captura de la imagen base de un plano (cámara o galería): se reduce a 1600 px por el lado largo y se guarda como
 * JPEG de calidad ~0.7, lista para guardarse en el teléfono y subirse al servidor.
 */
import type { ExpoImageManipulatorModuleLike } from './fotos-compresion';
import { obtenerCapturasInterrumpidas } from './capturas-interrumpidas';
import { abrirSelectorNativo, type ExpoImagePickerModuleLike } from './captura-fotos';

export const LADO_MAX_PLANO_PX = 1600;
export const CALIDAD_JPEG_PLANO = 0.7;

export type OrigenImagenPlano = 'camara' | 'galeria';

export interface ImagenPlanoCapturada {
  bytes: Uint8Array;
  ancho: number;
  alto: number;
}

export interface CapturadorImagenPlanoPort {
  /** null si el técnico cancela. Lanza Error con mensaje en español si falta un permiso. */
  capturar(origen: OrigenImagenPlano): Promise<ImagenPlanoCapturada | null>;
}

/** Tamaño de salida: el lado largo no supera `maximo`; una imagen más chica no se agranda. */
export function dimensionesParaPlano(
  ancho: number,
  alto: number,
  maximo = LADO_MAX_PLANO_PX,
): { ancho: number; alto: number; redimensionar: boolean } {
  const largo = Math.max(ancho, alto);
  if (largo <= maximo || largo <= 0) return { ancho, alto, redimensionar: false };
  const factor = maximo / largo;
  return { ancho: Math.round(ancho * factor), alto: Math.round(alto * factor), redimensionar: true };
}

interface ArchivoLeibleLike {
  bytes(): Promise<Uint8Array>;
  exists?: boolean;
  delete?(): void;
}
interface ExpoFileSystemLeerLike {
  File: new (uri: string) => ArchivoLeibleLike;
}

export class CapturadorImagenPlanoExpo implements CapturadorImagenPlanoPort {
  constructor(
    private readonly mods?: {
      picker?: ExpoImagePickerModuleLike;
      manipulator?: ExpoImageManipulatorModuleLike;
      fs?: ExpoFileSystemLeerLike;
    },
  ) {}

  async capturar(origen: OrigenImagenPlano): Promise<ImagenPlanoCapturada | null> {
    // Referencias estáticas literales: Metro debe incluir los módulos nativos en el bundle.
    /* eslint-disable @typescript-eslint/no-var-requires */
    const picker = this.mods?.picker ?? (require('expo-image-picker') as ExpoImagePickerModuleLike);
    const manipulator = this.mods?.manipulator ?? (require('expo-image-manipulator') as ExpoImageManipulatorModuleLike);
    const fs = this.mods?.fs ?? (require('expo-file-system') as ExpoFileSystemLeerLike);
    /* eslint-enable @typescript-eslint/no-var-requires */

    const permiso =
      origen === 'camara' ? await picker.requestCameraPermissionsAsync() : await picker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) {
      throw new Error(
        origen === 'camara'
          ? 'Se requiere permiso de cámara para fotografiar el plano.'
          : 'Se requiere permiso de galería para elegir la imagen del plano.',
      );
    }

    // La foto del plano no es una evidencia: se cierra antes cualquier captura interrumpida para no confundirlas.
    await obtenerCapturasInterrumpidas().iniciar();
    const opciones = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
    const resultado =
      origen === 'camara'
        ? await abrirSelectorNativo('CAMARA', () => picker.launchCameraAsync(opciones))
        : await abrirSelectorNativo('GALERIA', () => picker.launchImageLibraryAsync(opciones));
    if (resultado.canceled || !resultado.assets || resultado.assets.length === 0) return null;
    const asset = resultado.assets[0] as { uri: string; width?: number; height?: number };

    const contexto = manipulator.ImageManipulator.manipulate(asset.uri);
    if (asset.width && asset.height) {
      const destino = dimensionesParaPlano(asset.width, asset.height);
      if (destino.redimensionar) {
        contexto.resize(asset.width >= asset.height ? { width: destino.ancho } : { height: destino.alto });
      }
    }
    const renderizada = await contexto.renderAsync();
    const guardada = await renderizada.saveAsync({
      compress: CALIDAD_JPEG_PLANO,
      format: manipulator.SaveFormat.JPEG,
      base64: false,
    });

    const archivo = new fs.File(guardada.uri);
    try {
      const bytes = new Uint8Array(await archivo.bytes());
      return { bytes, ancho: guardada.width, alto: guardada.height };
    } finally {
      try {
        if (archivo.exists) archivo.delete?.();
      } catch {
        // Limpieza de caché temporal: no debe tapar el resultado.
      }
    }
  }
}

let capturadorPorDefecto: CapturadorImagenPlanoPort | null = null;

export function obtenerCapturadorImagenPlano(): CapturadorImagenPlanoPort {
  if (!capturadorPorDefecto) capturadorPorDefecto = new CapturadorImagenPlanoExpo();
  return capturadorPorDefecto;
}

export function configurarCapturadorImagenPlano(capturador: CapturadorImagenPlanoPort | null): void {
  capturadorPorDefecto = capturador;
}
