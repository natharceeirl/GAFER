import { describe, it, expect, vi } from 'vitest';
import {
  ExpoImagePickerCapturador,
  MAX_FOTOS_POR_SERVICIO,
  cupoDeFotos,
  type ExpoImagePickerModuleLike,
} from './captura-fotos';

function pickerFake(assets: { uri: string; fileName?: string }[] | null): ExpoImagePickerModuleLike & {
  launchImageLibraryAsync: ReturnType<typeof vi.fn>;
} {
  return {
    requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true })),
    requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ granted: true })),
    launchCameraAsync: vi.fn(async () => ({ canceled: true, assets: null })),
    launchImageLibraryAsync: vi.fn(async () =>
      assets ? { canceled: false, assets } : { canceled: true, assets: null },
    ),
    getPendingResultAsync: vi.fn(async () => null),
  };
}

describe('captura de fotos', () => {
  it('el tope por servicio es 20 fotos', () => {
    expect(MAX_FOTOS_POR_SERVICIO).toBe(20);
  });

  it('cupoDeFotos dice cuántas fotos más caben (nunca negativo)', () => {
    expect(cupoDeFotos(0)).toBe(20);
    expect(cupoDeFotos(17)).toBe(3);
    expect(cupoDeFotos(20)).toBe(0);
    expect(cupoDeFotos(25)).toBe(0);
  });

  it('seleccionarVariasDeGaleria abre la galería con selección múltiple limitada al cupo y devuelve todas las fotos', async () => {
    const picker = pickerFake([
      { uri: 'file:///g/a.jpg', fileName: 'a.jpg' },
      { uri: 'file:///g/b.jpg', fileName: 'b.jpg' },
    ]);
    const capturador = new ExpoImagePickerCapturador(picker);

    const fotos = await capturador.seleccionarVariasDeGaleria(5);

    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsMultipleSelection: true, selectionLimit: 5, allowsEditing: false }),
    );
    expect(fotos.map((f) => f.nombre)).toEqual(['a.jpg', 'b.jpg']);
    expect(fotos.every((f) => f.origen === 'GALERIA')).toBe(true);
  });

  it('si el picker devuelve más fotos que el cupo, solo entrega las que caben', async () => {
    const picker = pickerFake([
      { uri: 'file:///g/a.jpg' },
      { uri: 'file:///g/b.jpg' },
      { uri: 'file:///g/c.jpg' },
    ]);
    const fotos = await new ExpoImagePickerCapturador(picker).seleccionarVariasDeGaleria(2);
    expect(fotos).toHaveLength(2);
  });

  it('sin cupo no abre la galería; si el técnico cancela devuelve una lista vacía', async () => {
    const sinCupo = pickerFake([{ uri: 'file:///g/a.jpg' }]);
    expect(await new ExpoImagePickerCapturador(sinCupo).seleccionarVariasDeGaleria(0)).toEqual([]);
    expect(sinCupo.launchImageLibraryAsync).not.toHaveBeenCalled();

    const cancelado = pickerFake(null);
    expect(await new ExpoImagePickerCapturador(cancelado).seleccionarVariasDeGaleria(3)).toEqual([]);
  });

  it('un fallo de Android se explica en español y dice cómo seguir, sin el error técnico', async () => {
    const picker = pickerFake(null);
    const tecnico = new Error("Call to function 'ExponentImagePicker' has been rejected. ActivityNotFoundException");
    picker.launchImageLibraryAsync.mockRejectedValue(tecnico);
    picker.launchCameraAsync = vi.fn().mockRejectedValue(tecnico);
    const capturador = new ExpoImagePickerCapturador(picker);

    await expect(capturador.seleccionarVariasDeGaleria(3)).rejects.toThrow(
      'La galería del teléfono no respondió. Intente de nuevo o use «Tomar foto».',
    );
    await expect(capturador.capturarDesdeCamara()).rejects.toThrow(/^La cámara del teléfono no respondió/);
  });
});
