import { ObtenerResumenClientesUseCase } from './obtener-resumen-clientes.usecase';
import { ObtenerControlActividadesUseCase } from './obtener-control-actividades.usecase';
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
    codigoCorto: 'KALLPA',
    razonSocial: 'Kallpa Energía S.A.',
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
  };
  return fake;
}

describe('ObtenerResumenClientesUseCase (GAF-71)', () => {
  it('consulta el período con la fecha de hoy y calcula el cumplimiento en porcentaje entero', async () => {
    const r = repo({ clientes: [cliente(), cliente({ clienteId: 'otro', codigoCorto: 'SAMAY', visitasProgramadas: 3, visitasEjecutadas: 2 })] });
    const resultado = await new ObtenerResumenClientesUseCase(r).ejecutar(PERIODO, HOY);

    expect(r.resumenClientes).toHaveBeenCalledWith({ ...PERIODO, hoy: HOY });
    expect(resultado.desde).toBe(PERIODO.desde);
    expect(resultado.hasta).toBe(PERIODO.hasta);
    expect(resultado.clientes.map((c) => [c.codigoCorto, c.cumplimiento])).toEqual([
      ['KALLPA', 75],
      ['SAMAY', 67],
    ]);
  });

  it('sin visitas programadas el cumplimiento queda en null, no en 0 ni en 100', async () => {
    const r = repo({ clientes: [cliente({ visitasProgramadas: 0, visitasEjecutadas: 0 })] });
    const { clientes } = await new ObtenerResumenClientesUseCase(r).ejecutar(PERIODO, HOY);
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
