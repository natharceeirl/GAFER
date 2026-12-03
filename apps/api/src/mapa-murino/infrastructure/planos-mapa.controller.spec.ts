import type { CargoPersonal, EstacionVisitaEntrada } from '@gafer/contracts';
import type { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { CrearPlanoUseCase } from '../application/crear-plano.usecase';
import { ListarPlanosUseCase } from '../application/listar-planos.usecase';
import { ListarVisitasPlanoUseCase } from '../application/listar-visitas-plano.usecase';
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
  const controller = new PlanosMapaController(
    new CrearPlanoUseCase(repo),
    new ListarPlanosUseCase(repo),
    new ListarVisitasPlanoUseCase(repo),
    new ObtenerMapaVisitaUseCase(repo),
    new RegistrarVisitaMapaUseCase(repo),
    new ObtenerEstadoMapaSyncUseCase(new MapaSyncRepositoryMemory(repo)),
    new LeerImagenPlanoUseCase(new ImagenPlanoRepositoryMemory(), new AlmacenImagenPlanoMemory()),
  );
  const plano = await controller.crear(PROYECTO, { nombre: 'Planta', puntos: [], cerrado: true });
  const registrar = (actor: TokenPayload) => controller.registrar(plano.id, 'v1', { estaciones: [estacion] }, actor);
  return { controller, plano, registrar };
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

  it('un Técnico recibe 403 si la visita no tiene titular', async () => {
    const { registrar } = await armar(null);
    await expect(registrar(usuario('TECNICO_OPERADOR', TITULAR))).rejects.toThrow(PermisoMapaError);
  });

  it.each<CargoPersonal>(['SUPERVISOR', 'ADMINISTRADOR'])('el %s registra aunque no sea el titular, también sin titular', async (cargo) => {
    expect((await (await armar(TITULAR)).registrar(usuario(cargo))).estaciones).toHaveLength(1);
    expect((await (await armar(null)).registrar(usuario(cargo))).estaciones).toHaveLength(1);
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
});
