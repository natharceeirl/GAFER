import { ObtenerEstadisticasDrtUseCase } from './obtener-estadisticas-drt.usecase';
import { EstadisticasDrtRepository } from '../domain/ports/estadisticas-drt.repository';

const PLANO = 'a1111111-1111-4111-8111-111111111111';
const CLIENTE = '11111111-1111-4111-8111-111111111111';
const PROYECTO = '77777777-7777-4777-8777-777777777777';

function repo(): jest.Mocked<EstadisticasDrtRepository> {
  return {
    registrosDrt: jest.fn().mockResolvedValue([
      {
        inspeccionId: 'c1111111-1111-4111-8111-111111111111',
        codigoInspeccion: 'INS-1',
        fecha: '2026-11-10',
        proyectoId: PROYECTO,
        proyectoNombre: 'Sede A',
        clienteCodigoCorto: 'QA1',
        acta: { planillaEstaciones: [{ numero: 1, estado: 'CON_CONSUMO', planoId: PLANO, consumoGramos: 12 }] },
      },
    ]),
    nombresDePlanos: jest.fn().mockResolvedValue(new Map([[PLANO, 'Almacén']])),
  };
}

describe('ObtenerEstadisticasDrtUseCase (GAF-106)', () => {
  it('filtra en el repositorio por período, cliente y sede, y resuelve las áreas con los planos de la planilla', async () => {
    const r = repo();
    const filtro = { desde: '2026-11-01', hasta: '2026-11-30', clienteId: CLIENTE, proyectoId: PROYECTO };

    const resultado = await new ObtenerEstadisticasDrtUseCase(r).ejecutar(filtro);

    expect(r.registrosDrt).toHaveBeenCalledWith(filtro);
    expect(r.nombresDePlanos).toHaveBeenCalledWith([PLANO]);
    expect(resultado.porArea).toEqual([{ area: 'Almacén', puntosControl: 1, sinMovimiento: 0, conConsumo: 1, sinAcceso: 0, extraviadas: 0, ceboConsumidoGramos: 12 }]);
    expect(resultado.situacionActual.conConsumo).toBe(1);
  });

  it('aplica el filtro de área al calcular, no en el repositorio', async () => {
    const r = repo();
    const resultado = await new ObtenerEstadisticasDrtUseCase(r).ejecutar({ desde: '2026-11-01', hasta: '2026-11-30', area: 'Patio' });

    expect(r.registrosDrt).toHaveBeenCalledWith({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(resultado.ultimasInspecciones).toEqual([]);
    expect(resultado.areasDisponibles).toEqual(['Almacén']);
  });

  it('sin registros no consulta planos', async () => {
    const r = repo();
    r.registrosDrt.mockResolvedValue([]);
    await new ObtenerEstadisticasDrtUseCase(r).ejecutar({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(r.nombresDePlanos).not.toHaveBeenCalled();
  });
});
