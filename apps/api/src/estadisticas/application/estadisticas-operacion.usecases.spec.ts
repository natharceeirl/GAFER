import { ObtenerConsumoInsumosUseCase, ObtenerServiciosPorTipoUseCase } from './estadisticas-operacion.usecases';
import { EstadisticasOperacionRepository } from '../domain/ports/estadisticas-operacion.repository';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const TECNICO = 'b1111111-1111-4111-8111-111111111111';
const INSUMO = 'a1111111-1111-4111-8111-111111111111';

function repo(): jest.Mocked<EstadisticasOperacionRepository> {
  return {
    inspeccionesPorTipo: jest.fn().mockResolvedValue([{ fecha: '2026-11-10', tipo: 'DSS' }]),
    consumosPorCliente: jest.fn().mockResolvedValue([]),
    lineasDeConsumo: jest.fn().mockResolvedValue([
      { clienteId: CLIENTE, inspeccionId: 'i1', fecha: '2026-11-10', insumoId: INSUMO, cantidad: 500, unidad: 'ml', insumo: { nombre: 'Ciper', unidad: 'L' } },
    ]),
  };
}

describe('Servicios por tipo y consumo de insumos del panel', () => {
  const filtro = { desde: '2026-11-01', hasta: '2026-11-30', clienteId: CLIENTE, tecnicoId: TECNICO };

  it('servicios por tipo: filtra en el repositorio y cuenta por tipo y mes', async () => {
    const r = repo();
    const resultado = await new ObtenerServiciosPorTipoUseCase(r).ejecutar(filtro);
    expect(r.inspeccionesPorTipo).toHaveBeenCalledWith(filtro);
    expect(resultado.totales.DSS).toBe(1);
    expect(resultado.porMes).toHaveLength(1);
  });

  it('pasa el tipo de servicio al repositorio (spec §10.1)', async () => {
    const r = repo();
    const conTipo = { ...filtro, tipoServicio: 'LTG' as const };
    await new ObtenerServiciosPorTipoUseCase(r).ejecutar(conTipo);
    await new ObtenerConsumoInsumosUseCase(r).ejecutar(conTipo);
    expect(r.inspeccionesPorTipo).toHaveBeenCalledWith(conTipo);
    expect(r.lineasDeConsumo).toHaveBeenCalledWith(conTipo);
  });

  it('consumo de insumos: filtra en el repositorio y convierte a la unidad del insumo', async () => {
    const r = repo();
    const resultado = await new ObtenerConsumoInsumosUseCase(r).ejecutar(filtro);
    expect(r.lineasDeConsumo).toHaveBeenCalledWith(filtro);
    expect(resultado.insumos[0]).toMatchObject({ insumoId: INSUMO, unidad: 'L', total: 0.5 });
  });
});
