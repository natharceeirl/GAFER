import { ObtenerResumenClientesUseCase } from './obtener-resumen-clientes.usecase';
import { ObtenerControlActividadesUseCase } from './obtener-control-actividades.usecase';
import { ObtenerClientesSinServicioUseCase } from './obtener-clientes-sin-servicio.usecase';
import { EstadisticasOperacionRepository } from '../domain/ports/estadisticas-operacion.repository';
import { ConsumoAgrupado } from '../domain/estadisticas-operacion';
import {
  ActividadTecnicoDatos,
  PanelEstadisticasRepository,
  ResumenClienteDatos,
} from '../domain/ports/panel-estadisticas.repository';

const HOY = '2026-11-20';
const PERIODO = { desde: '2026-11-01', hasta: '2026-11-30' };

function cliente(parcial: Partial<ResumenClienteDatos> = {}): ResumenClienteDatos {
  return {
    clienteId: '11111111-1111-4111-8111-111111111111',
    codigoCorto: 'KAPPA',
    razonSocial: 'Kappa Energía S.A.',
    ultimoServicio: '2026-11-10',
    proximaVisita: '2026-11-25',
    proximoVencimiento: '2026-12-10',
    visitasProgramadas: 4,
    visitasEjecutadas: 3,
    ...parcial,
  };
}

function actividad(parcial: Partial<ActividadTecnicoDatos> = {}): ActividadTecnicoDatos {
  return {
    tecnicoId: '55555555-5555-4555-8555-555555555555',
    tecnicoNombre: 'Juan Perez Gomez',
    visitasProgramadas: 3,
    visitasEjecutadas: 2,
    inspeccionesCerradas: 2,
    inspeccionesAbiertas: 1,
    ...parcial,
  };
}

function repo(datos: { clientes?: ResumenClienteDatos[]; actividad?: ActividadTecnicoDatos[] }) {
  const fake: jest.Mocked<PanelEstadisticasRepository> = {
    resumenClientes: jest.fn().mockResolvedValue(datos.clientes ?? []),
    actividadTecnicos: jest.fn().mockResolvedValue(datos.actividad ?? []),
    clientesUltimoServicio: jest.fn().mockResolvedValue([]),
  };
  return fake;
}

function operacion(grupos: ConsumoAgrupado[] = []): jest.Mocked<EstadisticasOperacionRepository> {
  return {
    inspeccionesPorTipo: jest.fn().mockResolvedValue([]),
    lineasDeConsumo: jest.fn().mockResolvedValue([]),
    consumosPorCliente: jest.fn().mockResolvedValue(grupos),
  };
}

describe('ObtenerResumenClientesUseCase (GAF-71)', () => {
  it('consulta el período con la fecha de hoy y calcula el cumplimiento en porcentaje entero', async () => {
    const r = repo({ clientes: [cliente(), cliente({ clienteId: 'otro', codigoCorto: 'SIGMA', visitasProgramadas: 3, visitasEjecutadas: 2 })] });
    const resultado = await new ObtenerResumenClientesUseCase(r, operacion()).ejecutar(PERIODO, HOY);

    expect(r.resumenClientes).toHaveBeenCalledWith({ ...PERIODO, hoy: HOY });
    expect(resultado.desde).toBe(PERIODO.desde);
    expect(resultado.hasta).toBe(PERIODO.hasta);
    expect(resultado.clientes.map((c) => [c.codigoCorto, c.cumplimiento])).toEqual([
      ['KAPPA', 75],
      ['SIGMA', 67],
    ]);
  });

  it('agrega los consumos recientes de cada cliente, leídos ya agrupados para toda la cartera', async () => {
    const insumo = 'a1111111-1111-4111-8111-111111111111';
    const grupos = [{ clienteId: cliente().clienteId, insumoId: insumo, unidad: 'ml', cantidad: 250, inspecciones: 1, insumo: { nombre: 'Ciper', unidad: 'L' as const } }];
    const op = operacion(grupos);
    const r = repo({ clientes: [cliente(), cliente({ clienteId: 'otro', codigoCorto: 'SIGMA' })] });

    const { clientes } = await new ObtenerResumenClientesUseCase(r, op).ejecutar(PERIODO, HOY);

    expect(op.consumosPorCliente).toHaveBeenCalledWith(PERIODO);
    expect(clientes[0].consumosRecientes).toEqual([{ insumoId: insumo, nombre: 'Ciper', unidad: 'L', cantidad: 0.25, inspecciones: 1 }]);
    expect(clientes[1].consumosRecientes).toEqual([]);
  });

  it('con tipo de servicio filtra el resumen y los consumos por ese tipo', async () => {
    const op = operacion();
    const r = repo({ clientes: [cliente()] });
    await new ObtenerResumenClientesUseCase(r, op).ejecutar({ ...PERIODO, tipoServicio: 'DRT' }, HOY);

    expect(r.resumenClientes).toHaveBeenCalledWith({ ...PERIODO, hoy: HOY, tipoServicio: 'DRT' });
    expect(op.consumosPorCliente).toHaveBeenCalledWith({ ...PERIODO, tipoServicio: 'DRT' });
  });

  it('sin visitas programadas el cumplimiento queda en null, no en 0 ni en 100', async () => {
    const r = repo({ clientes: [cliente({ visitasProgramadas: 0, visitasEjecutadas: 0 })] });
    const { clientes } = await new ObtenerResumenClientesUseCase(r, operacion()).ejecutar(PERIODO, HOY);
    expect(clientes[0].cumplimiento).toBeNull();
  });
});

describe('ObtenerControlActividadesUseCase (GAF-71)', () => {
  it('pasa el técnico y el período al repositorio y calcula el cumplimiento de cada fila', async () => {
    const r = repo({ actividad: [actividad()] });
    const filtro = { ...PERIODO, tecnicoId: '55555555-5555-4555-8555-555555555555' };
    const resultado = await new ObtenerControlActividadesUseCase(r).ejecutar(filtro, HOY);

    expect(r.actividadTecnicos).toHaveBeenCalledWith({ ...filtro, hoy: HOY });
    expect(resultado).toEqual({ ...PERIODO, tecnicos: [{ ...actividad(), cumplimiento: 67 }] });
  });

  it('pasa los filtros de cliente, proyecto y tipo de servicio al repositorio (spec §11)', async () => {
    const r = repo({ actividad: [] });
    const filtro = {
      ...PERIODO,
      clienteId: '11111111-1111-4111-8111-111111111111',
      proyectoId: '77777777-7777-4777-8777-777777777777',
      tipoServicio: 'DSF' as const,
    };
    await new ObtenerControlActividadesUseCase(r).ejecutar(filtro, HOY);
    expect(r.actividadTecnicos).toHaveBeenCalledWith({ ...filtro, hoy: HOY });
  });

  it('deja la fila "sin titular" al final y la omite cuando no tuvo visitas', async () => {
    const sinTitular = actividad({ tecnicoId: null, tecnicoNombre: null, inspeccionesCerradas: 0, inspeccionesAbiertas: 0 });
    const ana = actividad({ tecnicoId: '66666666-6666-4666-8666-666666666666', tecnicoNombre: 'Ana Torres Ruiz' });

    const con = await new ObtenerControlActividadesUseCase(repo({ actividad: [sinTitular, actividad(), ana] })).ejecutar(PERIODO, HOY);
    expect(con.tecnicos.map((t) => t.tecnicoNombre)).toEqual(['Ana Torres Ruiz', 'Juan Perez Gomez', null]);

    const vacia = { ...sinTitular, visitasProgramadas: 0, visitasEjecutadas: 0 };
    const sin = await new ObtenerControlActividadesUseCase(repo({ actividad: [vacia, actividad()] })).ejecutar(PERIODO, HOY);
    expect(sin.tecnicos.map((t) => t.tecnicoNombre)).toEqual(['Juan Perez Gomez']);
  });
});

describe('ObtenerClientesSinServicioUseCase (spec §10.1)', () => {
  it('consulta el último servicio del tipo pedido y deja los clientes con 90 días o más', async () => {
    const r = repo({});
    r.clientesUltimoServicio.mockResolvedValue([
      { clienteId: 'c1', codigoCorto: 'KAPPA', razonSocial: 'Kappa', ultimoServicio: '2026-08-01', alta: '2026-01-01' },
      { clienteId: 'c2', codigoCorto: 'SIGMA', razonSocial: 'Sigma', ultimoServicio: '2026-11-01', alta: '2026-01-01' },
    ]);

    const resultado = await new ObtenerClientesSinServicioUseCase(r).ejecutar({ tipoServicio: 'DRT' }, HOY);

    expect(r.clientesUltimoServicio).toHaveBeenCalledWith('DRT');
    expect(resultado).toEqual({
      hoy: HOY,
      diasUmbral: 90,
      tipoServicio: 'DRT',
      clientes: [{ clienteId: 'c1', codigoCorto: 'KAPPA', razonSocial: 'Kappa', ultimoServicio: '2026-08-01', desde: '2026-08-01', dias: 111 }],
    });
  });

  it('sin tipo de servicio considera todos los servicios', async () => {
    const r = repo({});
    const resultado = await new ObtenerClientesSinServicioUseCase(r).ejecutar({}, HOY);
    expect(r.clientesUltimoServicio).toHaveBeenCalledWith(undefined);
    expect(resultado.tipoServicio).toBeNull();
  });
});
