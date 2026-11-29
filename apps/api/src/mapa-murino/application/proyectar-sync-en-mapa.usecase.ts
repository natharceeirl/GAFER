import { randomUUID } from 'crypto';
import { HttpException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { RegistrarVisitaMapaSchema } from '@gafer/contracts';
import type { EstadoMapaSync } from '@gafer/contracts';
import { estadoDelMapa } from '../domain/mapa';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';
import { MAPA_SYNC_REPOSITORY, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';
import { ConflictoMapaError, LimiteMapaExcedidoError, ReglaMapaError } from '../domain/registro-visita';
import { acumularEstaciones, OperacionEstacionSync, PlanoParaSync, traducirAlMapa } from '../domain/traduccion-sync';
import { RegistrarVisitaMapaUseCase } from './registrar-visita-mapa.usecase';

export const GENERAR_ID_ESTACION = Symbol('GENERAR_ID_ESTACION');

/**
 * Puente entre la sincronización de campo y el Mapa Murino (GAF-62).
 *
 * Recibe TODAS las operaciones de estación ya aceptadas de la inspección (no solo el último lote), las acumula y
 * registra el mapa de la visita con `RegistrarVisitaMapaUseCase`, que reemplaza el registro anterior de esa visita.
 * Así cada lote nuevo recalcula el mismo resultado y reenviar un lote no cambia nada.
 *
 * Nunca lanza: si el mapa no se puede actualizar, el estado queda PENDIENTE con el motivo y se guarda para que se
 * vea. La sincronización ya quedó aceptada en la auditoría, que es la fuente de verdad; el mapa es una proyección
 * que se vuelve a calcular con el lote siguiente.
 */
@Injectable()
export class ProyectarSyncEnMapaUseCase {
  private readonly logger = new Logger(ProyectarSyncEnMapaUseCase.name);

  constructor(
    @Inject(MAPA_REPOSITORY) private readonly mapa: MapaRepository,
    @Inject(MAPA_SYNC_REPOSITORY) private readonly sync: MapaSyncRepository,
    private readonly registrar: RegistrarVisitaMapaUseCase,
    @Optional() @Inject(GENERAR_ID_ESTACION) private readonly nuevoId: () => string = randomUUID,
  ) {}

  /**
   * `hayCambios: false` (por ejemplo, un lote reenviado que ya se había procesado) no vuelve a escribir un mapa que
   * ya quedó ACTUALIZADO; si estaba pendiente, lo reintenta.
   */
  async ejecutar(inspeccionId: string, operaciones: readonly OperacionEstacionSync[], opciones: { hayCambios: boolean }): Promise<EstadoMapaSync> {
    if (!opciones.hayCambios) {
      const previo = await this.sync.buscarEstado(inspeccionId);
      if (previo?.estado === 'ACTUALIZADO') return previo;
    }

    const estado = await this.calcular(inspeccionId, operaciones);
    try {
      await this.sync.guardarEstado(inspeccionId, estado);
    } catch (error) {
      this.logger.error(`No se pudo guardar el estado del mapa de la inspección ${inspeccionId}`, error as Error);
    }
    return estado;
  }

  private async calcular(inspeccionId: string, operaciones: readonly OperacionEstacionSync[]): Promise<EstadoMapaSync> {
    let visitaId: string | null = null;
    const actualizados: string[] = [];
    try {
      const contexto = await this.sync.contextoDeInspeccion(inspeccionId);
      if (!contexto) return pendiente(null, [], [`La inspección ${inspeccionId} no existe`]);
      visitaId = contexto.visitaId;

      const estaciones = acumularEstaciones(operaciones);
      if (estaciones.size === 0) return { estado: 'SIN_ESTACIONES', visitaId, planos: [], motivos: [] };
      if (!contexto.visitaId) {
        return pendiente(null, [], [contexto.motivoSinVisita ?? 'La inspección no está vinculada a una visita programada']);
      }
      const visita = contexto.visitaId;

      const planos = await this.planosParaSync(contexto.proyectoId, visita);
      const traduccion = traducirAlMapa(estaciones, planos, this.nuevoId);
      if (traduccion.tipo === 'PENDIENTE') return pendiente(visita, [], traduccion.motivos);

      for (const grupo of traduccion.porPlano) {
        const datos = RegistrarVisitaMapaSchema.safeParse({ estaciones: grupo.estaciones });
        if (!datos.success) return pendiente(visita, actualizados, datos.error.issues.map((i) => i.message));
        await this.registrar.ejecutar(grupo.planoId, visita, datos.data);
        actualizados.push(grupo.planoId);
      }
      return { estado: 'ACTUALIZADO', visitaId: visita, planos: actualizados, motivos: [] };
    } catch (error) {
      if (esErrorEsperado(error)) return pendiente(visitaId, actualizados, [(error as Error).message]);
      this.logger.error(`No se pudo llevar al mapa la inspección ${inspeccionId}`, error as Error);
      return pendiente(visitaId, actualizados, ['No se pudo actualizar el mapa por un error interno; se reintentará con el próximo lote']);
    }
  }

  private async planosParaSync(proyectoId: string, visitaId: string): Promise<PlanoParaSync[]> {
    const planos = await this.mapa.listarPlanos(proyectoId);
    return Promise.all(
      planos.map(async (plano) => {
        const historial = (await this.mapa.historialDelPlano(plano.id)).filter((v) => v.id !== visitaId);
        return {
          id: plano.id,
          nombre: plano.nombre,
          previo: historial.length > 0 ? estadoDelMapa(historial, historial.length - 1) : [],
          registradas: await this.sync.estacionesDelPlano(plano.id),
        };
      }),
    );
  }
}

const pendiente = (visitaId: string | null, planos: string[], motivos: string[]): EstadoMapaSync => ({
  estado: 'PENDIENTE',
  visitaId,
  planos,
  motivos,
});

const esErrorEsperado = (error: unknown) =>
  error instanceof ReglaMapaError || error instanceof ConflictoMapaError || error instanceof LimiteMapaExcedidoError || error instanceof HttpException;
