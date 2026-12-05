import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Plano } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { MapaVisitaCacheRepository } from './mapa-visita-cache.repository';
import { PlanosCacheRepository } from './planos-cache.repository';
import { rutaImagenPlanoCache } from './mapa-murino.service';
import { precargarPlanosDeProyectos } from './precarga-planos';

const P1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const P2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PLANO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SIN_FOTO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const conImagen: Plano = {
  id: PLANO,
  proyectoId: P1,
  nombre: 'Almacén',
  puntos: [],
  cerrado: true,
  imagen: { version: 2, url: 'https://s3/a', contentType: 'image/jpeg', vigenteDesde: '2026-11-01', ubicaciones: [] },
};
const sinFoto: Plano = { id: SIN_FOTO, proyectoId: P1, nombre: 'Patio', puntos: [], cerrado: true };

describe('precarga de planos al cargar la agenda (sin señal en el local del cliente)', () => {
  let fs: MemoryFilesystemAdapter;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    fs = new MemoryFilesystemAdapter();
  });
  afterEach(async () => cerrarBaseDeDatos());

  it('guarda la lista de planos de cada proyecto y descarga la imagen vigente de los que tienen foto', async () => {
    const listarPlanos = vi.fn(async (proyectoId: string) => (proyectoId === P1 ? [conImagen, sinFoto] : []));
    const api = { listarPlanos, listarVisitasPlano: vi.fn(async () => []), obtenerMapaVisita: vi.fn() };
    const fetchFn = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([1]).buffer }) as unknown as Response);
    const planosCache = new PlanosCacheRepository();

    await precargarPlanosDeProyectos([P1, P2, P1], { api, planosCache, cacheMapa: new MapaVisitaCacheRepository(), fs, fetchFn });

    expect(listarPlanos).toHaveBeenCalledTimes(2);
    expect((await planosCache.obtener(P1))?.map((p) => p.id)).toEqual([PLANO, SIN_FOTO]);
    expect(await fs.existe(rutaImagenPlanoCache(PLANO, 2, 'image/jpeg'))).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('sin conexión no falla: deja lo que ya estaba guardado', async () => {
    const api = { listarPlanos: vi.fn(async () => Promise.reject(new Error('sin señal'))), listarVisitasPlano: vi.fn(), obtenerMapaVisita: vi.fn() };
    await expect(
      precargarPlanosDeProyectos([P1], { api, planosCache: new PlanosCacheRepository(), cacheMapa: new MapaVisitaCacheRepository(), fs }),
    ).resolves.toBeUndefined();
  });
});
