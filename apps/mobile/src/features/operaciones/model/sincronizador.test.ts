import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { OperacionSync } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { MobileApiClient, ApiError, ErrorDeConexion, SesionVencidaError, MENSAJE_SESION_VENCIDA } from '../../../shared/api/api-client';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { sincronizarPendientes, sincronizarServicio, type ClienteSincronizacion } from './sincronizador';

const SERVICIO = '11111111-2222-4333-8444-555555555555';
const INSPECCION = '99999999-8888-4777-8666-555555555555';
const ACTOR = '33333333-3333-4000-8000-000000000001';
const URL_API = 'http://api.test';

function op(n: number): OperacionSync {
  return {
    operationId: `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`,
    tipo: 'REGISTRO_ESTACION',
    agregadoId: SERVICIO,
    actorId: ACTOR,
    clienteTimestamp: '2026-11-30T10:00:00.000Z',
    payload: { numeroEstacion: n, huboConsumo: false },
  };
}

function respuestaLote(procesadas: string[], extra: object = {}) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      inspeccionId: INSPECCION,
      procesadas,
      omitidasIdempotentes: [],
      conflictos: [],
      serverReceivedAt: '2026-11-30T10:00:01.000Z',
      ...extra,
    }),
  });
}

import { limpiarEventosLog } from '../../../shared/log';

// Los avisos de diagnóstico van al logger (silencioso fuera de __DEV__): se vacía entre pruebas.
beforeEach(() => {
  limpiarEventosLog();
});

describe('Motor de sincronización', () => {
  let outbox: OutboxQueue;
  let archivos: ArchivosLocalRepository;
  let fs: MemoryFilesystemAdapter;
  let api: ClienteSincronizacion & {
    asegurarInspeccion: ReturnType<typeof vi.fn>;
    solicitarUrlSubida: ReturnType<typeof vi.fn>;
    subirAUrlPrefirmada: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    const db = await inicializarBaseDeDatos();
    fs = new MemoryFilesystemAdapter();
    archivos = new ArchivosLocalRepository(db, fs);
    outbox = new OutboxQueue(db);
    await outbox.inicializar();
    api = {
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(async (key: string) => ({ key, uploadUrl: `https://s3/${key}` })),
      subirAUrlPrefirmada: vi.fn(async () => undefined),
    };
  });
  afterEach(async () => cerrarBaseDeDatos());

  const deps = (extra: object = {}) => ({ api, outbox, archivos, fs, apiUrl: URL_API, token: 'tok', ...extra });

  it('sube los archivos y envía el lote con el id de la inspección y el token', async () => {
    await outbox.encolar(op(1));
    await archivos.guardarFoto({
      inspectionId: SERVICIO,
      buffer: new Uint8Array([0xff, 0xd8, 1, 2, 0xff, 0xd9]),
      actorId: ACTOR,
    });
    await outbox.inicializar(); // cada pasada de la app relee la cola, como aquí
    // El servidor procesa todo lo que llega en el lote (la estación y el registro de la foto).
    const fetchFn = vi.fn(async (_url: string, init: { body: string; headers: Record<string, string> }) => ({
      ok: true,
      status: 200,
      json: async () => ({
        inspeccionId: INSPECCION,
        procesadas: JSON.parse(init.body).operaciones.map((o: OperacionSync) => o.operationId),
        omitidasIdempotentes: [],
        conflictos: [],
        serverReceivedAt: '2026-11-30T10:00:01.000Z',
        mapa: { estado: 'ACTUALIZADO', visitaId: null, planos: [], motivos: [] },
      }),
    }));

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(r.estado).toBe('SINCRONIZADO');
    expect(r.inspeccionId).toBe(INSPECCION);
    expect(r.mapa?.estado).toBe('ACTUALIZADO');
    expect(r.archivosSubidos).toBe(1);
    // La clave remota usa la inspección del servidor, no el id local (servicio) con que se guardó la foto.
    expect(api.solicitarUrlSubida.mock.calls[0][0]).toMatch(new RegExp(`^inspections/INS_${INSPECCION}/photos/PH_`));

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(`${URL_API}/api/operaciones/inspecciones/${INSPECCION}/sincronizar`);
    expect(init.headers.Authorization).toBe('Bearer tok');
    const cuerpo = JSON.parse(init.body);
    expect(cuerpo.inspeccionId).toBe(INSPECCION);
    // La operación de la foto (REGISTRO_ARCHIVO) viaja con el archivo ya en el almacenamiento.
    expect(cuerpo.operaciones.length).toBeGreaterThanOrEqual(2);
    for (const o of cuerpo.operaciones) expect(o.agregadoId).toBe(INSPECCION);
    expect((await archivos.listarPorInspeccion(SERVICIO))[0].upload_status).toBe('UPLOADED');
  });

  it('si un archivo no sube, igual envía los datos (primero datos, fotos después, C15) y el archivo queda pendiente', async () => {
    await outbox.encolar(op(1));
    await archivos.guardarFoto({
      inspectionId: SERVICIO,
      buffer: new Uint8Array([0xff, 0xd8, 1, 0xff, 0xd9]),
      actorId: ACTOR,
    });
    await outbox.inicializar();
    api.subirAUrlPrefirmada.mockRejectedValue(new Error('sin red'));
    const fetchFn = vi.fn(async (_url: string, init: { body: string }) => ({
      ok: true,
      status: 200,
      json: async () => ({
        inspeccionId: INSPECCION,
        procesadas: JSON.parse(init.body).operaciones.map((o: OperacionSync) => o.operationId),
        omitidasIdempotentes: [],
        conflictos: [],
        serverReceivedAt: '2026-11-30T10:00:01.000Z',
        mapa: { estado: 'ACTUALIZADO', visitaId: null, planos: [], motivos: [] },
      }),
    }));

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(r.estado).toBe('ARCHIVOS_PENDIENTES');
    expect(r.archivosFallidos).toHaveLength(1);
    expect(r.mapa?.estado).toBe('ACTUALIZADO');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(outbox.obtenerPendientes()).toHaveLength(0);
    // El archivo sigue en el teléfono y se reintenta en la próxima pasada.
    expect((await archivos.listarPorInspeccion(SERVICIO))[0].upload_status).not.toBe('UPLOADED');
  });

  it('D1: una visita que ya no existe (400 con código) se informa con la acción, sin UUID ni código HTTP', async () => {
    await outbox.encolar(op(1));
    api.asegurarInspeccion.mockRejectedValue(new ApiError(
      'La visita 1d2c3b4a-0000-4000-8000-000000000001 no existe o no pertenece al servicio 1d2c3b4a-0000-4000-8000-000000000002',
      400,
      { statusCode: 400, codigo: 'VISITA_INEXISTENTE', message: 'La visita 1d2c3b4a-0000-4000-8000-000000000001 no existe' },
    ));

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: respuestaLote([op(1).operationId]) }));

    expect(r).toMatchObject({ estado: 'DATOS_RECHAZADOS', error: 'La visita ya no existe en el sistema: toque Descartar.' });
    expect(await outbox.listarRechazos()).toEqual([{ servicioId: SERVICIO, motivo: 'La visita ya no existe en el sistema: toque Descartar.' }]);
  });

  it('si el servidor no deja abrir la inspección (403), queda SIN_PERMISO: datos guardados, sin reintentar en bucle', async () => {
    await outbox.encolar(op(1));
    await outbox.encolar(op(2));
    api.asegurarInspeccion.mockRejectedValue(new ApiError('La visita está asignada a otro técnico', 403));
    const fetchFn = respuestaLote([op(1).operationId, op(2).operationId]);

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(r.estado).toBe('SIN_PERMISO');
    expect(r.error).toMatch(/asignada a otro técnico/);
    // D1: el motivo dice qué hacer (Reintentar cuando el supervisor la asigne).
    expect(r.error).toMatch(/toque Reintentar/);
    expect(outbox.obtenerPendientes()).toHaveLength(0);
    expect(await outbox.contarFallidas(SERVICIO)).toBe(2);

    // La pasada siguiente no vuelve a golpear al servidor.
    api.asegurarInspeccion.mockClear();
    expect((await sincronizarServicio(SERVICIO, deps({ fetchFn }))).estado).toBe('SIN_PENDIENTES');
    expect(api.asegurarInspeccion).not.toHaveBeenCalled();

    // Resuelto por el supervisor, "Reintentar" las devuelve a la cola y se envían.
    api.asegurarInspeccion.mockResolvedValue({ id: INSPECCION, estado: 'BORRADOR' });
    expect(await outbox.reintentarFallidas(SERVICIO)).toBe(2);
    expect((await sincronizarServicio(SERVICIO, deps({ fetchFn }))).estado).toBe('SINCRONIZADO');
  });

  it('si el servidor rechaza el lote por permisos (403), queda SIN_PERMISO y las operaciones se conservan', async () => {
    await outbox.encolar(op(1));
    const fetchFn = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      json: async () => ({ message: 'No participa en esta inspección: no puede sincronizarla' }),
    });

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(r.estado).toBe('SIN_PERMISO');
    expect(await outbox.contarFallidas(SERVICIO)).toBe(1);
    expect(outbox.obtenerPendientes()).toHaveLength(0);
  });

  it('si el servidor rechaza todo el lote por sus datos, no dice que se reintentará: pide revisar y usar Reintentar', async () => {
    await outbox.encolar(op(1));
    const fetchFn = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      statusText: 'Unprocessable',
      json: async () => ({ message: 'payload inválido' }),
    });

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(r.estado).toBe('DATOS_RECHAZADOS');
    expect(r.error).toBe('Hay datos rechazados por el servidor. Revise y use Reintentar.');
    expect(await outbox.listarRechazos()).toEqual([{ servicioId: SERVICIO, motivo: 'payload inválido. Avise a su supervisor y toque Reintentar cuando lo resuelva.' }]);
    expect(r.error).not.toMatch(/se reintentará/);
  });

  it('si una operación sola supera el límite del servidor (DEMASIADO_GRANDE), lo dice con un mensaje propio', async () => {
    await outbox.encolar(op(1));
    const fetchFn = vi.fn().mockResolvedValue({
      ok: false,
      status: 413,
      statusText: 'Payload Too Large',
      json: async () => ({ message: 'request entity too large' }),
    });

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(r.estado).toBe('DATOS_RECHAZADOS');
    expect(r.error).toBe(
      'Un registro supera el tamaño máximo que acepta el servidor (5 MB) y no se pudo enviar. Revise sus fotos o firmas y use Reintentar.',
    );
  });

  it('si el servidor aceptó solo parte del lote, no se informa como sincronizado: lo demás se reintenta', async () => {
    await outbox.encolar(op(1));
    await outbox.encolar(op(2));
    const fetchFn = respuestaLote([op(1).operationId]);

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(r.estado).toBe('ERROR');
    expect(outbox.obtenerPendientes().map((p) => p.operacion.operationId)).toEqual([op(2).operationId]);
  });

  it('una inspección cerrada cuyo id no se pudo leer no deja un inspeccionId vacío en el resultado', async () => {
    await outbox.encolar(op(1));
    api.asegurarInspeccion.mockResolvedValue({ id: '', estado: 'CERRADO' });
    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: respuestaLote([]) }));
    expect(r.estado).toBe('INSPECCION_CERRADA');
    expect(r.inspeccionId).toBeUndefined();
  });

  it('si el servidor ya cerró la inspección, bloquea el borrador y no envía nada', async () => {
    await outbox.encolar(op(1));
    api.asegurarInspeccion.mockResolvedValue({ id: INSPECCION, estado: 'CERRADO' });
    const onInspeccionCerrada = vi.fn();
    const fetchFn = respuestaLote([]);

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn, onInspeccionCerrada }));

    expect(r.estado).toBe('INSPECCION_CERRADA');
    expect(onInspeccionCerrada).toHaveBeenCalledWith(SERVICIO);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(await outbox.contarRechazadas(SERVICIO)).toBe(1);
  });

  it('un 409 al enviar el lote bloquea el borrador con el id del servicio', async () => {
    await outbox.encolar(op(1));
    const onInspeccionCerrada = vi.fn();
    const fetchFn = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      statusText: 'Conflict',
      json: async () => ({ message: 'La inspección está cerrada' }),
    });

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn, onInspeccionCerrada }));

    expect(r.estado).toBe('INSPECCION_CERRADA');
    expect(r.error).toBe('El servicio ya fue cerrado por otro técnico: sus cambios no se pueden enviar. Toque Descartar.');
    expect(onInspeccionCerrada).toHaveBeenCalledWith(SERVICIO);
  });

  it('sin conexión con el servidor devuelve ERROR y conserva la cola', async () => {
    await outbox.encolar(op(1));
    api.asegurarInspeccion.mockRejectedValue(new Error('Sin conexión'));
    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: respuestaLote([]) }));
    expect(r.estado).toBe('ERROR');
    expect(outbox.obtenerPendientes()).toHaveLength(1);
  });

  it('sin operaciones pendientes no llama al servidor', async () => {
    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: respuestaLote([]) }));
    expect(r.estado).toBe('SIN_PENDIENTES');
    expect(api.asegurarInspeccion).not.toHaveBeenCalled();
  });

  it('sincronizarPendientes recorre cada servicio con pendientes', async () => {
    const OTRO = '77777777-7777-4777-8777-777777777777';
    await outbox.encolar(op(1));
    await outbox.encolar({ ...op(2), agregadoId: OTRO });
    const fetchFn = vi.fn(async (_url: string, init: { body: string }) => ({
      ok: true,
      status: 200,
      json: async () => ({
        inspeccionId: INSPECCION,
        procesadas: JSON.parse(init.body).operaciones.map((o: OperacionSync) => o.operationId),
        omitidasIdempotentes: [],
        conflictos: [],
        serverReceivedAt: '2026-11-30T10:00:01.000Z',
      }),
    }));
    const rs = await sincronizarPendientes(deps({ fetchFn: fetchFn as unknown as typeof fetch }));
    expect(rs.map((x) => x.servicioId).sort()).toEqual([SERVICIO, OTRO].sort());
    expect(api.asegurarInspeccion).toHaveBeenCalledTimes(2);
  });
});

describe('Motor de sincronización: cierre de la inspección en el servidor', () => {
  const VISITA = '66666666-2222-4333-8444-555555555555';
  const DATOS_CIERRE = {
    consumos: [{ insumoId: VISITA, dosisAplicada: '5 ml/L', lote: 'L-1', cantidadUtilizada: 2 }],
    equiposIds: [ACTOR],
  };
  let db: Awaited<ReturnType<typeof inicializarBaseDeDatos>>;
  let outbox: OutboxQueue;
  let archivos: ArchivosLocalRepository;
  let envios: EnviosServicioRepository;
  let fs: MemoryFilesystemAdapter;
  let api: ClienteSincronizacion & {
    asegurarInspeccion: ReturnType<typeof vi.fn>;
    solicitarUrlSubida: ReturnType<typeof vi.fn>;
    subirAUrlPrefirmada: ReturnType<typeof vi.fn>;
    cerrarInspeccion: ReturnType<typeof vi.fn>;
  };
  const orden: string[] = [];

  beforeEach(async () => {
    orden.length = 0;
    await cerrarBaseDeDatos();
    db = await inicializarBaseDeDatos();
    fs = new MemoryFilesystemAdapter();
    archivos = new ArchivosLocalRepository(db, fs);
    envios = new EnviosServicioRepository(db);
    outbox = new OutboxQueue(db);
    await outbox.inicializar();
    api = {
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(async (key: string) => ({ key, uploadUrl: `https://s3/${key}` })),
      subirAUrlPrefirmada: vi.fn(async () => {
        orden.push('archivo');
      }),
      cerrarInspeccion: vi.fn(async () => {
        orden.push('cerrar');
        return { estado: 'CERRADO', yaEstabaCerrada: false };
      }),
    };
  });
  afterEach(async () => cerrarBaseDeDatos());

  const deps = (extra: object = {}) => ({ api, outbox, archivos, envios, fs, apiUrl: URL_API, token: 'tok', ...extra });
  const loteAceptado = () =>
    vi.fn(async (_url: string, init: { body: string }) => {
      orden.push('lote');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          inspeccionId: INSPECCION,
          procesadas: JSON.parse(init.body).operaciones.map((o: OperacionSync) => o.operationId),
          omitidasIdempotentes: [],
          conflictos: [],
          serverReceivedAt: '2026-11-30T10:00:01.000Z',
        }),
      };
    }) as unknown as typeof fetch;

  async function servicioFinalizado() {
    await envios.registrarAtencion(SERVICIO, { usuarioId: ACTOR, visitaId: VISITA });
    await outbox.encolar(op(1));
    await archivos.guardarFoto({ inspectionId: SERVICIO, buffer: new Uint8Array([0xff, 0xd8, 1, 0xff, 0xd9]), actorId: ACTOR });
    await envios.registrarSeccionFinalizada(SERVICIO, ACTOR, { quedanSeccionesAbiertas: false, datosCierre: DATOS_CIERRE });
    await outbox.inicializar();
  }

  it('crea o busca la inspección con la visita atendida', async () => {
    await servicioFinalizado();
    await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));
    expect(api.asegurarInspeccion).toHaveBeenCalledWith(SERVICIO, 'tok', VISITA);
  });

  it('tras subir archivos y enviar el lote, cierra la inspección y la deja CERRADO', async () => {
    await servicioFinalizado();

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));

    expect(r.estado).toBe('CERRADO');
    expect(orden).toEqual(['archivo', 'lote', 'cerrar']);
    expect(api.cerrarInspeccion).toHaveBeenCalledWith(INSPECCION, 'tok', DATOS_CIERRE);
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('CERRADO');
    expect(outbox.obtenerPendientes()).toHaveLength(0);
  });

  it('con la cola en memoria desactualizada (se finalizó durante la pasada), envía los datos antes de cerrar', async () => {
    // La pasada leyó la cola (vacía) y mientras tanto el técnico finalizó sin señal: el formulario, la firma del
    // cliente y el cierre quedaron en SQLite por otra instancia de la cola (la de la transacción de finalizar).
    const db = await inicializarBaseDeDatos();
    await envios.registrarAtencion(SERVICIO, { usuarioId: ACTOR, visitaId: VISITA });
    const formulario: OperacionSync = {
      operationId: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
      tipo: 'REGISTRO_SERVICIO_CAMPO',
      agregadoId: SERVICIO,
      actorId: ACTOR,
      clienteTimestamp: '2026-11-30T10:29:00.000Z',
      payload: { horaInicio: '09:55', horaFin: '10:29', firmanteNombre: 'Ana', firmanteCargo: 'Jefa', responsableNoDisponible: false },
    };
    await new OutboxQueue(db).encolar(formulario);
    await envios.registrarSeccionFinalizada(SERVICIO, ACTOR, { quedanSeccionesAbiertas: false, datosCierre: DATOS_CIERRE });
    const enviados: string[] = [];
    const fetchFn = vi.fn(async (_url: string, init: { body: string }) => {
      orden.push('lote');
      const ids = JSON.parse(init.body).operaciones.map((o: OperacionSync) => o.operationId);
      enviados.push(...ids);
      return {
        ok: true,
        status: 200,
        json: async () => ({ inspeccionId: INSPECCION, procesadas: ids, omitidasIdempotentes: [], conflictos: [], serverReceivedAt: '2026-11-30T10:00:01.000Z' }),
      };
    }) as unknown as typeof fetch;

    const r = await sincronizarPendientes(deps({ fetchFn }));

    expect(orden).toEqual(['lote', 'cerrar']);
    expect(enviados).toEqual([formulario.operationId]);
    expect(r[0]?.estado).toBe('CERRADO');
  });

  it('una firma rechazada (403) antes del lote se vuelve a subir si el servidor aceptó su registro en ese lote', async () => {
    // Inspección cerrada antes de que llegaran los datos (app anterior): el servidor no deja subir una evidencia que aún
    // no registró, pero acepta el formulario y la firma que faltaban; ya registrada, la firma sí se puede subir.
    await servicioFinalizado();
    api.solicitarUrlSubida
      .mockRejectedValueOnce(new ApiError('La inspección ya está cerrada: no admite nuevas evidencias', 403))
      .mockImplementation(async (key: string) => ({ key, uploadUrl: `https://s3/${key}` }));

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));

    expect(orden).toEqual(['lote', 'archivo', 'cerrar']);
    expect(r.estado).toBe('CERRADO');
    expect(r.archivosSubidos).toBe(1);
    expect((await archivos.listarPorInspeccion(SERVICIO))[0].upload_status).toBe('UPLOADED');
  });

  it('no cierra si en SQLite quedan datos del servicio sin enviar que la cola en memoria no conoce', async () => {
    await servicioFinalizado();
    const db = await inicializarBaseDeDatos();
    const fetchFn = vi.fn(async (_url: string, init: { body: string }) => {
      orden.push('lote');
      const ids = JSON.parse(init.body).operaciones.map((o: OperacionSync) => o.operationId);
      // Mientras el lote viaja, la firma del cliente se encola por otra instancia de la cola.
      if (!enviadaFirma) {
        enviadaFirma = true;
        await new OutboxQueue(db).encolar({ ...op(99), operationId: 'cccccccc-cccc-4ccc-8ccc-000000000099', tipo: 'REGISTRO_ARCHIVO', payload: { fileId: 'f-1' } });
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ inspeccionId: INSPECCION, procesadas: ids, omitidasIdempotentes: [], conflictos: [], serverReceivedAt: '2026-11-30T10:00:01.000Z' }),
      };
    }) as unknown as typeof fetch;
    let enviadaFirma = false;

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn }));

    expect(api.cerrarInspeccion).not.toHaveBeenCalled();
    expect(r.estado).not.toBe('CERRADO');
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('PENDIENTE');
  });

  it('si el servidor rechaza los insumos/equipos del cierre (400), cierra igual sin ellos y deja el aviso', async () => {
    await servicioFinalizado();
    api.cerrarInspeccion
      .mockRejectedValueOnce(new ApiError('El insumo con ID x no existe en el catálogo', 400))
      .mockResolvedValueOnce({ estado: 'CERRADO', yaEstabaCerrada: false });

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));

    expect(r.estado).toBe('CERRADO');
    expect(r.aviso).toBe('Insumos o equipos no registrados en el servidor; avise a la oficina.');
    expect(api.cerrarInspeccion).toHaveBeenCalledTimes(2);
    expect(api.cerrarInspeccion).toHaveBeenNthCalledWith(1, INSPECCION, 'tok', DATOS_CIERRE);
    expect(api.cerrarInspeccion).toHaveBeenNthCalledWith(2, INSPECCION, 'tok', null);
    expect(await envios.obtener(SERVICIO)).toMatchObject({
      cierre: 'CERRADO',
      avisoCierre: 'Insumos o equipos no registrados en el servidor; avise a la oficina.',
    });
  });

  it('un 400 al cerrar sin insumos ni equipos no se reintenta: queda pendiente con el motivo', async () => {
    await envios.registrarSeccionFinalizada(SERVICIO, ACTOR, { quedanSeccionesAbiertas: false });
    api.cerrarInspeccion.mockRejectedValue(new ApiError('Datos inválidos', 400));

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));

    expect(r.estado).toBe('CIERRE_DENEGADO');
    expect(api.cerrarInspeccion).toHaveBeenCalledTimes(1);
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('RECHAZADO');
  });

  it('el 409 al cerrar (ya estaba cerrada) cuenta como cierre exitoso', async () => {
    await servicioFinalizado();
    api.cerrarInspeccion.mockResolvedValue({ estado: 'CERRADO', yaEstabaCerrada: true });
    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));
    expect(r.estado).toBe('CERRADO');
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('CERRADO');
  });

  it('sin cierre pedido (queda otra sección abierta) envía pero no cierra', async () => {
    await outbox.encolar(op(1));
    await envios.registrarSeccionFinalizada(SERVICIO, ACTOR, { quedanSeccionesAbiertas: true });
    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));
    expect(r.estado).toBe('SINCRONIZADO');
    expect(api.cerrarInspeccion).not.toHaveBeenCalled();
  });

  it('si faltan archivos, envía los datos pero no cierra; cuando el archivo sube, cierra', async () => {
    await servicioFinalizado();
    api.subirAUrlPrefirmada.mockRejectedValueOnce(new Error('sin red'));
    const fetchFn = loteAceptado();
    expect((await sincronizarServicio(SERVICIO, deps({ fetchFn }))).estado).toBe('ARCHIVOS_PENDIENTES');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(api.cerrarInspeccion).not.toHaveBeenCalled();
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('PENDIENTE');

    expect((await sincronizarServicio(SERVICIO, deps({ fetchFn }))).estado).toBe('CERRADO');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('si el lote no se aceptó, no cierra', async () => {
    await servicioFinalizado();
    const caido = vi.fn().mockResolvedValue({ ok: false, status: 503, statusText: 'x', json: async () => ({}) });
    expect((await sincronizarServicio(SERVICIO, deps({ fetchFn: caido }))).estado).toBe('ERROR');

    expect(api.cerrarInspeccion).not.toHaveBeenCalled();
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('PENDIENTE');
  });

  it('si el cierre falla por red, en la siguiente pasada solo cierra (con la misma inspección, sin crear otra)', async () => {
    await servicioFinalizado();
    api.cerrarInspeccion.mockRejectedValueOnce(new ErrorDeConexion());

    const r1 = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));
    expect(r1.estado).toBe('ERROR');
    expect(await envios.obtener(SERVICIO)).toMatchObject({ cierre: 'PENDIENTE', inspeccionId: INSPECCION, intentosCierre: 1 });

    api.asegurarInspeccion.mockClear();
    const fetchFn = loteAceptado();
    const rs = await sincronizarPendientes(deps({ fetchFn }));

    expect(rs).toHaveLength(1);
    expect(rs[0].estado).toBe('CERRADO');
    expect(api.asegurarInspeccion).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(api.cerrarInspeccion).toHaveBeenCalledTimes(2);
    expect(api.cerrarInspeccion).toHaveBeenLastCalledWith(INSPECCION, 'tok', DATOS_CIERRE);
  });

  it('si el técnico no participa (403) conserva el cierre rechazado con el motivo del servidor', async () => {
    await servicioFinalizado();
    api.cerrarInspeccion.mockRejectedValue(new ApiError('No tiene permisos para cerrar servicios de otros técnicos', 403));

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));

    expect(r.estado).toBe('CIERRE_DENEGADO');
    expect(r.error).toBe('Usted no figura como participante de este servicio. Avise a su supervisor; cuando lo agregue, toque Reintentar.');
    expect(await envios.listarCierresRechazados()).toEqual([{ servicioId: SERVICIO, motivo: r.error }]);
    expect(await envios.listarCierresPendientes()).toEqual([]);
    expect(await archivos.listarPorInspeccion(SERVICIO)).toHaveLength(1);
  });

  it('no cierra si el servidor rechazó alguna operación del servicio', async () => {
    await servicioFinalizado();
    const rechazo = vi.fn().mockResolvedValue({ ok: false, status: 400, statusText: 'x', json: async () => ({ message: 'payload inválido' }) });
    await sincronizarServicio(SERVICIO, deps({ fetchFn: rechazo }));

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));

    expect(r.estado).toBe('DATOS_RECHAZADOS');
    expect(r.error).toMatch(/rechaz/i);
    expect(api.cerrarInspeccion).not.toHaveBeenCalled();
  });

  it('si el servidor ya tiene la inspección cerrada y solo faltaba el cierre, lo da por hecho', async () => {
    await envios.registrarSeccionFinalizada(SERVICIO, ACTOR, { quedanSeccionesAbiertas: false });
    api.asegurarInspeccion.mockResolvedValue({ id: INSPECCION, estado: 'CERRADO' });
    const onInspeccionCerrada = vi.fn();

    const r = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado(), onInspeccionCerrada }));

    expect(r.estado).toBe('CERRADO');
    expect(api.cerrarInspeccion).not.toHaveBeenCalled();
    expect(onInspeccionCerrada).not.toHaveBeenCalled();
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('CERRADO');
  });

  it('con la sesión vencida (401) lo dice claramente y conserva todo en el teléfono', async () => {
    await servicioFinalizado();
    api.asegurarInspeccion.mockRejectedValueOnce(new SesionVencidaError());
    const r1 = await sincronizarServicio(SERVICIO, deps({ fetchFn: loteAceptado() }));
    expect(r1).toMatchObject({ estado: 'SESION_VENCIDA', error: MENSAJE_SESION_VENCIDA });

    const lote401 = vi.fn().mockResolvedValue({ ok: false, status: 401, statusText: 'Unauthorized', json: async () => ({}) });
    const r2 = await sincronizarServicio(SERVICIO, deps({ fetchFn: lote401 }));
    expect(r2.estado).toBe('SESION_VENCIDA');

    expect(outbox.obtenerPendientes()).toHaveLength(2);
    expect((await envios.obtener(SERVICIO))?.cierre).toBe('PENDIENTE');
    expect(api.cerrarInspeccion).not.toHaveBeenCalled();
  });

  it('H-007: si le cambian el acceso a mitad del envío no pierde nada; al ingresar de nuevo se envía todo y se cierra', async () => {
    await servicioFinalizado();
    const antes = outbox.obtenerPendientes().map((p) => p.operacion);
    const revocada = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ codigo: 'ACCESO_ACTUALIZADO', message: 'Su acceso fue actualizado. Ingrese nuevamente.' }),
    });
    const [cortada] = await sincronizarPendientes(deps({ fetchFn: revocada, token: 'revocado' }));
    expect(cortada.estado).toBe('SESION_VENCIDA');
    expect(await archivos.listarPorInspeccion(SERVICIO)).toHaveLength(1);

    // La app se cierra y el técnico ingresa otra vez: la cola se vuelve a leer del teléfono.
    outbox = new OutboxQueue(db);
    await outbox.inicializar();
    expect(outbox.obtenerPendientes().map((p) => p.operacion)).toEqual(antes);
    const fetchFn = loteAceptado();
    const [enviada] = await sincronizarPendientes(deps({ fetchFn, token: 'nuevo' }));

    expect(enviada.estado).toBe('CERRADO');
    const pedidos = vi.mocked(fetchFn).mock.calls;
    expect(pedidos.flatMap(([, init]) => JSON.parse(String(init?.body)).operaciones.map((o: OperacionSync) => o.operationId))).toEqual(
      antes.map((o) => o.operationId),
    );
    expect(pedidos[0][1]?.headers).toMatchObject({ Authorization: 'Bearer nuevo' });
    expect(outbox.obtenerPendientes()).toEqual([]);
    expect(api.cerrarInspeccion).toHaveBeenCalledWith(INSPECCION, 'nuevo', DATOS_CIERRE);
  });
});

describe('MobileApiClient.asegurarInspeccion', () => {
  const json = (body: unknown, status = 200) =>
    ({ ok: status < 400, status, json: async () => body }) as Response;

  it('usa la inspección existente sin crear otra: el POST idempotente la devuelve, con el token', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ id: INSPECCION, estado: 'BORRADOR' }, 201));
    const cliente = new MobileApiClient(URL_API, fetchFn as unknown as typeof fetch);
    expect(await cliente.asegurarInspeccion(SERVICIO, 'tok')).toEqual({ id: INSPECCION, estado: 'BORRADOR' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][1].method).toBe('POST');
    expect(fetchFn.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
  });

  it('crea la inspección si el servidor aún no tiene una', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ id: INSPECCION, estado: 'BORRADOR' }, 201));
    const cliente = new MobileApiClient(URL_API, fetchFn as unknown as typeof fetch);
    expect((await cliente.asegurarInspeccion(SERVICIO)).id).toBe(INSPECCION);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ servicioId: SERVICIO });
  });
});
