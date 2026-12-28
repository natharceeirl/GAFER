import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReporteRoedores } from '@gafer/contracts';
import { versionParaFecha } from '../domain/imagen-plano';
import { IMAGEN_PLANO_REPOSITORY, ImagenPlanoRepository } from '../domain/ports/imagen-plano.repository';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';
import { ImagenParaReporte, indiceVisitaComparativa, reporteRoedores, ultimaVisitaConRegistro } from '../domain/reporte-roedores';
import { ubicacionesResueltas } from './leer-imagen-plano.usecase';

/**
 * Datos del Reporte de Inspección de Roedores de un proyecto al cierre de una visita (GAF-63): el mapa de cada plano
 * tal como lo muestra la web para esa visita. Sin visita, la última del proyecto con estaciones registradas. Si el
 * plano tiene imagen de fondo (GAF-101), la versión con que la web muestra esa visita y las ubicaciones sobre ella.
 */
@Injectable()
export class ObtenerDatosReporteRoedoresUseCase {
  constructor(
    @Inject(MAPA_REPOSITORY) private readonly repo: MapaRepository,
    @Inject(IMAGEN_PLANO_REPOSITORY) private readonly imagenes: ImagenPlanoRepository,
  ) {}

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

    const { id, fecha } = visita;
    // Solo los planos con registro en la visita se dibujan. El mapa comparativo usa la imagen de la visita elegida.
    const imagenes = await Promise.all(
      planos.map(async (plano, i) => {
        const historial = historiales[i];
        const indice = historial.findIndex((v) => v.id === id);
        if (indice < 0) return { imagen: null, imagenAnterior: null };
        const comparativa = historial[indiceVisitaComparativa(historial, indice)];
        const [imagen, imagenAnterior] = await Promise.all([
          this.imagenParaFecha(plano.id, fecha),
          comparativa ? this.imagenParaFecha(plano.id, comparativa.fecha) : Promise.resolve(null),
        ]);
        return { imagen, imagenAnterior };
      }),
    );
    const reporte = reporteRoedores({
      proyectoId,
      visita: { id, fecha },
      planos: planos.map((plano, i) => ({ plano, historial: historiales[i], ...imagenes[i] })),
    });
    if (!reporte) {
      throw new ConflictException(`La visita del ${visita.fecha} no tiene estaciones registradas en ningún plano del proyecto`);
    }
    return reporte;
  }

  /**
   * La misma versión y las mismas ubicaciones que muestra el mapa web de una visita de ese día (`versionParaFecha` y
   * `ubicacionesParaVersion`): las estaciones sin ubicar en esa versión toman su lugar en otra. Se congelan en el reporte.
   */
  private async imagenParaFecha(planoId: string, fecha: string): Promise<ImagenParaReporte | null> {
    const versiones = await this.imagenes.versiones(planoId);
    const numero = versionParaFecha(versiones, fecha);
    const elegida = versiones.find((v) => v.version === numero);
    if (!elegida) return null;
    return {
      version: elegida.version,
      storageKey: elegida.storageKey,
      contentType: elegida.contentType,
      vigenteDesde: elegida.vigenteDesde,
      ubicaciones: await ubicacionesResueltas(this.imagenes, planoId, versiones, elegida.version),
    };
  }
}
