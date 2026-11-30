import { RegistrarInspeccionUseCase } from './registrar-inspeccion.usecase';
import { InspeccionRepositoryMemory } from '../infrastructure/inspeccion.repository.memory';

const SERVICIO = '22222222-2222-4222-8222-222222222221';
const TECNICO = { id: '33333333-3333-4333-8333-333333333331', nombre: 'Juan Perez' };
const OTRO = { id: '33333333-3333-4333-8333-333333333339', nombre: 'Ana Ruiz' };

describe('RegistrarInspeccionUseCase', () => {
  let repo: InspeccionRepositoryMemory;
  let usecase: RegistrarInspeccionUseCase;

  beforeEach(() => {
    repo = new InspeccionRepositoryMemory();
    usecase = new RegistrarInspeccionUseCase(repo);
  });

  it('registra al técnico que abre la inspección como participante', async () => {
    const creada = await usecase.ejecutar(SERVICIO, { participante: TECNICO });
    expect(creada.tecnicosParticipantes).toEqual([TECNICO]);
    expect((await repo.buscarPorId(creada.id))!.tecnicosParticipantes).toEqual([TECNICO]);
  });

  it('sin participante (Administrador o Supervisor) la abre sin técnicos', async () => {
    const creada = await usecase.ejecutar(SERVICIO);
    expect(creada.tecnicosParticipantes).toEqual([]);
  });

  it('un segundo técnico que abre el mismo borrador se suma como participante', async () => {
    const primera = await usecase.ejecutar(SERVICIO, { participante: TECNICO });
    const segunda = await usecase.ejecutar(SERVICIO, { participante: OTRO });
    expect(segunda.id).toBe(primera.id);
    expect((await repo.buscarPorId(primera.id))!.tecnicosParticipantes).toEqual([TECNICO, OTRO]);
  });
});
