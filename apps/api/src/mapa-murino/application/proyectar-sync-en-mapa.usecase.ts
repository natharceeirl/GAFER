import { randomUUID } from 'crypto';
import { HttpException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { RegistrarVisitaMapaSchema } from '@gafer/contracts';
import type { EstadoMapaSync } from '@gafer/contracts';
import { estadoDelMapa } from '../domain/mapa';
import { IMAGEN_PLANO_REPOSITORY, ImagenPlanoRepository } from '../domain/ports/imagen-plano.repository';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';
import { AtencionEnSede, MAPA_SYNC_REPOSITORY, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';
import { ActorMapa, ConflictoMapaError, LimiteMapaExcedidoError, PermisoMapaError, ReglaMapaError, requiereParticipar, verificarPermisoDeRegistro } from '../domain/registro-visita';
import {
  acumularEstaciones,
  OperacionEstacionSync,
  PlanoParaSync,
  TIPOS_OPERACION_ESTACION,
  traducirAlMapa,
  UbicacionSyncPlano,
} from '../domain/traduccion-sync';
import { ubicacionesResueltas } from './leer-imagen-plano.usecase';
import { RegistrarVisitaMapaUseCase } from './registrar-visita-mapa.usecase';
import { fechaHoyLima } from '../../shared/fecha-hoy';

export const GENERAR_ID_ESTACION = Symbol('GENERAR_ID_ESTACION');

/** Operación aceptada con la persona que la hizo en el campo. */
export type OperacionEstacionConActor = OperacionEstacionSync & { actorId: string };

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
    @Optional() @Inject(IMAGEN_PLANO_REPOSITORY) private readonly imagenes?: ImagenPlanoRepository,
  ) {}

  /**
   * `hayCambios: false` (por ejemplo, un lote reenviado que ya se había procesado) no vuelve a escribir un mapa que
   * ya quedó ACTUALIZADO; si estaba pendiente, lo reintenta.
   */
  async ejecutar(inspeccionId: string, operaciones: readonly OperacionEstacionConActor[], opciones: { hayCambios: boolean }): Promise<EstadoMapaSync> {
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

  private async calcular(inspeccionId: string, operaciones: readonly OperacionEstacionConActor[]): Promise<EstadoMapaSync> {
    let visitaId: string | null = null;
    const actualizados: string[] = [];
    try {
      const fechaCampo = fechaDeCampo(operaciones);
      let contexto = await this.sync.contextoDeInspeccion(inspeccionId, fechaCampo);
      if (!contexto) return pendiente(null, [], [`La inspección ${inspeccionId} no existe`]);
      visitaId = contexto.visitaId;

      const estaciones = acumularEstaciones(operaciones);
      if (estaciones.size === 0) return { estado: 'SIN_ESTACIONES', visitaId, planos: [], motivos: [] };
      if (!contexto.visitaId && contexto.sinVisitaProgramada) {
        // GAF-114 (decisión C12): se atendió la sede sin visita programada; el mapa necesita una visita, se crea.
        contexto = await this.sync.vincularAtencionEnSede(inspeccionId, await this.atencionEnSede(operaciones));
        if (!contexto) return pendiente(null, [], [`La inspección ${inspeccionId} no existe`]);
        visitaId = contexto.visitaId;
      }
      if (!contexto.visitaId) {
        return pendiente(null, [], [contexto.motivoSinVisita ?? 'La inspección no está vinculada a una visita programada']);
      }
      const visita = contexto.visitaId;

      const permiso = await this.actorQueRegistra(visita, operaciones);
      if ('motivos' in permiso) return pendiente(visita, [], permiso.motivos);

      const planos = await this.planosParaSync(contexto.proyectoId, visita);
      const traduccion = traducirAlMapa(estaciones, planos, this.nuevoId);
      if (traduccion.tipo === 'PENDIENTE') return pendiente(visita, [], traduccion.motivos);

      const avisos: string[] = [];
      for (const grupo of traduccion.porPlano) {
        const datos = RegistrarVisitaMapaSchema.safeParse({ estaciones: grupo.estaciones });
        if (!datos.success) return pendiente(visita, actualizados, datos.error.issues.map((i) => i.message));
        await this.registrar.ejecutar(grupo.planoId, visita, datos.data, permiso.actor);
        const aviso = await this.guardarUbicacionesEnImagen(grupo.planoId, grupo.ubicacionesEnImagen);
        if (aviso) avisos.push(aviso);
        actualizados.push(grupo.planoId);
      }
      // El mapa de la visita quedó registrado; si las ubicaciones sobre la imagen no, el motivo queda a la vista.
      return { estado: 'ACTUALIZADO', visitaId: visita, planos: actualizados, motivos: avisos };
    } catch (error) {
      if (esErrorEsperado(error)) return pendiente(visitaId, actualizados, [(error as Error).message]);
      this.logger.error(`No se pudo llevar al mapa la inspección ${inspeccionId}`, error as Error);
      return pendiente(visitaId, actualizados, ['No se pudo actualizar el mapa por un error interno; se reintentará con el próximo lote']);
    }
  }

  /**
   * Misma regla que el registro directo (`verificarPermisoDeRegistro`): el titular, cualquier técnico si la visita no
   * tiene titular, quien participa en la inspección vinculada a ella, o un Administrador o Supervisor. Si alguna
   * operación de estación la hizo otra persona, el mapa no se escribe. Registra a nombre de quien hizo la última
   * operación; el titular de la visita no cambia. Una inspección sin vincular no da participación: si el mapa se
   * resolvió a la visita que otro técnico tiene ese día, esa visita no se toca.
   */
  private async actorQueRegistra(visitaId: string, operaciones: readonly OperacionEstacionConActor[]): Promise<{ actor: ActorMapa } | { motivos: string[] }> {
    const deEstacion = operaciones.filter((op) => (TIPOS_OPERACION_ESTACION as readonly string[]).includes(op.tipo));
    const ids = [...new Set(deEstacion.map((op) => op.actorId))];
    const [visita, cargos] = await Promise.all([this.mapa.buscarVisita(visitaId), this.sync.cargosDePersonal(ids)]);
    const titular = visita?.tecnicoTitularId ?? null;
    const motivos: string[] = [];
    for (const id of ids) {
      const cargo = cargos.get(id);
      if (!cargo) {
        motivos.push(`La persona ${id} que registró estaciones no existe en el personal`);
        continue;
      }
      try {
        const actor = { id, cargo };
        const participa = requiereParticipar(actor, titular) && (await this.mapa.participaEnVisita(visitaId, id));
        verificarPermisoDeRegistro(actor, titular, participa);
      } catch (error) {
        if (!(error instanceof PermisoMapaError)) throw error;
        motivos.push(`El técnico ${id} no es el titular de la visita ni participa en su inspección: no registra su mapa murino`);
      }
    }
    if (motivos.length > 0) return { motivos };
    const ultimo = deEstacion[deEstacion.length - 1].actorId;
    return { actor: { id: ultimo, cargo: cargos.get(ultimo)! } };
  }

  /** Devuelve el motivo si las ubicaciones no se pudieron guardar (el mapa de la visita ya quedó registrado). */
  private async guardarUbicacionesEnImagen(planoId: string, ubicaciones?: readonly UbicacionSyncPlano[]): Promise<string | null> {
    if (!this.imagenes || !ubicaciones?.length) return null;
    try {
      if ((await this.imagenes.versiones(planoId)).length === 0) return null;
      for (const u of ubicaciones) {
        await this.imagenes.ubicarEnVigente(planoId, u.estacionId, u.posicion);
      }
      return null;
    } catch (error) {
      if (error instanceof ConflictoMapaError) return null;
      const detalle = (error as Error).message;
      this.logger.warn(`No se pudieron guardar las ubicaciones sobre la imagen del plano ${planoId}: ${detalle}`);
      return `El mapa de la visita se registró, pero las ubicaciones sobre la imagen del plano ${planoId} no se guardaron: ${detalle}`;
    }
  }

  /** Ubicaciones vigentes sobre la imagen actual del plano (vacío si no tiene imagen). */
  private async ubicacionesVigentes(planoId: string): Promise<UbicacionSyncPlano[]> {
    if (!this.imagenes) return [];
    const versiones = await this.imagenes.versiones(planoId);
    if (versiones.length === 0) return [];
    const vigente = versiones[versiones.length - 1].version;
    return (await ubicacionesResueltas(this.imagenes, planoId, versiones, vigente)).map((u) => ({ estacionId: u.estacionId, posicion: u.posicion }));
  }

  /**
   * Titular de la visita creada para una atención sin programar: quien hizo la última operación de estación (la misma
   * persona a cuyo nombre se registra el mapa), si es técnico operador. Si fue un Supervisor o Administrador, la visita
   * queda sin titular: ellos escriben el mapa igual y no se le asigna a un técnico una visita que no hizo.
   */
  private async atencionEnSede(operaciones: readonly OperacionEstacionConActor[]): Promise<AtencionEnSede> {
    const deEstacion = operaciones.filter((op) => (TIPOS_OPERACION_ESTACION as readonly string[]).includes(op.tipo));
    const actorId = deEstacion[deEstacion.length - 1]?.actorId ?? null;
    const fecha = fechaDeCampo(operaciones);
    if (!actorId) return { titularId: null, actorId: null, ...(fecha ? { fecha } : {}) };
    const cargos = await this.sync.cargosDePersonal([actorId]);
    return { titularId: cargos.get(actorId) === 'TECNICO_OPERADOR' ? actorId : null, actorId, ...(fecha ? { fecha } : {}) };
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
          ubicacionesImagen: await this.ubicacionesVigentes(plano.id),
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
  error instanceof ReglaMapaError ||
  error instanceof PermisoMapaError ||
  error instanceof ConflictoMapaError || error instanceof LimiteMapaExcedidoError || error instanceof HttpException;

/**
 * Día (AAAA-MM-DD, Lima) en que se trabajó en el campo: el de la operación de estación más temprana según la marca
 * del dispositivo (`clienteTimestamp`). Sin marcas válidas, undefined (se usa la fecha de la inspección).
 */
export function fechaDeCampo(operaciones: readonly OperacionEstacionSync[]): string | undefined {
  const marcas = operaciones
    .filter((op) => (TIPOS_OPERACION_ESTACION as readonly string[]).includes(op.tipo))
    .map((op) => Date.parse(String(op.payload?.clienteTimestamp ?? '')))
    .filter((t) => Number.isFinite(t));
  if (marcas.length === 0) return undefined;
  return fechaHoyLima(new Date(Math.min(...marcas)));
}
