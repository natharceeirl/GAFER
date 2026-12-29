import { ImagenPlanoRepositoryMemory } from '../infrastructure/imagen-plano.repository.memory';
import { MapaRepositoryMemory } from '../infrastructure/mapa.repository.memory';
import { MapaSyncRepositoryMemory } from '../infrastructure/mapa-sync.repository.memory';
import { ObtenerMapaVisitaUseCase } from './obtener-mapa-visita.usecase';
import { ProyectarSyncEnMapaUseCase } from './proyectar-sync-en-mapa.usecase';
import { RegistrarVisitaMapaUseCase } from './registrar-visita-mapa.usecase';

const PROYECTO = 'p1';
const INSP = 'i1';
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

const inspeccion = { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L-1', vencimiento: '2027-01-01', huboConsumo: false, estadoFisico: 'BUENAS_CONDICIONES' };
const TECNICO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTRO_TECNICO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SUPERVISOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const instalar = (numero: number, extra: object = {}, actorId = TECNICO) => ({
  tipo: 'REGISTRO_ESTACION',
  actorId,
  payload: { numeroEstacion: numero, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicion: { x: 10 * numero, y: 10 }, ...extra },
});
const inspeccionar = (numero: number, extra: object = {}) => ({ tipo: 'REGISTRO_ESTACION', actorId: TECNICO, payload: { numeroEstacion: numero, ...inspeccion, ...extra } });

async function armar(planos: string[] = [P1]) {
  const mapa = new MapaRepositoryMemory();
  mapa.sembrarProyecto(PROYECTO);
  for (const [i, id] of planos.entries()) await mapa.crearPlano({ id, proyectoId: PROYECTO, nombre: `Plano ${i + 1}`, puntos: [], cerrado: false });
  mapa.sembrarVisita({ id: 'v1', proyectoId: PROYECTO, fecha: '2026-02-01', hora: '08:00', estadoCampo: 'EN_CURSO', tecnicoTitularId: TECNICO });
  mapa.sembrarVisita({ id: 'v2', proyectoId: PROYECTO, fecha: '2026-02-15', hora: '08:00', estadoCampo: 'EN_CURSO', tecnicoTitularId: TECNICO });
  const sync = new MapaSyncRepositoryMemory(mapa);
  sync.sembrarPersonal(TECNICO, 'TECNICO_OPERADOR');
  sync.sembrarPersonal(OTRO_TECNICO, 'TECNICO_OPERADOR');
  sync.sembrarPersonal(SUPERVISOR, 'SUPERVISOR');
  sync.sembrarInspeccion(INSP, { proyectoId: PROYECTO, visitaId: 'v1' });
  const imagenes = new ImagenPlanoRepositoryMemory();
  let n = 0;
  const registrar = new RegistrarVisitaMapaUseCase(mapa);
  const uc = new ProyectarSyncEnMapaUseCase(
    mapa,
    sync,
    registrar,
    () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    imagenes,
  );
  return { mapa, sync, imagenes, uc, registrar, obtener: new ObtenerMapaVisitaUseCase(mapa) };
}

describe('ProyectarSyncEnMapaUseCase (GAF-62)', () => {
  it('lleva al mapa de la visita las estaciones instaladas y guarda el estado ACTUALIZADO', async () => {
    const { uc, sync, obtener } = await armar();
    const r = await uc.ejecutar(INSP, [instalar(1), instalar(2)], { hayCambios: true });
    expect(r).toEqual({ estado: 'ACTUALIZADO', visitaId: 'v1', planos: [P1], motivos: [] });
    expect(await sync.buscarEstado(INSP)).toEqual(r);
    const visto = await obtener.ejecutar(P1, 'v1');
    expect(visto.estaciones.map((e) => e.estacion.numero)).toEqual([1, 2]);
  });

  it('un segundo lote de la misma visita se suma al primero (el id de cada estación se conserva)', async () => {
    const { uc, obtener } = await armar();
    await uc.ejecutar(INSP, [instalar(1)], { hayCambios: true });
    const primero = (await obtener.ejecutar(P1, 'v1')).estaciones[0].estacion.id;
    await uc.ejecutar(INSP, [instalar(1), instalar(2)], { hayCambios: true });
    const visto = await obtener.ejecutar(P1, 'v1');
    expect(visto.estaciones.map((e) => e.estacion.numero)).toEqual([1, 2]);
    expect(visto.estaciones[0].estacion.id).toBe(primero);
  });

  it('un lote parcial de la visita siguiente no retira estaciones: queda PENDIENTE y el mapa anterior intacto', async () => {
    const { uc, sync, obtener } = await armar();
    await uc.ejecutar(INSP, [instalar(1), instalar(2)], { hayCambios: true });
    sync.sembrarInspeccion('i2', { proyectoId: PROYECTO, visitaId: 'v2' });

    const parcial = await uc.ejecutar('i2', [inspeccionar(1)], { hayCambios: true });
    expect(parcial.estado).toBe('PENDIENTE');
    expect(parcial.motivos[0]).toContain('Faltan sincronizar las estaciones 2');
    await expect(obtener.ejecutar(P1, 'v2')).rejects.toThrow();

    const completo = await uc.ejecutar('i2', [inspeccionar(1), inspeccionar(2, { huboConsumo: true, porcentajeConsumo: 25, estadoFisico: undefined })], { hayCambios: true });
    expect(completo.estado).toBe('ACTUALIZADO');
    const visto = await obtener.ejecutar(P1, 'v2');
    expect(visto.estaciones.map((e) => [e.estacion.numero, e.estacion.colorIcono])).toEqual([[1, 'VERDE'], [2, 'ROJO']]);
  });

  it('sin visita resoluble queda PENDIENTE con el motivo del contexto', async () => {
    const { uc, sync } = await armar();
    sync.sembrarInspeccion(INSP, { proyectoId: PROYECTO, visitaId: null, motivoSinVisita: 'No hay visita programada' });
    const r = await uc.ejecutar(INSP, [instalar(1)], { hayCambios: true });
    expect(r).toEqual({ estado: 'PENDIENTE', visitaId: null, planos: [], motivos: ['No hay visita programada'] });
  });

  it('con varios planos y sin planoId queda PENDIENTE; con planoId llega al plano indicado', async () => {
    const { uc, obtener } = await armar([P1, P2]);
    expect((await uc.ejecutar(INSP, [instalar(1)], { hayCambios: true })).estado).toBe('PENDIENTE');
    const r = await uc.ejecutar(INSP, [instalar(1, { planoId: P2 })], { hayCambios: true });
    expect(r).toMatchObject({ estado: 'ACTUALIZADO', planos: [P2] });
    expect((await obtener.ejecutar(P2, 'v1')).estaciones).toHaveLength(1);
  });

  it('una regla del mapa incumplida queda PENDIENTE con su mensaje, sin lanzar', async () => {
    const { uc, mapa } = await armar();
    mapa.cambiarEstadoVisita('v1', 'EN_REVISION');
    const r = await uc.ejecutar(INSP, [instalar(1)], { hayCambios: true });
    expect(r.estado).toBe('PENDIENTE');
    expect(r.motivos[0]).toContain('en revisión');
  });

  it('un error inesperado queda PENDIENTE con un motivo genérico, sin lanzar', async () => {
    const { uc, mapa } = await armar();
    jest.spyOn(mapa, 'listarPlanos').mockRejectedValueOnce(new Error('conexión perdida'));
    const r = await uc.ejecutar(INSP, [instalar(1)], { hayCambios: true });
    expect(r.estado).toBe('PENDIENTE');
    expect(r.motivos[0]).toContain('se reintentará');
  });

  it('sin cambios nuevos y con el mapa ya ACTUALIZADO no vuelve a escribir', async () => {
    const { uc, mapa } = await armar();
    await uc.ejecutar(INSP, [instalar(1)], { hayCambios: true });
    const espia = jest.spyOn(mapa, 'registrarEnVisita');
    const r = await uc.ejecutar(INSP, [instalar(1)], { hayCambios: false });
    expect(r.estado).toBe('ACTUALIZADO');
    expect(espia).not.toHaveBeenCalled();
  });

  it('sin operaciones de estación informa SIN_ESTACIONES', async () => {
    const { uc } = await armar();
    const r = await uc.ejecutar(INSP, [{ tipo: 'REGISTRO_OBSERVACIONES', actorId: TECNICO, payload: { texto: 'x' } }], { hayCambios: true });
    expect(r).toEqual({ estado: 'SIN_ESTACIONES', visitaId: 'v1', planos: [], motivos: [] });
  });

  it('si un técnico que no es el titular registró estaciones, no escribe el mapa y queda PENDIENTE con el motivo', async () => {
    const { uc, mapa } = await armar();
    const espia = jest.spyOn(mapa, 'registrarEnVisita');
    const r = await uc.ejecutar(INSP, [instalar(1), instalar(2, {}, OTRO_TECNICO)], { hayCambios: true });
    expect(r).toEqual({
      estado: 'PENDIENTE',
      visitaId: 'v1',
      planos: [],
      motivos: [`El técnico ${OTRO_TECNICO} no es el titular de la visita ni participa en su inspección: no registra su mapa murino`],
    });
    expect(espia).not.toHaveBeenCalled();
  });

  describe('visita sin titular: la atiende cualquier técnico activo (spec v6 §4 y §9)', () => {
    async function armarSinTitular() {
      const ctx = await armar();
      ctx.mapa.sembrarVisita({ id: 'v3', proyectoId: PROYECTO, fecha: '2026-03-01', hora: '08:00', estadoCampo: 'EN_CURSO', tecnicoTitularId: null });
      ctx.sync.sembrarInspeccion('i3', { proyectoId: PROYECTO, visitaId: 'v3' });
      return ctx;
    }

    it('el técnico escribe el mapa a su nombre y la visita sigue sin titular', async () => {
      const { uc, mapa, registrar } = await armarSinTitular();
      const espia = jest.spyOn(registrar, 'ejecutar');
      expect(await uc.ejecutar('i3', [instalar(1)], { hayCambios: true })).toEqual({ estado: 'ACTUALIZADO', visitaId: 'v3', planos: [P1], motivos: [] });
      expect(espia.mock.calls[0][3]).toEqual({ id: TECNICO, cargo: 'TECNICO_OPERADOR' });
      expect((await mapa.buscarVisita('v3'))?.tecnicoTitularId).toBeNull();
    });

    it('un mapa que quedó PENDIENTE por la regla anterior se proyecta con el siguiente lote, aunque no traiga cambios', async () => {
      const { uc, sync } = await armarSinTitular();
      await sync.guardarEstado('i3', { estado: 'PENDIENTE', visitaId: 'v3', planos: [], motivos: ['La visita no tiene técnico titular'] });
      expect((await uc.ejecutar('i3', [instalar(1)], { hayCambios: false })).estado).toBe('ACTUALIZADO');
    });

    it('un Supervisor también', async () => {
      const { uc } = await armarSinTitular();
      expect((await uc.ejecutar('i3', [instalar(1, {}, SUPERVISOR)], { hayCambios: true })).estado).toBe('ACTUALIZADO');
    });
  });

  it('un técnico que ya participa en la inspección de la visita de otro titular escribe el mapa; la visita conserva su titular', async () => {
    const { uc, mapa } = await armar();
    mapa.sembrarParticipantes('v1', [OTRO_TECNICO]);
    expect((await uc.ejecutar(INSP, [instalar(1), instalar(2, {}, OTRO_TECNICO)], { hayCambios: true })).estado).toBe('ACTUALIZADO');
    expect((await mapa.buscarVisita('v1'))?.tecnicoTitularId).toBe(TECNICO);
  });

  it('un Supervisor que sincroniza la visita de otro titular escribe el mapa', async () => {
    const { uc } = await armar();
    expect((await uc.ejecutar(INSP, [instalar(1, {}, SUPERVISOR)], { hayCambios: true })).estado).toBe('ACTUALIZADO');
  });

  it('con posicionEnImagen y sin posicion deriva la posición para la visita y guarda la ubicación en la imagen vigente', async () => {
    const { uc, imagenes, obtener } = await armar();
    await imagenes.agregarVersion(P1, {
      storageKey: `planos/${P1}/00000000-0000-4000-8000-000000000099.png`,
      contentType: 'image/png',
      tamanoBytes: 128,
      vigenteDesde: '2026-02-01',
      subidaPor: TECNICO,
    });
    const opSinPosicion = {
      tipo: 'REGISTRO_ESTACION',
      actorId: TECNICO,
      payload: { numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicionEnImagen: { x: 0.35, y: 0.62 } },
    };

    const r = await uc.ejecutar(INSP, [opSinPosicion], { hayCambios: true });
    expect(r).toEqual({ estado: 'ACTUALIZADO', visitaId: 'v1', planos: [P1], motivos: [] });

    const visto = await obtener.ejecutar(P1, 'v1');
    expect(visto.estaciones[0].posicion).toEqual({ x: 350, y: 620 });
    expect(await imagenes.ubicaciones(P1, 1)).toEqual([
      { estacionId: visto.estaciones[0].estacion.id, posicion: { x: 0.35, y: 0.62 } },
    ]);
  });

  it('con posicionEnImagen en un plano sin imagen registra la visita igual y omite la ubicación en imagen sin fallar', async () => {
    const { uc, imagenes, obtener } = await armar();
    const opSinPosicion = {
      tipo: 'REGISTRO_ESTACION',
      actorId: TECNICO,
      payload: { numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicionEnImagen: { x: 0.2, y: 0.8 } },
    };

    const r = await uc.ejecutar(INSP, [opSinPosicion], { hayCambios: true });
    expect(r).toEqual({ estado: 'ACTUALIZADO', visitaId: 'v1', planos: [P1], motivos: [] });
    expect((await obtener.ejecutar(P1, 'v1')).estaciones[0].posicion).toEqual({ x: 200, y: 800 });
    expect(await imagenes.versiones(P1)).toEqual([]);
  });

  it('un error al guardar la ubicación en imagen no rechaza ni deja pendiente el mapa de la visita', async () => {
    const { uc, imagenes, obtener } = await armar();
    await imagenes.agregarVersion(P1, {
      storageKey: `planos/${P1}/00000000-0000-4000-8000-000000000099.png`,
      contentType: 'image/png',
      tamanoBytes: 128,
      vigenteDesde: '2026-02-01',
      subidaPor: TECNICO,
    });
    jest.spyOn(imagenes, 'ubicarEnVigente').mockRejectedValueOnce(new Error('fallo transitorio'));
    const opSinPosicion = {
      tipo: 'REGISTRO_ESTACION',
      actorId: TECNICO,
      payload: { numeroEstacion: 1, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA', posicionEnImagen: { x: 0.5, y: 0.5 } },
    };

    const r = await uc.ejecutar(INSP, [opSinPosicion], { hayCambios: true });
    expect(r).toMatchObject({ estado: 'ACTUALIZADO', visitaId: 'v1', planos: [P1] });
    // El estado del mapa dice por qué las estaciones no quedaron ubicadas sobre la imagen.
    expect(r.motivos).toEqual([expect.stringContaining('fallo transitorio')]);
    expect((await obtener.ejecutar(P1, 'v1')).estaciones).toHaveLength(1);
  });
});

describe('ProyectarSyncEnMapaUseCase: atención en sede sin visita programada (GAF-114)', () => {
  const sinProgramar = { proyectoId: PROYECTO, visitaId: null, sinVisitaProgramada: true, motivoSinVisita: 'No hay visita programada' };

  it('crea la visita de atención con el técnico como titular, la vincula y actualiza el mapa', async () => {
    const { uc, sync, mapa, obtener } = await armar();
    sync.sembrarInspeccion('i9', sinProgramar);

    const r = await uc.ejecutar('i9', [instalar(1), instalar(2)], { hayCambios: true });

    expect(sync.atencionesCreadas()).toEqual([{ inspeccionId: 'i9', titularId: TECNICO }]);
    const visitaId = r.visitaId!;
    expect(r).toEqual({ estado: 'ACTUALIZADO', visitaId, planos: [P1], motivos: [] });
    expect(await mapa.buscarVisita(visitaId)).toMatchObject({ estadoCampo: 'EN_CURSO', tecnicoTitularId: TECNICO });
    expect((await sync.contextoDeInspeccion('i9'))?.visitaId).toBe(visitaId);
    expect((await obtener.ejecutar(P1, visitaId)).estaciones).toHaveLength(2);
  });

  it('la visita de la atención lleva la fecha en que se trabajó en el campo (Lima), no la del día en que llegó el lote', async () => {
    const { uc, sync, mapa } = await armar();
    sync.sembrarInspeccion('i9', sinProgramar);
    const conHora = (op: ReturnType<typeof instalar>, clienteTimestamp: string) => ({ ...op, payload: { ...op.payload, clienteTimestamp } });
    // 03:00 UTC del 1 de febrero es todavía 31 de enero en Lima; la operación más temprana decide.
    const r = await uc.ejecutar('i9', [conHora(instalar(2), '2026-02-01T15:00:00.000Z'), conHora(instalar(1), '2026-02-01T03:00:00.000Z')], { hayCambios: true });
    expect((await mapa.buscarVisita(r.visitaId!))?.fecha).toBe('2026-01-31');
  });

  it('un lote reenviado no crea otra visita: usa la que quedó vinculada', async () => {
    const { uc, sync } = await armar();
    sync.sembrarInspeccion('i9', sinProgramar);
    const primero = await uc.ejecutar('i9', [instalar(1)], { hayCambios: true });
    const segundo = await uc.ejecutar('i9', [instalar(1), instalar(2)], { hayCambios: true });
    expect(segundo).toMatchObject({ estado: 'ACTUALIZADO', visitaId: primero.visitaId });
    expect(sync.atencionesCreadas()).toHaveLength(1);
  });

  it('si la atendió un Supervisor la visita queda sin titular y el mapa se escribe igual', async () => {
    const { uc, sync } = await armar();
    sync.sembrarInspeccion('i9', sinProgramar);
    const r = await uc.ejecutar('i9', [instalar(1, {}, SUPERVISOR)], { hayCambios: true });
    expect(sync.atencionesCreadas()).toEqual([{ inspeccionId: 'i9', titularId: null }]);
    expect(r.estado).toBe('ACTUALIZADO');
  });

  it('sin operaciones de estación no crea ninguna visita', async () => {
    const { uc, sync } = await armar();
    sync.sembrarInspeccion('i9', sinProgramar);
    const r = await uc.ejecutar('i9', [{ tipo: 'REGISTRO_OBSERVACIONES', actorId: TECNICO, payload: { texto: 'x' } }], { hayCambios: true });
    expect(r.estado).toBe('SIN_ESTACIONES');
    expect(sync.atencionesCreadas()).toEqual([]);
  });

  it('con varias visitas del servicio ese día no crea otra: sigue PENDIENTE', async () => {
    const { uc, sync } = await armar();
    sync.sembrarInspeccion('i9', { proyectoId: PROYECTO, visitaId: null, motivoSinVisita: 'hay varias visitas del servicio' });
    const r = await uc.ejecutar('i9', [instalar(1)], { hayCambios: true });
    expect(r.estado).toBe('PENDIENTE');
    expect(sync.atencionesCreadas()).toEqual([]);
  });
});

describe('ProyectarSyncEnMapaUseCase: reubicación respecto de la imagen vigente', () => {
  it('una estación que la web movió sobre la imagen no queda reubicada cuando la app vuelve con esa ubicación', async () => {
    const { uc, sync, imagenes, obtener } = await armar();
    await imagenes.agregarVersion(P1, {
      storageKey: `planos/${P1}/00000000-0000-4000-8000-000000000099.png`,
      contentType: 'image/png',
      tamanoBytes: 128,
      vigenteDesde: '2026-02-01',
      subidaPor: TECNICO,
    });
    await uc.ejecutar(INSP, [instalar(1, { posicion: undefined, posicionEnImagen: { x: 0.25, y: 0.5 } })], { hayCambios: true });
    const id = (await obtener.ejecutar(P1, 'v1')).estaciones[0].estacion.id;
    // La web la mueve solo sobre la imagen.
    await imagenes.ubicarEnVigente(P1, id, { x: 0.8, y: 0.6 });

    sync.sembrarInspeccion('i2', { proyectoId: PROYECTO, visitaId: 'v2' });
    const r = await uc.ejecutar('i2', [inspeccionar(1, { estacionId: id, posicionEnImagen: { x: 0.8, y: 0.6 } })], { hayCambios: true });
    expect(r.estado).toBe('ACTUALIZADO');
    const v2 = await obtener.ejecutar(P1, 'v2');
    expect(v2.estaciones[0]).toMatchObject({ reubicadaDesde: null, posicion: { x: 250, y: 500 } });
  });
});
