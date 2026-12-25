import { Inject, Injectable } from '@nestjs/common';
import { ControlActividadesQuery, ControlActividadesResponse } from '@gafer/contracts';
import { PANEL_ESTADISTICAS_REPOSITORY, PanelEstadisticasRepository } from '../domain/ports/panel-estadisticas.repository';
import { porcentajeCumplimiento } from '../domain/cumplimiento';
import { fechaHoyLima } from '../../shared/fecha-hoy';

/**
 * GAF-71: visitas e inspecciones de cada técnico en el período; las visitas sin titular van en una fila aparte, al final.
 * Filtros opcionales (spec §11): técnico, cliente, sede y tipo de servicio.
 */
@Injectable()
export class ObtenerControlActividadesUseCase {
  constructor(@Inject(PANEL_ESTADISTICAS_REPOSITORY) private readonly repo: PanelEstadisticasRepository) {}

  async ejecutar(filtro: ControlActividadesQuery, hoy: string = fechaHoyLima()): Promise<ControlActividadesResponse> {
    const filas = await this.repo.actividadTecnicos({
      desde: filtro.desde,
      hasta: filtro.hasta,
      hoy,
      ...(filtro.tecnicoId ? { tecnicoId: filtro.tecnicoId } : {}),
      ...(filtro.clienteId ? { clienteId: filtro.clienteId } : {}),
      ...(filtro.proyectoId ? { proyectoId: filtro.proyectoId } : {}),
      ...(filtro.tipoServicio ? { tipoServicio: filtro.tipoServicio } : {}),
    });
    const tecnicos = filas
      .filter((f) => f.tecnicoId !== null || f.visitasProgramadas > 0)
      .sort((a, b) => {
        if (a.tecnicoNombre === null || b.tecnicoNombre === null) return a.tecnicoNombre === null ? 1 : -1;
        return a.tecnicoNombre.localeCompare(b.tecnicoNombre, 'es');
      })
      .map((f) => ({ ...f, cumplimiento: porcentajeCumplimiento(f.visitasEjecutadas, f.visitasProgramadas) }));
    return { desde: filtro.desde, hasta: filtro.hasta, tecnicos };
  }
}
