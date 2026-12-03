import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReporteRoedores } from '@gafer/contracts';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';
import { reporteRoedores, ultimaVisitaConRegistro } from '../domain/reporte-roedores';

/**
 * Datos del Reporte de Inspección de Roedores de un proyecto al cierre de una visita (GAF-63): el mapa de cada plano
 * tal como lo muestra la web para esa visita. Sin visita, la última del proyecto con estaciones registradas.
 */
@Injectable()
export class ObtenerDatosReporteRoedoresUseCase {
  constructor(@Inject(MAPA_REPOSITORY) private readonly repo: MapaRepository) {}

  async ejecutar(proyectoId: string, visitaId?: string): Promise<ReporteRoedores> {
    if (!(await this.repo.proyectoExiste(proyectoId))) throw new NotFoundException(`Proyecto ${proyectoId} no encontrado`);

    const planos = await this.repo.listarPlanos(proyectoId);
    const historiales = await Promise.all(planos.map((plano) => this.repo.historialDelPlano(plano.id)));

    let visita: { id: string; fecha: string } | null;
    if (visitaId) {
      const programada = await this.repo.buscarVisita(visitaId);
      if (!programada || programada.proyectoId !== proyectoId) {
        throw new NotFoundException(`La visita ${visitaId} no existe en el proyecto ${proyectoId}`);
      }
      visita = programada;
    } else {
      visita = ultimaVisitaConRegistro(historiales);
      if (!visita) throw new ConflictException('El proyecto todavía no tiene visitas con estaciones registradas en su mapa murino');
    }

    const reporte = reporteRoedores({
      proyectoId,
      visita: { id: visita.id, fecha: visita.fecha },
      planos: planos.map((plano, i) => ({ plano, historial: historiales[i] })),
    });
    if (!reporte) {
      throw new ConflictException(`La visita del ${visita.fecha} no tiene estaciones registradas en ningún plano del proyecto`);
    }
    return reporte;
  }
}
