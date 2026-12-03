import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { subirArchivosPendientes } from './archivos-uploader';
import { ApiError } from '../../../shared/api/api-client';

const INS = '11111111-2222-4333-8444-555555555555';
const ACTOR = '33333333-3333-4000-8000-000000000001';
/** Id de la inspección en el servidor (distinto del id local con que el teléfono guardó el archivo). */
const INS_SERVIDOR = '99999999-2222-4333-8444-555555555555';

describe('subirArchivosPendientes', () => {
  let repo: ArchivosLocalRepository;
  let fs: MemoryFilesystemAdapter;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    const db = await inicializarBaseDeDatos();
    fs = new MemoryFilesystemAdapter();
    repo = new ArchivosLocalRepository(db, fs);
  });
  afterEach(async () => cerrarBaseDeDatos());

  it('sube cada archivo con la clave de la inspección del servidor, lo marca UPLOADED y conserva el archivo local', async () => {
    const foto = await repo.guardarFoto({ inspectionId: INS, buffer: new Uint8Array([0xff, 0xd8, 1, 2, 0xff, 0xd9]), actorId: ACTOR });
    const api = {
      solicitarUrlSubida: vi.fn(async (key: string) => ({ key, uploadUrl: `https://s3/${key}` })),
      subirAUrlPrefirmada: vi.fn(async () => undefined),
    };
    const r = await subirArchivosPendientes(INS, { repo, fs, api, token: 't', inspeccionServidorId: INS_SERVIDOR });
    expect(r.subidos).toEqual([foto.file_id]);
    const claveRemota = foto.local_path_relative.replace(`INS_${INS}`, `INS_${INS_SERVIDOR}`);
    expect(claveRemota).toBe(`inspections/INS_${INS_SERVIDOR}/photos/PH_${foto.file_id}.jpg`);
    expect(api.solicitarUrlSubida).toHaveBeenCalledWith(claveRemota, foto.mime_type, 't');
    expect((await repo.obtenerPorId(foto.file_id))?.upload_status).toBe('UPLOADED');
    expect((await repo.obtenerPorId(foto.file_id))?.remote_file_id).toBe(claveRemota);
    expect(await fs.existe(foto.local_path_relative)).toBe(true);
  });

  it('si la subida falla deja el archivo PENDING para reintentar', async () => {
    const foto = await repo.guardarFoto({ inspectionId: INS, buffer: new Uint8Array([0xff, 0xd8, 1, 0xff, 0xd9]), actorId: ACTOR });
    const api = {
      solicitarUrlSubida: vi.fn(async () => { throw new Error('403'); }),
      subirAUrlPrefirmada: vi.fn(),
    };
    const r = await subirArchivosPendientes(INS, { repo, fs, api, inspeccionServidorId: INS_SERVIDOR });
    expect(r.fallidos).toHaveLength(1);
    expect((await repo.obtenerPorId(foto.file_id))?.upload_status).toBe('PENDING');
    expect(await fs.existe(foto.local_path_relative)).toBe(true);
  });

  it('tras subir confirma la evidencia al servidor y la marca confirmada', async () => {
    const foto = await repo.guardarFoto({ inspectionId: INS, buffer: new Uint8Array([0xff, 0xd8, 7, 0xff, 0xd9]), actorId: ACTOR });
    const api = {
      solicitarUrlSubida: vi.fn(async (key: string) => ({ key, uploadUrl: `https://s3/${key}` })),
      subirAUrlPrefirmada: vi.fn(async () => undefined),
      confirmarEvidencia: vi.fn(async () => true),
    };
    const r = await subirArchivosPendientes(INS, { repo, fs, api, token: 't', inspeccionServidorId: INS_SERVIDOR });
    expect(r.subidos).toEqual([foto.file_id]);
    const clave = `inspections/INS_${INS_SERVIDOR}/photos/PH_${foto.file_id}.jpg`;
    expect(api.confirmarEvidencia).toHaveBeenCalledWith(clave, 't');
    expect((await repo.obtenerPorId(foto.file_id))?.confirmed_at).not.toBeNull();
  });

  it('si el servidor aún no encuentra la evidencia (409) no falla el envío y se vuelve a confirmar sin subirla otra vez', async () => {
    const foto = await repo.guardarFoto({ inspectionId: INS, buffer: new Uint8Array([0xff, 0xd8, 8, 0xff, 0xd9]), actorId: ACTOR });
    const api = {
      solicitarUrlSubida: vi.fn(async (key: string) => ({ key, uploadUrl: `https://s3/${key}` })),
      subirAUrlPrefirmada: vi.fn(async () => undefined),
      confirmarEvidencia: vi.fn().mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('sin red')).mockResolvedValueOnce(true),
    };
    const deps = { repo, fs, api, token: 't', inspeccionServidorId: INS_SERVIDOR };

    const r1 = await subirArchivosPendientes(INS, deps);
    expect(r1.fallidos).toEqual([]);
    expect((await repo.obtenerPorId(foto.file_id))?.upload_status).toBe('UPLOADED');
    expect((await repo.obtenerPorId(foto.file_id))?.confirmed_at).toBeNull();

    const r2 = await subirArchivosPendientes(INS, deps);
    expect(r2.fallidos).toEqual([]);
    await subirArchivosPendientes(INS, deps);

    expect(api.subirAUrlPrefirmada).toHaveBeenCalledTimes(1);
    expect(api.confirmarEvidencia).toHaveBeenCalledTimes(3);
    expect((await repo.obtenerPorId(foto.file_id))?.confirmed_at).not.toBeNull();
    expect(await fs.existe(foto.local_path_relative)).toBe(true);
  });

  it('un 409 al pedir la URL (evidencia de una inspección ya cerrada) significa que ya se subió', async () => {
    const foto = await repo.guardarFoto({ inspectionId: INS, buffer: new Uint8Array([0xff, 0xd8, 9, 0xff, 0xd9]), actorId: ACTOR });
    const api = {
      solicitarUrlSubida: vi.fn(async () => {
        throw new ApiError('La inspección está cerrada', 409);
      }),
      subirAUrlPrefirmada: vi.fn(),
      confirmarEvidencia: vi.fn(async () => true),
    };
    const r = await subirArchivosPendientes(INS, { repo, fs, api, inspeccionServidorId: INS_SERVIDOR });
    expect(r.subidos).toEqual([foto.file_id]);
    expect(r.fallidos).toEqual([]);
    expect(api.subirAUrlPrefirmada).not.toHaveBeenCalled();
    expect((await repo.obtenerPorId(foto.file_id))?.upload_status).toBe('UPLOADED');
    expect(await fs.existe(foto.local_path_relative)).toBe(true);
  });
});
