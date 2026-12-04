import { Inject, Injectable } from '@nestjs/common';
import { EstadisticasDrtQuery, EstadisticasDrtResponse } from '@gafer/contracts';
import { ESTADISTICAS_DRT_REPOSITORY, EstadisticasDrtRepository } from '../domain/ports/estadisticas-drt.repository';
import { calcularEstadisticasDrt } from '../domain/estadisticas-drt';

function campo(valor: unknown, nombre: string): unknown {
  return typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>)[nombre] : undefined;
}

/** Identificadores de plano que declara la planilla de cada acta (el acta llega sin validar desde la app). */
function planosDeLasActas(actas: unknown[]): string[] {
  const ids = actas.flatMap((acta) => {
    const planilla = campo(acta, 'planillaEstaciones');
    if (!Array.isArray(planilla)) return [];
    return planilla.flatMap((estacion) => {
      const planoId = campo(estacion, 'planoId');
      return typeof planoId === 'string' ? [planoId] : [];
    });
  });
  return [...new Set(ids)];
}

/** GAF-106: gráficos DRT del panel; el período, el cliente y la sede filtran la consulta, el área se aplica al calcular. */
@Injectable()
export class ObtenerEstadisticasDrtUseCase {
  constructor(@Inject(ESTADISTICAS_DRT_REPOSITORY) private readonly repo: EstadisticasDrtRepository) {}

  async ejecutar(filtro: EstadisticasDrtQuery): Promise<EstadisticasDrtResponse> {
    const registros = await this.repo.registrosDrt({
      desde: filtro.desde,
      hasta: filtro.hasta,
      ...(filtro.clienteId ? { clienteId: filtro.clienteId } : {}),
      ...(filtro.proyectoId ? { proyectoId: filtro.proyectoId } : {}),
    });
    const planoIds = planosDeLasActas(registros.map((r) => r.acta));
    const planos = planoIds.length > 0 ? await this.repo.nombresDePlanos(planoIds) : new Map<string, string>();
    return calcularEstadisticasDrt(registros, planos, {
      desde: filtro.desde,
      hasta: filtro.hasta,
      ...(filtro.area ? { area: filtro.area } : {}),
    });
  }
}
