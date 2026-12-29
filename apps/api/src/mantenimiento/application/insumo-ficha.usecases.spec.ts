import { InsumoRepositoryMemory } from '../infrastructure/insumo.repository.memory';
import { ActualizarInsumoUseCase } from './actualizar-insumo.usecase';
import { RegistrarInsumoUseCase } from './registrar-insumo.usecase';

/** Datos ficticios: nunca se copian productos, registros ni titulares reales de las fichas del cliente. */
const alta = {
  nombreComercial: 'Producto Demo 20 EC',
  principioActivo: 'Ingrediente Demo A',
  presentacion: 'LIQUIDO' as const,
  unidadMedida: 'L' as const,
  registroDigesa: 'DIGESA-0000-DEMO',
  concentracion: '20%',
  dosisEstandar: '5 ml por litro',
  fichaTecnicaKey: 'insumos/demo/ficha.pdf',
  hojaMsdsKey: 'insumos/demo/msds.pdf',
};

describe('Casos de uso de insumo — ficha técnica', () => {
  it('registra la ficha técnica y la edición cambia solo los campos enviados', async () => {
    const repo = new InsumoRepositoryMemory();
    const registrado = await new RegistrarInsumoUseCase(repo, { buscarPorRazonSocial: async () => null }).execute({
      ...alta,
      fechaVencimientoRegistro: '2029-06-20',
      categoriaToxicologica: 'II',
      antidoto: 'Tratamiento sintomático (demo)',
      periodoReingreso: '2 a 4 horas',
      ingredientesActivos: [{ nombre: 'Ingrediente Demo A', concentracion: '20%' }],
      presentacionesComerciales: ['1 L'],
    });

    await new ActualizarInsumoUseCase(repo, { buscarPorRazonSocial: async () => null }).execute({
      id: registrado.id,
      periodoReingreso: '12 horas',
      antidoto: null,
      titularRegistro: 'Titular Demo S.A.C.',
      ingredientesActivos: [
        { nombre: 'Ingrediente Demo A', concentracion: '20%' },
        { nombre: 'Sinergista Demo', concentracion: '2%' },
      ],
    });

    const guardado = await repo.buscarPorId(registrado.id);
    expect(guardado).toMatchObject({
      fechaVencimientoRegistro: '2029-06-20',
      categoriaToxicologica: 'II',
      antidoto: null,
      periodoReingreso: '12 horas',
      titularRegistro: 'Titular Demo S.A.C.',
      presentacionesComerciales: ['1 L'],
    });
    expect(guardado?.ingredientesActivos).toHaveLength(2);
  });

  it('una edición con un vencimiento inválido no guarda nada', async () => {
    const repo = new InsumoRepositoryMemory();
    const registrado = await new RegistrarInsumoUseCase(repo, { buscarPorRazonSocial: async () => null }).execute({ ...alta, periodoReingreso: '2 horas' });
    const guardar = jest.spyOn(repo, 'guardar');

    await expect(
      new ActualizarInsumoUseCase(repo, { buscarPorRazonSocial: async () => null }).execute({ id: registrado.id, periodoReingreso: '6 horas', fechaVencimientoRegistro: '2029-13-01' }),
    ).rejects.toThrow('vencimiento del registro');
    expect(guardar).not.toHaveBeenCalled();
    expect((await repo.buscarPorId(registrado.id))?.periodoReingreso).toBe('2 horas');
  });
});
