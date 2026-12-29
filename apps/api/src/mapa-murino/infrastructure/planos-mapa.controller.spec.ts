import type { CargoPersonal, EstacionVisitaEntrada } from '@gafer/contracts';
import type { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { CrearPlanoUseCase } from '../application/crear-plano.usecase';
import { ListarPlanosUseCase } from '../application/listar-planos.usecase';
import { ListarVisitasPlanoUseCase } from '../application/listar-visitas-plano.usecase';
import { ObtenerSedeInicialUseCase } from '../application/obtener-sede-inicial.usecase';
import { ObtenerMapaVisitaUseCase } from '../application/obtener-mapa-visita.usecase';
import { ObtenerEstadoMapaSyncUseCase } from '../application/obtener-estado-mapa-sync.usecase';
import { RegistrarVisitaMapaUseCase } from '../application/registrar-visita-mapa.usecase';
import { LeerImagenPlanoUseCase } from '../application/leer-imagen-plano.usecase';
import { PermisoMapaError } from '../domain/registro-visita';
import { AlmacenImagenPlanoMemory } from './almacen-imagen-plano.memory';
import { ImagenPlanoRepositoryMemory } from './imagen-plano.repository.memory';
import { MapaRepositoryMemory } from './mapa.repository.memory';
import { MapaSyncRepositoryMemory } from './mapa-sync.repository.memory';
import { PlanosMapaController } from './planos-mapa.controller';

const PROYECTO = 'p1';
const TITULAR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTRO_TECNICO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const estacion: EstacionVisitaEntrada = {
  estacionId: '11111111-1111-4111-8111-111111111111',
  numero: 1,
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 10, y: 10 },
  instalada: true,
  reubicada: false,
  inspeccion: null,
};

const usuario = (cargo: CargoPersonal, id: string = OTRO_TECNICO): TokenPayload => ({
  id,
  dni: '00000000',
  usuario: `${cargo}.PRUEBA`,
  cargo,
  nombreCompleto: 'Prueba',
  exp: 0,
});

async function armar(tecnicoTitularId: string | null) {
  const repo = new MapaRepositoryMemory();
  repo.sembrarProyecto(PROYECTO);
  repo.sembrarVisita({ id: 'v1', proyectoId: PROYECTO, fecha: '2026-03-01', hora: '08:00', estadoCampo: 'EN_CURSO', tecnicoTitularId });
  const sync = new MapaSyncRepositoryMemory(repo);
  const controller = new PlanosMapaController(
    new CrearPlanoUseCase(repo),
    new ListarPlanosUseCase(repo),
    new ListarVisitasPlanoUseCase(repo),
    new ObtenerMapaVisitaUseCase(repo),
    new RegistrarVisitaMapaUseCase(repo),
    new ObtenerEstadoMapaSyncUseCase(sync),
    new LeerImagenPlanoUseCase(new ImagenPlanoRepositoryMemory(), new AlmacenImagenPlanoMemory()),
    new ObtenerSedeInicialUseCase(repo),
  );
  const plano = await controller.crear(PROYECTO, { nombre: 'Planta', puntos: [], cerrado: true }, usuario('SUPERVISOR'));
  const registrar = (actor: TokenPayload) => controller.registrar(plano.id, 'v1', { estaciones: [estacion] }, actor);
  return { repo, sync, controller, plano, registrar };
}

describe('PlanosMapaController: quién registra el mapa de una visita', () => {
  it('el Técnico titular de la visita registra su mapa', async () => {
    const { registrar } = await armar(TITULAR);
    const mapa = await registrar(usuario('TECNICO_OPERADOR', TITULAR));
    expect(mapa.estaciones).toHaveLength(1);
  });

  it('otro Técnico recibe 403 y no se guarda nada', async () => {
    const { registrar, controller, plano } = await armar(TITULAR);
    await expect(registrar(usuario('TECNICO_OPERADOR', OTRO_TECNICO))).rejects.toThrow(PermisoMapaError);
    await expect(registrar(usuario('TECNICO_OPERADOR', OTRO_TECNICO))).rejects.toThrow('técnico titular');
    expect(await controller.visitas(plano.id)).toEqual([]);
  });

  it('una visita sin titular la registra cualquier Técnico, y sigue sin titular', async () => {
    const { repo, registrar } = await armar(null);
    expect((await registrar(usuario('TECNICO_OPERADOR', OTRO_TECNICO))).estaciones).toHaveLength(1);
    expect((await repo.buscarVisita('v1'))?.tecnicoTitularId).toBeNull();
  });

  it('un Técnico que participa en la inspección de la visita de otro titular registra su mapa', async () => {
    const { repo, registrar } = await armar(TITULAR);
    repo.sembrarParticipantes('v1', [OTRO_TECNICO]);
    expect((await registrar(usuario('TECNICO_OPERADOR', OTRO_TECNICO))).estaciones).toHaveLength(1);
  });

  it.each<CargoPersonal>(['SUPERVISOR', 'ADMINISTRADOR'])('el %s registra aunque no sea el titular, también sin titular', async (cargo) => {
    expect((await (await armar(TITULAR)).registrar(usuario(cargo))).estaciones).toHaveLength(1);
    expect((await (await armar(null)).registrar(usuario(cargo))).estaciones).toHaveLength(1);
  });

  it('el estado del mapa de una inspección lo ve el Técnico que participa; otro Técnico recibe 403', async () => {
    const { sync, controller } = await armar(TITULAR);
    const INSP = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    sync.sembrarParticipantes(INSP, [TITULAR]);
    await sync.guardarEstado(INSP, { estado: 'ACTUALIZADO', visitaId: 'v1', planos: [], motivos: [] });

    await expect(controller.sincronizacion(INSP, usuario('TECNICO_OPERADOR', TITULAR))).resolves.toMatchObject({ estado: 'ACTUALIZADO' });
    await expect(controller.sincronizacion(INSP, usuario('TECNICO_OPERADOR', OTRO_TECNICO))).rejects.toThrow(PermisoMapaError);
    await expect(controller.sincronizacion(INSP, usuario('SUPERVISOR'))).resolves.toMatchObject({ estado: 'ACTUALIZADO' });
  });

  it('cualquier Técnico lee el mapa de la visita', async () => {
    const { registrar, controller, plano } = await armar(TITULAR);
    await registrar(usuario('SUPERVISOR'));
    expect((await controller.mapa(plano.id, 'v1')).estaciones).toHaveLength(1);
  });

  it('un plano sin imagen se lista y se ve con imagen null (GAF-101)', async () => {
    const { registrar, controller, plano } = await armar(TITULAR);
    expect(plano.imagen).toBeNull();
    expect((await controller.listar(PROYECTO))[0].imagen).toBeNull();
    await registrar(usuario('SUPERVISOR'));
    expect((await controller.mapa(plano.id, 'v1')).imagen).toBeNull();
  });

  it('el Técnico titular de una visita activa crea planos; otro Técnico o con visita en revisión recibe 403', async () => {
    const { repo, controller } = await armar(TITULAR);
    const id = '33333333-3333-4333-8333-333333333333';
    const res1 = { status: jest.fn() };
    const creado = await controller.crear(PROYECTO, { id, nombre: 'Almacén', puntos: [], cerrado: false }, usuario('TECNICO_OPERADOR', TITULAR), res1 as never);
    expect(creado).toMatchObject({ id, proyectoId: PROYECTO, nombre: 'Almacén' });
    expect(res1.status).not.toHaveBeenCalled();

    // Reenvío idempotente con el mismo id y nombre: devuelve 200 y el mismo plano.
    const res2 = { status: jest.fn() };
    const repetido = await controller.crear(PROYECTO, { id, nombre: 'Almacén', puntos: [], cerrado: false }, usuario('TECNICO_OPERADOR', TITULAR), res2 as never);
    expect(repetido).toEqual(creado);
    expect(res2.status).toHaveBeenCalledWith(200);

    // Otro técnico no es titular -> 403.
    await expect(
      controller.crear(PROYECTO, { nombre: 'Ajeno', puntos: [], cerrado: false }, usuario('TECNICO_OPERADOR', OTRO_TECNICO)),
    ).rejects.toThrow(PermisoMapaError);

    // Si su única visita pasa a EN_REVISION -> 403.
    repo.cambiarEstadoVisita('v1', 'EN_REVISION');
    await expect(
      controller.crear(PROYECTO, { nombre: 'Cerrado', puntos: [], cerrado: false }, usuario('TECNICO_OPERADOR', TITULAR)),
    ).rejects.toThrow(PermisoMapaError);
  });
});
