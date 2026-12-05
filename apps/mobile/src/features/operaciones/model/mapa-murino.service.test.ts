import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ImagenDelPlano, MapaVisita } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { ErrorDeConexion } from '../../../shared/api/api-client';
import { CapturadorImagenPlanoExpo, dimensionesParaPlano } from './captura-plano';
import { MapaVisitaCacheRepository } from './mapa-visita-cache.repository';
import { cargarDatosPlano, rutaImagenPlanoCache, type PlanoMapa } from './mapa-murino.service';

const PLANO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const E1 = 'e1111111-1111-4111-8111-111111111111';
const V1 = 'f1111111-1111-4111-8111-111111111111';
const V2 = 'f2222222-2222-4222-8222-222222222222';

const imagen: ImagenDelPlano = {
  version: 3,
  url: 'https://s3/img?firma=1',
  contentType: 'image/jpeg',
  vigenteDesde: '2026-11-01',
  ubicaciones: [{ estacionId: E1, posicion: { x: 0.4, y: 0.6 } }],
};
const plano: PlanoMapa = {
  id: PLANO,
  nombre: 'Almacén',
  pendiente: false,
  servidor: { id: PLANO, proyectoId: PROYECTO, nombre: 'Almacén', puntos: [], cerrado: true, imagen },
};

function mapa(visitaId: string, colorIcono: 'VERDE' | 'ROJO'): MapaVisita {
  return {
    planoId: PLANO,
    visitaId,
    fecha: '2026-11-01',
    estaciones: [
      {
        estacion: { id: E1, numero: 1, tipoEstacion: 'CEBO_RATICIDA', colorIcono, colorAura: 'AMARILLO' },
        posicion: { x: 0, y: 0 },
        reubicadaDesde: null,
        instaladaEnVisita: false,
        reubicaciones: [],
        historial: [],
        consumosSeguidos: 0,
      },
    ],
    resumen: { estaciones: 1, circulos: 1, cuadrados: 0, icono: {}, aura: {}, desde: '2026-11-01', hasta: '2026-11-01' },
    irradiacion: [],
    imagen: null,
  } as unknown as MapaVisita;
}

describe('datos de dibujo de un plano', () => {
  let fs: MemoryFilesystemAdapter;
  let cache: MapaVisitaCacheRepository;

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    cache = new MapaVisitaCacheRepository(await inicializarBaseDeDatos());
    fs = new MemoryFilesystemAdapter();
  });
  afterEach(async () => cerrarBaseDeDatos());

  const fetchImagen = () => vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) as unknown as Response);

  it('usa la ÚLTIMA visita para los colores y descarga la imagen una sola vez por plano y versión', async () => {
    const api = {
      listarVisitasPlano: vi.fn(async () => [
        { visitaId: V1, fecha: '2026-10-01', estaciones: 1 },
        { visitaId: V2, fecha: '2026-11-01', estaciones: 1 },
      ]),
      obtenerMapaVisita: vi.fn(async (_p: string, v: string) => mapa(v, 'ROJO')),
    };
    const fetchFn = fetchImagen();

    const r = await cargarDatosPlano(plano, { api, cache, fs, fetchFn });

    expect(api.obtenerMapaVisita).toHaveBeenCalledWith(PLANO, V2, undefined);
    expect(r.estaciones).toEqual([
      expect.objectContaining({ numero: 1, estacionId: E1, colorIcono: 'ROJO', colorAura: 'AMARILLO', posicion: { x: 0.4, y: 0.6 } }),
    ]);
    expect(await fs.existe(rutaImagenPlanoCache(PLANO, 3, 'image/jpeg'))).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    await cargarDatosPlano(plano, { api, cache, fs, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(1); // reutiliza la copia local
  });

  it('sin conexión usa la imagen y el último mapa guardados', async () => {
    await cache.guardar(PLANO, mapa(V2, 'ROJO'));
    await fs.escribir(rutaImagenPlanoCache(PLANO, 3, 'image/jpeg'), new Uint8Array([9]));
    const api = {
      listarVisitasPlano: vi.fn().mockRejectedValue(new ErrorDeConexion()),
      obtenerMapaVisita: vi.fn(),
    };
    const fetchFn = vi.fn().mockRejectedValue(new Error('sin red'));

    const r = await cargarDatosPlano(plano, { api, cache, fs, fetchFn });

    expect(r.desactualizado).toBe(true);
    expect(r.estaciones[0]).toMatchObject({ numero: 1, colorIcono: 'ROJO' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  const planoLocalListo = (): PlanoMapa['local'] => ({
    id: PLANO,
    proyectoId: PROYECTO,
    nombre: 'Almacén',
    imagenRuta: 'planos/locales/foto.jpg',
    ancho: 1,
    alto: 1,
    estado: 'LISTO',
    claveSubida: 'k',
    intentos: 0,
    ultimoError: null,
    creadoEn: '2026-11-30T10:00:00.000Z',
  });
  const sinVisitas = () => ({ listarVisitasPlano: vi.fn(async () => []), obtenerMapaVisita: vi.fn() });

  it('la foto del teléfono no tapa una imagen más nueva subida desde la web: descarga la vigente', async () => {
    await fs.escribir('planos/locales/foto.jpg', new Uint8Array([7]));
    const fetchFn = fetchImagen();
    await cargarDatosPlano({ ...plano, local: planoLocalListo() }, { api: sinVisitas(), cache, fs, fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(await fs.existe(rutaImagenPlanoCache(PLANO, 3, 'image/jpeg'))).toBe(true);

  });

  it('la foto del teléfono se usa cuando es la versión vigente del servidor (la primera, que subió el teléfono)', async () => {
    await fs.escribir('planos/locales/foto.jpg', new Uint8Array([7]));
    const fetchFn = fetchImagen();
    const conV1: PlanoMapa = { ...plano, servidor: { ...plano.servidor!, imagen: { ...imagen, version: 1 } }, local: planoLocalListo() };
    await cargarDatosPlano(conV1, { api: sinVisitas(), cache, fs, fetchFn });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('un plano aún no creado en el servidor no consulta visitas', async () => {
    const api = { listarVisitasPlano: vi.fn(), obtenerMapaVisita: vi.fn() };
    const local: PlanoMapa = {
      id: PLANO,
      nombre: 'Nuevo',
      pendiente: true,
      local: {
        id: PLANO,
        proyectoId: PROYECTO,
        nombre: 'Nuevo',
        imagenRuta: 'planos/locales/x.jpg',
        ancho: 1,
        alto: 1,
        estado: 'PENDIENTE_CREAR',
        claveSubida: null,
        intentos: 0,
        ultimoError: null,
        creadoEn: '2026-11-30T10:00:00.000Z',
      },
    };
    await fs.escribir('planos/locales/x.jpg', new Uint8Array([1]));
    const r = await cargarDatosPlano(local, { api, cache, fs });
    expect(r.estaciones).toEqual([]);
    expect(api.listarVisitasPlano).not.toHaveBeenCalled();
  });
});

describe('captura de la imagen del plano', () => {
  it('reduce a 1600 px el lado largo y no agranda imágenes chicas', () => {
    expect(dimensionesParaPlano(4000, 3000)).toEqual({ ancho: 1600, alto: 1200, redimensionar: true });
    expect(dimensionesParaPlano(3000, 4000)).toEqual({ ancho: 1200, alto: 1600, redimensionar: true });
    expect(dimensionesParaPlano(1200, 800)).toEqual({ ancho: 1200, alto: 800, redimensionar: false });
  });

  it('pide permiso, redimensiona por el lado largo, recomprime a JPEG 0.7 y devuelve bytes y tamaño', async () => {
    const saveAsync = vi.fn(async () => ({ uri: 'file:///cache/out.jpg', width: 1600, height: 1200 }));
    const resize = vi.fn();
    const picker = {
      requestCameraPermissionsAsync: vi.fn(async () => ({ granted: true })),
      requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ granted: true })),
      launchCameraAsync: vi.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///cam.jpg', width: 4000, height: 3000 }] })),
      launchImageLibraryAsync: vi.fn(async () => ({ canceled: true, assets: null })),
      getPendingResultAsync: vi.fn(),
    };
    const capturador = new CapturadorImagenPlanoExpo({
      picker,
      manipulator: {
        ImageManipulator: { manipulate: () => ({ resize, renderAsync: async () => ({ width: 1600, height: 1200, saveAsync }) }) },
        SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
      },
      fs: { File: class { bytes = async () => new Uint8Array([7, 7]); } as never },
    });

    const r = await capturador.capturar('camara');
    expect(resize).toHaveBeenCalledWith({ width: 1600 });
    expect(saveAsync).toHaveBeenCalledWith({ compress: 0.7, format: 'jpeg', base64: false });
    expect(r).toEqual({ bytes: new Uint8Array([7, 7]), ancho: 1600, alto: 1200 });
    expect(await capturador.capturar('galeria')).toBeNull();

    picker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await expect(capturador.capturar('camara')).rejects.toThrow(/permiso de cámara/);
  });
});
