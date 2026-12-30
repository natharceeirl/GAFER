import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FotoEvidenciaDrt } from '@gafer/contracts';
import { flushMicrotasks, type AlertButtonLike } from '../../../test-utils/rn-test-harness';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import(
    '../../../test-utils/rn-test-harness'
  );
  return {
    testRuntime: createReactTestRuntime(),
    rnTools: createReactNativeMock(),
  };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);

import React from 'react';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { MAX_TAMANO_FOTO_BYTES } from '../model/fotos-compresion';
import { CapturadorFotosPort, ExpoImagePickerCapturador } from '../model/captura-fotos';
import { GaleriaEvidenciasFotos } from './GaleriaEvidenciasFotos';
import { useAvisoBreve } from '../../../shared/ui/AvisoBreve';

const aviso = () => useAvisoBreve.getState().aviso;

const SERVICIO_UUID = 'd1111111-1111-4000-8000-000000000001';
const TECNICO_UUID = '33333333-3333-4000-8000-000000000001';

describe('GaleriaEvidenciasFotos (F2, F9, F10)', () => {
  let fs: MemoryFilesystemAdapter;
  let archivosRepo: ArchivosLocalRepository;

  beforeEach(async () => {
    rnTools.reset();
    useAvisoBreve.getState().cerrar();
    await cerrarBaseDeDatos();
    const db = await inicializarBaseDeDatos();
    fs = new MemoryFilesystemAdapter();
    archivosRepo = new ArchivosLocalRepository(db, fs);
  });

  afterEach(async () => {
    testRuntime.unmount();
    await cerrarBaseDeDatos();
  });

  it('captura fotografías reales desde cámara y galería vía CapturadorFotosPort sin generar buffers sintéticos (F2)', async () => {
    const jpegReal = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
    const capturador: CapturadorFotosPort = {
      capturarDesdeCamara: vi.fn(async () => ({
        uri: 'file:///camera/evidencia_campo.jpg',
        nombre: 'evidencia_campo.jpg',
        mimeType: 'image/jpeg',
        buffer: jpegReal,
      })),
      seleccionarDeGaleria: vi.fn(async () => null), // Usuario cancela galería
    };

    const onFotosChange = vi.fn<(fotos: FotoEvidenciaDrt[]) => void>();

    testRuntime.render(GaleriaEvidenciasFotos, {
      inspectionId: SERVICIO_UUID,
      fotos: [],
      onFotosChange,
      actorId: TECNICO_UUID,
      archivosRepo,
      capturador,
      marcador: { marcar: async (foto) => foto },
    });

    await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();

    expect(capturador.capturarDesdeCamara).toHaveBeenCalledTimes(1);
    expect(onFotosChange).toHaveBeenCalledTimes(1);
    const fotosAgregadas = onFotosChange.mock.calls[0][0];
    expect(fotosAgregadas).toHaveLength(1);
    expect(fotosAgregadas[0].nombre).toBe('evidencia_campo.jpg');
    expect(fotosAgregadas[0].tamanoBytes).toBe(jpegReal.byteLength);
    expect(await fs.existe(fotosAgregadas[0].rutaLocalRelativa)).toBe(true);

    // Cancelar en galería no agrega fotos ni muestra alertas de error
    await (testRuntime.getByTestId('boton-seleccionar-galeria').props.onPress as () => Promise<void>)();
    expect(capturador.seleccionarDeGaleria).toHaveBeenCalledTimes(1);
    expect(onFotosChange).toHaveBeenCalledTimes(1);
    // Solo el aviso breve de la cámara (tomar otra); ningún modal ni error (0.6).
    expect(rnTools.alertMock).not.toHaveBeenCalled();
    expect(aviso()?.mensaje).toMatch(/^Foto guardada/);
  });

  it('muestra "Tamaño válido" solo cuando tamanoBytes <= 1 MB y "Excede 1 MB" cuando lo supera (F9)', () => {
    const fotoValida: FotoEvidenciaDrt = {
      id: '11111111-1111-4000-8000-000000000001',
      nombre: 'foto_ok.jpg',
      rutaLocalRelativa: 'inspections/INS_1/photos/PH_1.jpg',
      tamanoBytes: 512 * 1024,
      sha256: 'a'.repeat(64),
      mimeType: 'image/jpeg',
      capturadaEn: '2026-11-03T10:00:00Z',
    };
    const fotoExcedida: FotoEvidenciaDrt = {
      id: '11111111-1111-4000-8000-000000000002',
      nombre: 'foto_pesada.jpg',
      rutaLocalRelativa: 'inspections/INS_1/photos/PH_2.jpg',
      tamanoBytes: MAX_TAMANO_FOTO_BYTES + 200_000,
      sha256: 'b'.repeat(64),
      mimeType: 'image/jpeg',
      capturadaEn: '2026-11-03T10:01:00Z',
    };

    testRuntime.render(GaleriaEvidenciasFotos, {
      inspectionId: SERVICIO_UUID,
      fotos: [fotoValida, fotoExcedida],
      onFotosChange: vi.fn(),
      archivosRepo,
    });

    const badgeValido = testRuntime.getByTestId(`badge-c15-${fotoValida.id}`);
    expect(testRuntime.getTextContent(badgeValido)).toBe('Tamaño válido');

    const badgeExcedido = testRuntime.getByTestId(`badge-c15-${fotoExcedida.id}`);
    expect(testRuntime.getTextContent(badgeExcedido)).toBe('Excede 1 MB');
    expect(testRuntime.getTextContent(badgeExcedido)).not.toContain('Tamaño válido');
    // Sin códigos internos (C15, §13) en lo que ve el técnico.
    expect(testRuntime.getTextContent()).not.toMatch(/C15|§/);
  });

  it('ExpoImagePickerCapturador solicita permisos y delega a expo-image-picker (F2)', async () => {
    const pickerFake = {
      requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true })),
      requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ granted: false })),
      launchCameraAsync: vi.fn(async () => ({
        canceled: false,
        assets: [
          {
            uri: 'file:///camera/IMG_001.jpg',
            fileName: 'IMG_001.jpg',
            mimeType: 'image/jpeg',
            fileSize: 320_000,
          },
        ],
      })),
      launchImageLibraryAsync: vi.fn(async () => ({ canceled: true, assets: null })),
    };

    const capturador = new ExpoImagePickerCapturador(pickerFake);

    const foto = await capturador.capturarDesdeCamara();
    expect(pickerFake.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(pickerFake.launchCameraAsync).toHaveBeenCalledTimes(1);
    expect(foto?.uri).toBe('file:///camera/IMG_001.jpg');
    expect(foto?.nombre).toBe('IMG_001.jpg');

    await expect(capturador.seleccionarDeGaleria()).rejects.toThrow(/permiso de galería/i);
  });

  it('eliminar una foto pide confirmación y solo la quita al confirmar', async () => {
    const jpegReal = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
    const guardada = await archivosRepo.guardarFoto({
      inspectionId: SERVICIO_UUID,
      nombre: 'foto_borrar.jpg',
      buffer: jpegReal,
      mimeType: 'image/jpeg',
      actorId: TECNICO_UUID,
    });
    const foto: FotoEvidenciaDrt = {
      id: guardada.file_id,
      nombre: 'foto_borrar.jpg',
      rutaLocalRelativa: guardada.local_path_relative,
      tamanoBytes: guardada.size_bytes,
      sha256: guardada.sha256,
      mimeType: guardada.mime_type,
      capturadaEn: guardada.captured_at,
    };
    const onFotosChange = vi.fn();

    testRuntime.render(GaleriaEvidenciasFotos, {
      inspectionId: SERVICIO_UUID,
      fotos: [foto],
      onFotosChange,
      actorId: TECNICO_UUID,
      archivosRepo,
    });

    const btn = testRuntime.getByTestId(`boton-eliminar-foto-${foto.id}`);
    expect(btn.props.accessibilityLabel).toBe('Eliminar foto 1');
    (btn.props.onPress as () => void)();

    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    const [titulo, mensaje, botones] = rnTools.alertMock.mock.calls[0] as [
      string,
      string,
      AlertButtonLike[],
    ];
    expect(titulo).toBe('¿Eliminar esta foto?');
    expect(mensaje).toBe('Se quita del registro del servicio.');
    expect(botones.map((b) => b.text)).toEqual(['Cancelar', 'Eliminar']);
    expect(botones[1].style).toBe('destructive');

    // Sin confirmar no se toca nada.
    expect(onFotosChange).not.toHaveBeenCalled();
    expect(await fs.existe(foto.rutaLocalRelativa)).toBe(true);

    await botones[1].onPress!();
    await flushMicrotasks(20);
    expect(onFotosChange).toHaveBeenCalledWith([]);
    expect(await fs.existe(foto.rutaLocalRelativa)).toBe(false);
  });

  it('en modo soloLectura deshabilita cámara, galería y borrado e impide mutar fotos locales (PR37-F3)', async () => {
    const jpegReal = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
    const guardada = await archivosRepo.guardarFoto({
      inspectionId: SERVICIO_UUID,
      nombre: 'foto_cerrada.jpg',
      buffer: jpegReal,
      mimeType: 'image/jpeg',
      actorId: TECNICO_UUID,
    });
    const fotoExistente: FotoEvidenciaDrt = {
      id: guardada.file_id,
      nombre: 'foto_cerrada.jpg',
      rutaLocalRelativa: guardada.local_path_relative,
      tamanoBytes: guardada.size_bytes,
      sha256: guardada.sha256,
      mimeType: guardada.mime_type,
      capturadaEn: guardada.captured_at,
    };

    const capturador: CapturadorFotosPort = {
      capturarDesdeCamara: vi.fn(async () => ({
        uri: 'file:///camera/no_debe_guardarse.jpg',
        nombre: 'no_debe_guardarse.jpg',
        mimeType: 'image/jpeg',
        buffer: jpegReal,
      })),
      seleccionarDeGaleria: vi.fn(async () => null),
      recuperarCapturasPendientes: vi.fn(async () => []),
    };
    const onFotosChange = vi.fn();

    testRuntime.render(GaleriaEvidenciasFotos, {
      inspectionId: SERVICIO_UUID,
      fotos: [fotoExistente],
      onFotosChange,
      actorId: TECNICO_UUID,
      archivosRepo,
      capturador,
      soloLectura: true,
    });

    const btnCamara = testRuntime.getByTestId('boton-capturar-camara');
    const btnGaleria = testRuntime.getByTestId('boton-seleccionar-galeria');
    const btnEliminar = testRuntime.getByTestId(`boton-eliminar-foto-${fotoExistente.id}`);

    expect(btnCamara.props.disabled).toBe(true);
    expect(btnGaleria.props.disabled).toBe(true);
    expect(btnEliminar.props.disabled).toBe(true);

    await (btnCamara.props.onPress as () => Promise<void>)();
    await (btnGaleria.props.onPress as () => Promise<void>)();
    await (btnEliminar.props.onPress as () => Promise<void>)();

    expect(capturador.capturarDesdeCamara).not.toHaveBeenCalled();
    expect(capturador.seleccionarDeGaleria).not.toHaveBeenCalled();
    expect(capturador.recuperarCapturasPendientes).not.toHaveBeenCalled();
    expect(onFotosChange).not.toHaveBeenCalled();
    expect(await fs.existe(fotoExistente.rutaLocalRelativa)).toBe(true);
  });

  it('muestra botones sin emojis, renderiza la miniatura real y abre visor ampliado al tocar la foto', async () => {
    const jpegReal = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
    const guardada = await archivosRepo.guardarFoto({
      inspectionId: SERVICIO_UUID,
      nombre: 'evidencia_preview.jpg',
      buffer: jpegReal,
      mimeType: 'image/jpeg',
      actorId: TECNICO_UUID,
    });
    const foto: FotoEvidenciaDrt = {
      id: guardada.file_id,
      nombre: 'evidencia_preview.jpg',
      rutaLocalRelativa: guardada.local_path_relative,
      tamanoBytes: guardada.size_bytes,
      sha256: guardada.sha256,
      mimeType: guardada.mime_type,
      capturadaEn: guardada.captured_at,
    };

    const { configurarFilesystem, reiniciarFilesystemPorDefecto } = await import(
      '../../../shared/storage/filesystem'
    );
    configurarFilesystem(fs);
    try {
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [foto],
        onFotosChange: vi.fn(),
        archivosRepo,
      });
      await flushMicrotasks(10);

      const texto = testRuntime.getTextContent();
      expect(texto).toContain('Tomar foto');
      expect(texto).toContain('Galería');
      expect(texto).not.toContain('📷');
      expect(texto).not.toContain('🖼️');

      // Miniatura real cargada desde el filesystem
      const miniatura = testRuntime.getByTestId(`miniatura-foto-${foto.id}`);
      expect((miniatura.props.source as { uri: string }).uri).toMatch(/^data:image\/jpeg;base64,/);

      // Al tocar la foto se abre el visor ampliado y se puede cerrar
      (testRuntime.getByTestId(`ver-foto-${foto.id}`).props.onPress as () => void)();
      await flushMicrotasks();
      expect(testRuntime.queryByTestId('imagen-visor-ampliada')).not.toBeNull();

      (testRuntime.getByTestId('cerrar-visor-foto').props.onPress as () => void)();
      await flushMicrotasks();
      expect(testRuntime.queryByTestId('imagen-visor-ampliada')).toBeNull();
    } finally {
      reiniciarFilesystemPorDefecto();
    }
  });

  it('una foto ya enviada que no está en este teléfono muestra el indicador numérico, no una imagen en blanco', async () => {
    const { configurarFilesystem, reiniciarFilesystemPorDefecto } = await import('../../../shared/storage/filesystem');
    // El filesystem nativo entrega siempre una URI directa, exista o no el archivo.
    const nativo = Object.assign(Object.create(fs), { obtenerUri: (ruta: string) => `file:///docs/${ruta}` });
    configurarFilesystem(nativo);
    try {
      const ausente: FotoEvidenciaDrt = {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        nombre: 'enviada.jpg',
        rutaLocalRelativa: 'otro-telefono/enviada.jpg',
        tamanoBytes: 1000,
        sha256: 'x',
        mimeType: 'image/jpeg',
        capturadaEn: '2026-12-01T10:00:00.000Z',
      };
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [ausente],
        onFotosChange: vi.fn(),
        archivosRepo,
      });
      await flushMicrotasks(10);
      expect(testRuntime.queryByTestId(`miniatura-foto-${ausente.id}`)).toBeNull();
      expect(testRuntime.getTextContent()).toContain('#1');
    } finally {
      reiniciarFilesystemPorDefecto();
    }
  });

  it('marca la foto con sede y tipo de servicio antes de guardarla (B6) y guarda solo la marcada', async () => {
    const original = new Uint8Array([0xff, 0xd8, 0x01, 0xff, 0xd9]);
    const marcada = new Uint8Array([0xff, 0xd8, 0x02, 0x02, 0x02, 0xff, 0xd9]);
    const marcar = vi.fn(async (foto: { nombre: string }) => ({
      ...foto,
      uri: 'file:///x.jpg',
      mimeType: 'image/jpeg',
      buffer: marcada,
    }));
    const capturador: CapturadorFotosPort = {
      capturarDesdeCamara: vi.fn(async () => ({
        uri: 'file:///camera/a.jpg',
        nombre: 'a.jpg',
        mimeType: 'image/jpeg',
        buffer: original,
        origen: 'CAMARA' as const,
      })),
      seleccionarDeGaleria: vi.fn(async () => null),
    };
    const onFotosChange = vi.fn<(fotos: FotoEvidenciaDrt[]) => void>();
    testRuntime.render(GaleriaEvidenciasFotos, {
      inspectionId: SERVICIO_UUID,
      fotos: [],
      onFotosChange,
      archivosRepo,
      capturador,
      sedeNombre: 'Planta Norte',
      tipoServicioNombre: 'Desratización',
      marcador: { marcar },
    });
    await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();

    expect(marcar).toHaveBeenCalledTimes(1);
    const args = marcar.mock.calls[0] as unknown as [unknown, string, { sedeNombre: string; tipoServicioNombre: string }];
    expect(args[1]).toBe('CAMARA');
    expect(args[2]).toMatchObject({ sedeNombre: 'Planta Norte', tipoServicioNombre: 'Desratización' });
    const guardada = onFotosChange.mock.calls[0][0][0];
    expect(guardada.tamanoBytes).toBe(marcada.byteLength);
    expect(await fs.leerBytes(guardada.rutaLocalRelativa)).toEqual(marcada);
  });

  it('si la marca falla guarda la foto original sin bloquear al técnico (B6)', async () => {
    const original = new Uint8Array([0xff, 0xd8, 0x01, 0xff, 0xd9]);
    const capturador: CapturadorFotosPort = {
      capturarDesdeCamara: vi.fn(async () => ({
        uri: 'file:///camera/a.jpg',
        nombre: 'a.jpg',
        mimeType: 'image/jpeg',
        buffer: original,
      })),
      seleccionarDeGaleria: vi.fn(async () => null),
    };
    const onFotosChange = vi.fn<(fotos: FotoEvidenciaDrt[]) => void>();
    testRuntime.render(GaleriaEvidenciasFotos, {
      inspectionId: SERVICIO_UUID,
      fotos: [],
      onFotosChange,
      archivosRepo,
      capturador,
      marcador: { marcar: async () => Promise.reject(new Error('skia roto')) },
    });
    await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();
    const guardada = onFotosChange.mock.calls[0][0][0];
    expect(await fs.leerBytes(guardada.rutaLocalRelativa)).toEqual(original);
  });

  describe('varias fotos por servicio', () => {
    const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, n, 0xff, 0xd9]);
    const capturada = (n: number) => ({
      uri: `file:///galeria/f${n}.jpg`,
      nombre: `f${n}.jpg`,
      mimeType: 'image/jpeg',
      buffer: jpeg(n),
      origen: 'GALERIA' as const,
    });
    const fotoDe = (n: number): FotoEvidenciaDrt => ({
      id: `11111111-1111-4000-8000-${String(n).padStart(12, '0')}`,
      nombre: `previa_${n}.jpg`,
      rutaLocalRelativa: `inspections/INS_1/photos/PH_${n}.jpg`,
      tamanoBytes: 1000,
      sha256: 'a'.repeat(64),
      mimeType: 'image/jpeg',
      capturadaEn: '2026-11-03T10:00:00Z',
    });

    it('elige varias fotos de la galería y guarda cada una (marca de agua incluida) como foto del borrador', async () => {
      const marcar = vi.fn(async (foto: { nombre: string }) => foto);
      const capturador: CapturadorFotosPort = {
        capturarDesdeCamara: vi.fn(async () => null),
        seleccionarDeGaleria: vi.fn(async () => null),
        seleccionarVariasDeGaleria: vi.fn(async () => [capturada(1), capturada(2), capturada(3)]),
      };
      const onFotosChange = vi.fn<(fotos: FotoEvidenciaDrt[]) => void>();
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [],
        onFotosChange,
        actorId: TECNICO_UUID,
        archivosRepo,
        capturador,
        marcador: { marcar } as never,
      });

      await (testRuntime.getByTestId('boton-seleccionar-galeria').props.onPress as () => Promise<void>)();

      expect(capturador.seleccionarVariasDeGaleria).toHaveBeenCalledWith(20);
      expect(capturador.seleccionarDeGaleria).not.toHaveBeenCalled();
      expect(marcar).toHaveBeenCalledTimes(3);
      // Cada foto se entrega al formulario apenas se guarda: si la app se cierra a mitad, las anteriores ya están.
      expect(onFotosChange).toHaveBeenCalledTimes(3);
      const finales = onFotosChange.mock.calls[2][0];
      expect(finales.map((f) => f.nombre)).toEqual(['f1.jpg', 'f2.jpg', 'f3.jpg']);
      const filas = await archivosRepo.listarPorInspeccion(SERVICIO_UUID, 'PHOTO');
      expect(filas.map((f) => f.upload_status)).toEqual(['DRAFT', 'DRAFT', 'DRAFT']);
      expect(rnTools.alertMock).not.toHaveBeenCalled();
    });

    it('si una foto falla las demás se guardan y se avisa cuántas no se pudieron guardar', async () => {
      const capturador: CapturadorFotosPort = {
        capturarDesdeCamara: vi.fn(async () => null),
        seleccionarDeGaleria: vi.fn(async () => null),
        seleccionarVariasDeGaleria: vi.fn(async () => [capturada(1), capturada(2), capturada(3)]),
      };
      const original = archivosRepo.guardarFoto.bind(archivosRepo);
      vi.spyOn(archivosRepo, 'guardarFoto')
        .mockImplementationOnce(original)
        .mockRejectedValueOnce(new Error('SQLITE_FULL'))
        .mockImplementationOnce(original);
      const onFotosChange = vi.fn<(fotos: FotoEvidenciaDrt[]) => void>();
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [],
        onFotosChange,
        archivosRepo,
        capturador,
        marcador: { marcar: async (foto) => foto },
      });

      await (testRuntime.getByTestId('boton-seleccionar-galeria').props.onPress as () => Promise<void>)();

      const finales = onFotosChange.mock.calls.at(-1)![0];
      expect(finales.map((f) => f.nombre)).toEqual(['f1.jpg', 'f3.jpg']);
      expect(rnTools.alertMock).not.toHaveBeenCalled();
      expect(aviso()?.mensaje).toMatch(/^Se guardaron 2 de 3 fotos\. 1 foto no se pudo guardar/);
      expect(aviso()?.tipo).toBe('error');
    });

    it('respeta el tope de 20 fotos: pide solo las que caben y avisa al llegar al límite', async () => {
      const capturador: CapturadorFotosPort = {
        capturarDesdeCamara: vi.fn(async () => null),
        seleccionarDeGaleria: vi.fn(async () => null),
        seleccionarVariasDeGaleria: vi.fn(async () => []),
      };
      const dieciocho = Array.from({ length: 18 }, (_, i) => fotoDe(i + 1));
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: dieciocho,
        onFotosChange: vi.fn(),
        archivosRepo,
        capturador,
      });
      expect(testRuntime.getTextContent()).toContain('18 de 20 fotos');
      await (testRuntime.getByTestId('boton-seleccionar-galeria').props.onPress as () => Promise<void>)();
      expect(capturador.seleccionarVariasDeGaleria).toHaveBeenCalledWith(2);

      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [...dieciocho, fotoDe(19), fotoDe(20)],
        onFotosChange: vi.fn(),
        archivosRepo,
        capturador,
      });
      await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();
      expect(capturador.capturarDesdeCamara).not.toHaveBeenCalled();
      expect(rnTools.alertMock).not.toHaveBeenCalled();
      expect(aviso()?.mensaje).toBe('Límite de fotos alcanzado. Cada servicio admite hasta 20 fotos. Elimine alguna para agregar otra.');
    });

    it('tras una foto con la cámara ofrece tomar otra sin salir del paso', async () => {
      const capturador: CapturadorFotosPort = {
        capturarDesdeCamara: vi.fn(async () => ({ ...capturada(1), origen: 'CAMARA' as const })),
        seleccionarDeGaleria: vi.fn(async () => null),
      };
      const onFotosChange = vi.fn<(fotos: FotoEvidenciaDrt[]) => void>();
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [],
        onFotosChange,
        archivosRepo,
        capturador,
        marcador: { marcar: async (foto) => foto },
      });

      await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();

      // Aviso breve con la acción «Tomar otra»: no bloquea la pantalla (0.6).
      expect(rnTools.alertMock).not.toHaveBeenCalled();
      expect(aviso()?.mensaje).toBe('Foto guardada. Lleva 1 de 20 fotos.');
      expect(aviso()?.accion?.texto).toBe('Tomar otra');

      aviso()!.accion!.onPress();
      await vi.waitFor(() => expect(onFotosChange.mock.calls.at(-1)![0]).toHaveLength(2));
      expect(capturador.capturarDesdeCamara).toHaveBeenCalledTimes(2);
    });

    describe('foto interrumpida porque Android cerró la app', () => {
      const montarPadre = (recuperar: CapturadorFotosPort['recuperarCapturasPendientes'], iniciales: FotoEvidenciaDrt[] = []) => {
        const estado = { fotos: iniciales };
        const marcar = vi.fn(async (foto: never) => foto);
        const capturador: CapturadorFotosPort = {
          capturarDesdeCamara: vi.fn(async () => null),
          seleccionarDeGaleria: vi.fn(async () => null),
          recuperarCapturasPendientes: recuperar,
        };
        const Padre = () => {
          const [fotos, setFotos] = React.useState<FotoEvidenciaDrt[]>(iniciales);
          estado.fotos = fotos;
          return React.createElement(GaleriaEvidenciasFotos, {
            inspectionId: SERVICIO_UUID,
            actorId: TECNICO_UUID,
            fotos,
            // Función nueva en cada render, como en la pantalla real.
            onFotosChange: (nuevas: FotoEvidenciaDrt[]) => setFotos(nuevas),
            archivosRepo,
            capturador,
            marcador: { marcar },
          });
        };
        testRuntime.render(Padre);
        return { estado, marcar, capturador };
      };
      const interrumpida = () => ({ ...capturada(7), origen: 'CAMARA' as const, capturadaEn: '2026-12-29T14:46:00.000Z' });

      it('la agrega una sola vez, con la marca y la hora en que se tomó, y la da por entregada', async () => {
        const confirmar = vi.fn(async () => undefined);
        const recuperar = vi.fn(async () => [{ foto: interrumpida(), confirmar }]);
        const { estado, marcar } = montarPadre(recuperar);

        await vi.waitFor(() => expect(confirmar).toHaveBeenCalledTimes(1));
        await flushMicrotasks(20);

        expect(recuperar).toHaveBeenCalledTimes(1);
        expect(recuperar).toHaveBeenCalledWith({ usuarioId: TECNICO_UUID, servicioId: SERVICIO_UUID, seccion: 'CAMPO' });
        expect(estado.fotos).toHaveLength(1);
        expect(estado.fotos[0].capturadaEn).toBe('2026-12-29T14:46:00.000Z');
        expect((marcar.mock.calls[0] as unknown[])[2]).toMatchObject({ ahora: new Date('2026-12-29T14:46:00.000Z') });
        expect(aviso()?.mensaje).toBe('Se agregó la foto que estaba tomando cuando se cerró la app. Revísela.');
      });

      it('si el servicio ya tiene 20 fotos no la agrega ni la pierde', async () => {
        const confirmar = vi.fn(async () => undefined);
        const llenas = Array.from({ length: 20 }, (_, i) => fotoDe(i));
        const { estado } = montarPadre(async () => [{ foto: interrumpida(), confirmar }], llenas);
        await vi.waitFor(() => expect(aviso()?.mensaje).toContain('Hay una foto recuperada sin agregar.'));
        expect(estado.fotos).toHaveLength(20);
        expect(confirmar).not.toHaveBeenCalled();
      });
    });

    it('al eliminar una foto que el servidor ya tenía registrada la quita del servicio y avisa', async () => {
      const guardada = await archivosRepo.guardarFoto({
        inspectionId: SERVICIO_UUID,
        buffer: jpeg(9),
        actorId: TECNICO_UUID,
      });
      vi.spyOn(archivosRepo, 'eliminar').mockResolvedValueOnce('EXCLUIDA');
      const foto: FotoEvidenciaDrt = { ...fotoDe(9), id: guardada.file_id };
      const onFotosChange = vi.fn();
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [foto],
        onFotosChange,
        archivosRepo,
      });

      (testRuntime.getByTestId(`boton-eliminar-foto-${foto.id}`).props.onPress as () => void)();
      const botones = rnTools.alertMock.mock.calls[0][2] as AlertButtonLike[];
      await botones[1].onPress!();
      await flushMicrotasks(20);

      expect(onFotosChange).toHaveBeenCalledWith([]);
      expect(aviso()?.mensaje).toBe(
        'Foto quitada del servicio. Ya se había enviado al servidor: si no debe aparecer en el informe, avise a su supervisor.',
      );
    });

    it('marca las fotos que el servidor no admitió', async () => {
      const guardada = await archivosRepo.guardarFoto({
        inspectionId: SERVICIO_UUID,
        buffer: jpeg(5),
        actorId: TECNICO_UUID,
      });
      await archivosRepo.marcarRechazado(guardada.file_id);
      const foto: FotoEvidenciaDrt = { ...fotoDe(5), id: guardada.file_id };
      testRuntime.render(GaleriaEvidenciasFotos, {
        inspectionId: SERVICIO_UUID,
        fotos: [foto],
        onFotosChange: vi.fn(),
        archivosRepo,
      });
      await flushMicrotasks(20);

      expect(testRuntime.getTextContent(testRuntime.getByTestId(`estado-envio-${foto.id}`))).toBe(
        'No se pudo enviar',
      );
    });

    it('en celular los botones van debajo del título y en tablet las fotos se muestran en cuadrícula', () => {
      const props = {
        inspectionId: SERVICIO_UUID,
        fotos: [fotoDe(1), fotoDe(2)],
        onFotosChange: vi.fn(),
        archivosRepo,
      };
      rnTools.setWindowDimensions(360, 740);
      testRuntime.render(GaleriaEvidenciasFotos, props);
      expect(testRuntime.queryByTestId('lista-fotos')).not.toBeNull();
      expect(testRuntime.queryByTestId('grilla-fotos')).toBeNull();
      const cabecera = testRuntime.getByTestId('cabecera-galeria');
      const estilo = Object.assign({}, ...[cabecera.props.style].flat(5)) as { flexDirection?: string };
      expect(estilo.flexDirection).toBe('column');

      rnTools.setWindowDimensions(1024, 768);
      testRuntime.render(GaleriaEvidenciasFotos, props);
      expect(testRuntime.queryByTestId('grilla-fotos')).not.toBeNull();
      expect(testRuntime.queryByTestId('lista-fotos')).toBeNull();
    });
  });
});
