import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { OperacionSync } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { ApiError, ErrorDeConexion, SesionVencidaError } from '../../../shared/api/api-client';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { crearPlanoLocal, fusionarPlanos, rutaImagenPlanoLocal } from './mapa-murino.service';
import { PlanosLocalesRepository } from './planos-locales.repository';
import { sincronizarPlanosLocales, type ClientePlanos } from './planos-sync';
import { MENSAJE_PLANO_PENDIENTE, sincronizarPendientes } from './sincronizador';

const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PLANO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SERVICIO = '11111111-2222-4333-8444-555555555555';
const INSPECCION = '99999999-8888-4777-8666-555555555555';
const ACTOR = '33333333-3333-4000-8000-000000000001';
const BYTES = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);

function apiFalsa(): ClientePlanos & { [K in keyof ClientePlanos]: ReturnType<typeof vi.fn> } {
  return {
    crearPlano: vi.fn(async () => ({}) as never),
    solicitarSubidaImagenPlano: vi.fn(async () => ({ key: 'planos/k1.jpg', uploadUrl: 'https://s3/k1', expiresInSeconds: 300 })),
    subirAUrlPrefirmada: vi.fn(async () => undefined),
    confirmarImagenPlano: vi.fn(async () => undefined),
  };
}

describe('Cola de planos creados en el teléfono', () => {
  let repo: PlanosLocalesRepository;
  let fs: MemoryFilesystemAdapter;

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    const db = await inicializarBaseDeDatos();
    repo = new PlanosLocalesRepository(ACTOR, db);
    fs = new MemoryFilesystemAdapter();
  });
  afterEach(async () => cerrarBaseDeDatos());

  const crear = (id = PLANO, nombre = 'Almacén') =>
    crearPlanoLocal({ repo, fs }, { id, proyectoId: PROYECTO, nombre, imagen: { bytes: BYTES, ancho: 1600, alto: 900 } });

  it('crea el plano sin señal: guarda la imagen en el teléfono y lo deja PENDIENTE_CREAR', async () => {
    const local = await crear();
    expect(local.estado).toBe('PENDIENTE_CREAR');
    expect(await fs.existe(rutaImagenPlanoLocal(PLANO))).toBe(true);
    expect((await repo.listarPorProyecto(PROYECTO)).map((p) => p.nombre)).toEqual(['Almacén']);
  });

  it('exige nombre', async () => {
    await expect(crear(PLANO, '   ')).rejects.toThrow(/nombre/);
  });

  it('flujo completo: crear -> solicitar subida -> PUT de bytes -> confirmar, y conserva la imagen local', async () => {
    await crear();
    const api = apiFalsa();

    const r = await sincronizarPlanosLocales({ repo, fs, api, token: 'tok' });

    expect(r.listos).toEqual([PLANO]);
    expect(api.crearPlano).toHaveBeenCalledWith(PROYECTO, { id: PLANO, nombre: 'Almacén', puntos: [], cerrado: true }, 'tok');
    expect(api.solicitarSubidaImagenPlano).toHaveBeenCalledWith(PLANO, { contentType: 'image/jpeg', tamanoBytes: BYTES.byteLength }, 'tok');
    expect(api.subirAUrlPrefirmada).toHaveBeenCalledWith('https://s3/k1', BYTES, 'image/jpeg');
    expect(api.confirmarImagenPlano).toHaveBeenCalledWith(PLANO, 'planos/k1.jpg', 'tok');
    const orden = [api.crearPlano, api.solicitarSubidaImagenPlano, api.subirAUrlPrefirmada, api.confirmarImagenPlano].map(
      (f) => f.mock.invocationCallOrder[0],
    );
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
    expect((await repo.obtener(PLANO))?.estado).toBe('LISTO');
    expect(await fs.existe(rutaImagenPlanoLocal(PLANO))).toBe(true);
    expect(await repo.listarPendientes()).toEqual([]);
  });

  it('renueva un 403 en la misma pasada y confirma la clave nueva sin duplicar el plano', async () => {
    await crear();
    const api = apiFalsa();
    api.solicitarSubidaImagenPlano
      .mockResolvedValueOnce({ key: 'original', uploadUrl: 'https://s3/original' })
      .mockResolvedValueOnce({ key: 'renovada', uploadUrl: 'https://s3/renovada' });
    api.subirAUrlPrefirmada.mockRejectedValueOnce(new ApiError('URL vencida', 403));

    expect((await sincronizarPlanosLocales({ repo, fs, api })).listos).toEqual([PLANO]);
    expect(api.crearPlano).toHaveBeenCalledTimes(1);
    expect(api.solicitarSubidaImagenPlano).toHaveBeenCalledTimes(2);
    expect(api.subirAUrlPrefirmada).toHaveBeenLastCalledWith('https://s3/renovada', BYTES, 'image/jpeg');
    expect(api.confirmarImagenPlano).toHaveBeenCalledWith(PLANO, 'renovada', undefined);
  });

  it('si los dos PUT fallan vuelve a intentar en otra pasada sin volver a crear el plano', async () => {
    await crear();
    const api = apiFalsa();
    api.subirAUrlPrefirmada
      .mockRejectedValueOnce(new ApiError('rechazó', 403))
      .mockRejectedValueOnce(new ApiError('rechazó', 403));

    const primera = await sincronizarPlanosLocales({ repo, fs, api });
    expect(primera.fallidos).toHaveLength(1);
    const tras = await repo.obtener(PLANO);
    expect(tras).toMatchObject({ estado: 'PENDIENTE_IMAGEN', intentos: 1 });
    expect(tras?.ultimoError).toMatch(/rechazó/);
    expect(api.solicitarSubidaImagenPlano).toHaveBeenCalledTimes(2);
    expect(api.subirAUrlPrefirmada).toHaveBeenCalledTimes(2);
    expect(await fs.existe(rutaImagenPlanoLocal(PLANO))).toBe(true);

    const segunda = await sincronizarPlanosLocales({ repo, fs, api });
    expect(segunda.listos).toEqual([PLANO]);
    expect(api.crearPlano).toHaveBeenCalledTimes(1);
    expect(api.subirAUrlPrefirmada).toHaveBeenCalledTimes(3);
    expect((await repo.obtener(PLANO))?.estado).toBe('LISTO');
  });

  it('si la confirmación falla, el reintento solo confirma (no vuelve a subir los bytes)', async () => {
    await crear();
    const api = apiFalsa();
    api.confirmarImagenPlano.mockRejectedValueOnce(new ErrorDeConexion());

    const primera = await sincronizarPlanosLocales({ repo, fs, api });
    expect(primera.sinConexion).toBe(true);
    expect((await repo.obtener(PLANO))?.claveSubida).toBe('planos/k1.jpg');

    await sincronizarPlanosLocales({ repo, fs, api });
    expect(api.subirAUrlPrefirmada).toHaveBeenCalledTimes(1);
    expect(api.solicitarSubidaImagenPlano).toHaveBeenCalledTimes(1);
    expect(api.confirmarImagenPlano).toHaveBeenCalledTimes(2);
    expect((await repo.obtener(PLANO))?.estado).toBe('LISTO');
  });

  it('reenviar el mismo id es idempotente: crear dos veces el mismo plano no duplica la fila local ni rompe', async () => {
    await crear();
    await expect(crear()).rejects.toThrow(); // misma clave primaria: el id generado por la app es único
    const api = apiFalsa();
    await sincronizarPlanosLocales({ repo, fs, api });
    // Un envío repetido del plano ya creado (la respuesta se perdió) vuelve a partir del estado guardado.
    await repo.marcarListo(PLANO);
    expect(await sincronizarPlanosLocales({ repo, fs, api })).toMatchObject({ listos: [], fallidos: [] });
    expect(api.crearPlano).toHaveBeenCalledTimes(1);
  });

  it('sin conexión corta la pasada y deja todo en cola; con la sesión vencida lanza el error', async () => {
    await crear(PLANO, 'A');
    await crear('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'B');
    const api = apiFalsa();
    api.crearPlano.mockRejectedValueOnce(new ErrorDeConexion());
    const r = await sincronizarPlanosLocales({ repo, fs, api });
    expect(r).toMatchObject({ sinConexion: true, listos: [] });
    expect(api.crearPlano).toHaveBeenCalledTimes(1);
    expect(await repo.listarPendientes()).toHaveLength(2);

    api.crearPlano.mockRejectedValueOnce(new SesionVencidaError());
    await expect(sincronizarPlanosLocales({ repo, fs, api })).rejects.toBeInstanceOf(SesionVencidaError);
  });

  it.each([400, 403, 404, 409])('una respuesta %i del servidor al crear marca ERROR_DEFINITIVO con su mensaje y deja de reintentar', async (status) => {
    await crear();
    const api = apiFalsa();
    api.crearPlano.mockRejectedValue(new ApiError('Solo un técnico con un servicio activo puede gestionar planos', status));

    const r = await sincronizarPlanosLocales({ repo, fs, api });
    expect(r.fallidos).toEqual([{ planoId: PLANO, error: 'Solo un técnico con un servicio activo puede gestionar planos' }]);
    expect(await repo.obtener(PLANO)).toMatchObject({ estado: 'ERROR_DEFINITIVO', ultimoError: 'Solo un técnico con un servicio activo puede gestionar planos' });
    expect(await repo.listarParaReintentar()).toEqual([]);
    // Sigue sin estar en el servidor: las inspecciones que lo usan esperan (no se envían en silencio).
    expect((await repo.listarPendientes()).map((p) => p.id)).toEqual([PLANO]);

    await sincronizarPlanosLocales({ repo, fs, api });
    expect(api.crearPlano).toHaveBeenCalledTimes(1);
  });

  it.each(['el proyecto', 'la sede'])('409 por nombre repetido en %s: reintenta con un sufijo y conserva la foto local', async (lugar) => {
    await crear();
    const api = apiFalsa();
    api.crearPlano.mockRejectedValueOnce(new ApiError(`Ya existe un plano con ese nombre en ${lugar}`, 409));

    const r = await sincronizarPlanosLocales({ repo, fs, api });
    expect(r.listos).toEqual([PLANO]);
    expect(api.crearPlano).toHaveBeenLastCalledWith(PROYECTO, { id: PLANO, nombre: 'Almacén (2)', puntos: [], cerrado: true }, undefined);
    expect(await repo.obtener(PLANO)).toMatchObject({ estado: 'LISTO', nombre: 'Almacén (2)' });
    expect(await fs.existe(rutaImagenPlanoLocal(PLANO))).toBe(true);
  });

  it('409 porque el mismo plano (mismo id) ya existe con otro nombre: lo adopta y sube la imagen', async () => {
    await crear();
    const api = apiFalsa();
    api.crearPlano.mockRejectedValueOnce(new ApiError('Ya existe un plano con ese identificador y otro nombre', 409));
    const r = await sincronizarPlanosLocales({ repo, fs, api });
    expect(r.listos).toEqual([PLANO]);
    expect(api.confirmarImagenPlano).toHaveBeenCalledTimes(1);
    expect((await repo.obtener(PLANO))?.estado).toBe('LISTO');
  });

  it('un plano rechazado se puede renombrar y reintentar: vuelve a la cola desde el inicio', async () => {
    await crear();
    await repo.marcarErrorDefinitivo(PLANO, 'rechazado');
    await repo.reintentarConNombre(PLANO, '  Almacén norte ');
    expect(await repo.obtener(PLANO)).toMatchObject({ estado: 'PENDIENTE_CREAR', nombre: 'Almacén norte', ultimoError: null, intentos: 0 });
    const api = apiFalsa();
    expect((await sincronizarPlanosLocales({ repo, fs, api })).listos).toEqual([PLANO]);
    await expect(repo.reintentarConNombre(PLANO, '  ')).rejects.toThrow(/nombre/);
  });

  it('un rechazo definitivo al confirmar la imagen también marca ERROR_DEFINITIVO', async () => {
    await crear();
    const api = apiFalsa();
    api.confirmarImagenPlano.mockRejectedValue(new ApiError('Plano no encontrado', 404));
    await sincronizarPlanosLocales({ repo, fs, api });
    expect((await repo.obtener(PLANO))?.estado).toBe('ERROR_DEFINITIVO');
  });

  it('un error 5xx se reintenta: el plano sigue pendiente', async () => {
    await crear();
    const api = apiFalsa();
    api.crearPlano.mockRejectedValueOnce(new ApiError('Error interno', 503));
    await sincronizarPlanosLocales({ repo, fs, api });
    expect(await repo.obtener(PLANO)).toMatchObject({ estado: 'PENDIENTE_CREAR', intentos: 1 });
    expect(await repo.listarPendientes()).toHaveLength(1);
    const segunda = await sincronizarPlanosLocales({ repo, fs, api });
    expect(segunda.listos).toEqual([PLANO]);
  });

  it('un plano en ERROR_DEFINITIVO no se muestra como pendiente', async () => {
    await crear();
    await repo.marcarErrorDefinitivo(PLANO, 'rechazado');
    const [local] = await repo.listarPorProyecto(PROYECTO);
    expect(fusionarPlanos([], [local])[0].pendiente).toBe(false);
  });

  it('fusiona planos del servidor y locales sin duplicar y marca el pendiente', async () => {
    const local = await crear();
    const servidor = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', proyectoId: PROYECTO, nombre: 'Patio', puntos: [], cerrado: true };
    const lista = fusionarPlanos([servidor], [local]);
    expect(lista.map((p) => [p.nombre, p.pendiente])).toEqual([
      ['Patio', false],
      ['Almacén', true],
    ]);
    // Si el servidor ya lo trae con su imagen, deja de estar pendiente aunque la cola no lo haya anotado todavía.
    const conImagen = { ...servidor, id: PLANO, imagen: { version: 1, url: 'u', contentType: 'image/jpeg' as const, vigenteDesde: '2026-11-30', ubicaciones: [] } };
    expect(fusionarPlanos([conImagen], [local])[0].pendiente).toBe(false);
  });
});

describe('sincronizarPendientes: los planos suben antes que las inspecciones', () => {
  let repo: PlanosLocalesRepository;
  let fs: MemoryFilesystemAdapter;
  let outbox: OutboxQueue;
  let archivos: ArchivosLocalRepository;

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    const db = await inicializarBaseDeDatos();
    repo = new PlanosLocalesRepository(ACTOR, db);
    fs = new MemoryFilesystemAdapter();
    archivos = new ArchivosLocalRepository(db, fs);
    outbox = new OutboxQueue(db);
    await outbox.inicializar();
    await crearPlanoLocal({ repo, fs }, { id: PLANO, proyectoId: PROYECTO, nombre: 'Almacén', imagen: { bytes: BYTES, ancho: 10, alto: 10 } });
    const op: OperacionSync = {
      operationId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
      tipo: 'REGISTRO_ESTACION',
      agregadoId: SERVICIO,
      actorId: ACTOR,
      clienteTimestamp: '2026-11-30T10:00:00.000Z',
      payload: { numeroEstacion: 1, planoId: PLANO, posicionEnImagen: { x: 0.5, y: 0.5 } },
    };
    await outbox.encolar(op);
    await outbox.inicializar();
  });
  afterEach(async () => cerrarBaseDeDatos());

  const lote = () =>
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        inspeccionId: INSPECCION,
        procesadas: ['aaaaaaaa-aaaa-4aaa-8aaa-000000000001'],
        omitidasIdempotentes: [],
        conflictos: [],
        serverReceivedAt: '2026-11-30T10:00:01.000Z',
      }),
    });

  it('crea y sube el plano y recién después envía el lote que lo usa', async () => {
    const api = {
      ...apiFalsa(),
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(),
    };
    const fetchFn = lote();
    const r = await sincronizarPendientes({ api: api as never, outbox, archivos, fs, apiUrl: 'http://api.test', token: 'tok', fetchFn, usuarioId: ACTOR, planosLocales: repo });

    expect(r[0].estado).toBe('SINCRONIZADO');
    expect(api.confirmarImagenPlano.mock.invocationCallOrder[0]).toBeLessThan(fetchFn.mock.invocationCallOrder[0]);
    expect((await repo.obtener(PLANO))?.estado).toBe('LISTO');
  });

  it('si el plano no pudo subir, el servicio que lo usa espera (no se envía al servidor sin plano)', async () => {
    const api = {
      ...apiFalsa(),
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(),
    };
    api.crearPlano.mockRejectedValue(new ErrorDeConexion());
    const fetchFn = lote();
    const r = await sincronizarPendientes({ api: api as never, outbox, archivos, fs, apiUrl: 'http://api.test', token: 'tok', fetchFn, usuarioId: ACTOR, planosLocales: repo });

    expect(r).toEqual([{ servicioId: SERVICIO, estado: 'ERROR', error: MENSAJE_PLANO_PENDIENTE }]);
    expect(api.asegurarInspeccion).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(outbox.obtenerPendientes()).toHaveLength(1);
  });

  it('si el servidor rechaza el plano (403), el plano queda en ERROR_DEFINITIVO y el servicio que lo usa espera', async () => {
    const api = {
      ...apiFalsa(),
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(),
    };
    api.crearPlano.mockRejectedValue(new ApiError('Sin servicio activo', 403));
    const fetchFn = lote();
    const r = await sincronizarPendientes({ api: api as never, outbox, archivos, fs, apiUrl: 'http://api.test', token: 'tok', fetchFn, usuarioId: ACTOR, planosLocales: repo });

    expect(r).toEqual([{ servicioId: SERVICIO, estado: 'ERROR', error: MENSAJE_PLANO_PENDIENTE }]);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(outbox.obtenerPendientes()).toHaveLength(1);
    expect(await repo.obtener(PLANO)).toMatchObject({ estado: 'ERROR_DEFINITIVO', ultimoError: 'Sin servicio activo' });
  });
});
