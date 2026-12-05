import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Kysely } from 'kysely';
import { GaferDatabase } from '../../database/types';
import { KYSELY_DATABASE } from '../../database/database.module';
import {
  INSPECCION_REPOSITORY,
  InspeccionRepository,
} from '../domain/ports/inspeccion.repository';
import {
  PERSONAL_REPOSITORY,
  PersonalRepository,
} from '../../mantenimiento/domain/ports/personal.repository';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import {
  OperacionSync,
  LoteSyncResponse,
  ConflictoSync,
  EstadoMapaSync,
} from '@gafer/contracts';
import { MAPA_SYNC_PORT, MapaSyncPort, OperacionAceptadaMapa } from '../domain/ports/mapa-sync.port';
import { EVIDENCIA_REPOSITORY, EvidenciaRepository } from '../domain/ports/evidencia.repository';
import { evidenciaDesdeOperacion } from '../domain/evidencia';

/**
 * Quien sincroniza, según la sesión (JWT). La auditoría y la regla del titular del Mapa Murino usan esta persona,
 * nunca el `actorId` que declara cada operación del lote.
 */
export interface ActorSincronizacion {
  id: string;
}

/** Identidad de una estación en la inspección: (planoId, número); sin planoId, solo el número. */
const claveEstacionSync = (planoId: unknown, numero: number) => `${typeof planoId === 'string' ? planoId : ''}|${numero}`;

const TIPOS_ESTACION: ReadonlySet<string> = new Set(['REGISTRO_ESTACION', 'ACTUALIZACION_ESTACION']);

/**
 * Mutex asíncrono por clave para serializar sincronizaciones sobre la misma inspección.
 * Resuelve BUG-08 (condición de carrera en idempotencia y colisiones) sin agotar
 * el pool de conexiones de PostgreSQL.
 */
class KeyedMutex {
  private chains = new Map<string, Promise<void>>();

  async runExclusive<T>(key: string, task: () => Promise<T>): Promise<T> {
    const current = this.chains.get(key) ?? Promise.resolve();

    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });

    this.chains.set(key, current.then(() => next, () => next));

    try {
      await current;
      return await task();
    } finally {
      release();
      if (this.chains.get(key) === next) {
        this.chains.delete(key);
      }
    }
  }
}

@Injectable()
export class SincronizarInspeccionUseCase {
  private readonly mutex = new KeyedMutex();
  private readonly logger = new Logger(SincronizarInspeccionUseCase.name);

  constructor(
    @Inject(INSPECCION_REPOSITORY)
    private readonly inspeccionRepo: InspeccionRepository,
    @Optional()
    @Inject(PERSONAL_REPOSITORY)
    private readonly personalRepo?: PersonalRepository,
    @Optional()
    private readonly auditoriaService?: AuditoriaService,
    @Optional()
    @Inject(KYSELY_DATABASE)
    private readonly db?: Kysely<GaferDatabase>,
    @Optional()
    @Inject(MAPA_SYNC_PORT)
    private readonly mapaSync?: MapaSyncPort,
    @Optional()
    @Inject(EVIDENCIA_REPOSITORY)
    private readonly evidencias?: EvidenciaRepository,
  ) {}

  /**
   * `actor` es quien sincroniza según la sesión. Cada operación se registra a su nombre; si el lote declara otro
   * `actorId`, se conserva como `actorIdDeclarado` en la auditoría para trazabilidad, pero no otorga permisos.
   * Sin `actor` (uso interno) se respeta el `actorId` de cada operación.
   */
  async ejecutar(
    inspeccionId: string,
    operaciones: OperacionSync[],
    actor?: ActorSincronizacion,
  ): Promise<LoteSyncResponse> {
    return this.mutex.runExclusive(inspeccionId, () =>
      this.procesarSincronizacion(inspeccionId, operaciones, actor),
    );
  }

  private async procesarSincronizacion(
    inspeccionId: string,
    operaciones: OperacionSync[],
    actor?: ActorSincronizacion,
  ): Promise<LoteSyncResponse> {

    const inspeccion = await this.inspeccionRepo.buscarPorId(inspeccionId);
    if (!inspeccion) {
      throw new NotFoundException(`Inspección ${inspeccionId} no encontrada`);
    }

    // Solo un borrador o una inspección devuelta al técnico (OBSERVADO, GAF-48) admiten trabajo de campo.
    if (!inspeccion.esEditable()) {
      throw new ConflictException(
        'La inspección está cerrada y no acepta más sincronizaciones de campo (Sección 8.2)',
      );
    }

    if (actor && this.personalRepo) {
      const persona = await this.personalRepo.buscarPorId(actor.id);
      if (!persona) {
        throw new BadRequestException(`La persona ${actor.id} de la sesión no existe en el personal`);
      }
      // El técnico que sincroniza el borrador queda como participante (sin duplicarse): así no se bloquea en su
      // propio trabajo. Administrador y Supervisor no se anotan. El cierre reemplaza la lista con la que declare.
      if (persona.cargo === 'TECNICO_OPERADOR' && !inspeccion.participa(persona.id)) {
        const nombre = `${persona.nombres ?? ''} ${persona.apellidos ?? ''}`.trim() || persona.usuario || persona.id;
        await this.inspeccionRepo.agregarParticipante(inspeccion.id, { id: persona.id, nombre });
        inspeccion.agregarParticipante({ id: persona.id, nombre });
      }
    }

    const procesadas: string[] = [];
    const omitidasIdempotentes: string[] = [];
    const conflictos: ConflictoSync[] = [];
    const serverReceivedAt = new Date().toISOString();

    // Consultamos operaciones ya registradas en inspecciones_auditoria para verificar idempotencia
    let auditoriaPrevia: any[] = [];
    if (this.auditoriaService) {
      auditoriaPrevia = await this.auditoriaService.listarPorInspeccion(inspeccionId);
    } else if (this.db) {
      auditoriaPrevia = await this.db
        .selectFrom('inspecciones_auditoria')
        .selectAll()
        .where('inspeccion_id', '=', inspeccionId)
        .orderBy('server_received_at', 'asc')
        .execute();
    }

    // TECH-DEBT (Fase 3 - Mapa Murino):
    // Alcance provisorio Fase 1: Reconstrucción de estado previo de estaciones directamente desde 'inspecciones_auditoria'.
    // Justificación: La entidad y tabla persistida de Estaciones pertenece a Fase 3.
    // Migración programada (Fase 3):
    // 1. Sustituir esta proyección de auditoría por consultas al nuevo EstacionRepository.
    // 2. Persistir cada cambio de estación en su tabla de dominio dedicada (mapa_murino_estaciones).
    // GAF-62: el punto 2 ya se cubre como proyección: al final de cada lote las operaciones de estación aceptadas
    // se llevan al Mapa Murino (MAPA_SYNC_PORT -> mapa_estaciones / mapa_visita_estaciones). La auditoría sigue
    // siendo la fuente de verdad de la sincronización y de la detección de colisiones.
    // Mapa de último valor por número de estación
    const estacionesMap = new Map<string, { payload: any; actorId: string }>();
    const operacionesVistas = new Set<string>();
    // Todo lo aceptado de la inspección, en orden, para llevarlo al Mapa Murino (GAF-62).
    const aceptadasMapa: OperacionAceptadaMapa[] = [];

    for (const fila of auditoriaPrevia) {
      const payload = typeof fila.payload_nuevo === 'string'
        ? JSON.parse(fila.payload_nuevo)
        : (fila.payload_nuevo ?? {});
      if (TIPOS_ESTACION.has(fila.accion)) {
        aceptadasMapa.push({ tipo: fila.accion, payload, actorId: fila.actor_id });
      }

      if (payload?.operationId) {
        operacionesVistas.add(payload.operationId);
      }
      if (payload?.numeroEstacion !== undefined) {
        estacionesMap.set(claveEstacionSync(payload.planoId, payload.numeroEstacion), { payload, actorId: fila.actor_id });
      }
    }

    for (const op of operaciones) {
      // 1. Idempotencia
      if (operacionesVistas.has(op.operationId)) {
        omitidasIdempotentes.push(op.operationId);
        continue;
      }

      // 2. Actor: el de la sesión; sin sesión, el declarado en la operación (validado contra el personal).
      const actorId = actor?.id ?? op.actorId;
      if (!actor && this.personalRepo) {
        const declarado = await this.personalRepo.buscarPorId(op.actorId);
        if (!declarado) {
          throw new BadRequestException(
            `El actor con ID ${op.actorId} en la operación ${op.operationId} no existe en el personal`,
          );
        }
      }

      // 3. Resolución de colisiones (sobre misma estación)
      const numeroEstacion = op.payload?.numeroEstacion as number | undefined;
      let payloadAnterior: Record<string, unknown> | null = null;

      const claveEstacion = numeroEstacion !== undefined ? claveEstacionSync(op.payload?.planoId, numeroEstacion) : undefined;
      if (numeroEstacion !== undefined && claveEstacion !== undefined && estacionesMap.has(claveEstacion)) {
        const previa = estacionesMap.get(claveEstacion)!;
        payloadAnterior = previa.payload;
        conflictos.push({
          operationId: op.operationId,
          motivo: `Colisión en estación ${numeroEstacion}: prevalece actualización más reciente`,
          valorDesplazado: payloadAnterior,
        });
      }

      // Actualizamos el mapa en memoria para operaciones dentro del mismo lote
      if (numeroEstacion !== undefined && claveEstacion !== undefined) {
        estacionesMap.set(claveEstacion, { payload: op.payload, actorId });
      }

      // 4. Fotos y firmas (REGISTRO_ARCHIVO) quedan como evidencia de la inspección para el PDF. Se registran antes
      // que la auditoría: si fallan, la operación no queda aceptada y el teléfono la reenvía en el próximo lote.
      if (op.tipo === 'REGISTRO_ARCHIVO') {
        const evidencia = evidenciaDesdeOperacion(op, inspeccionId, actorId);
        if (!evidencia) {
          this.logger.warn(`La operación ${op.operationId} no describe una foto o firma válida: solo queda en la auditoría`);
        } else if (this.evidencias) {
          await this.evidencias.registrar(evidencia);
        }
      }

      // 5. Persistir en auditoría con su operationId
      const payloadNuevo = {
        ...op.payload,
        operationId: op.operationId,
        clienteTimestamp: op.clienteTimestamp,
        ...(op.actorId !== actorId ? { actorIdDeclarado: op.actorId } : {}),
      };

      if (this.auditoriaService) {
        try {
          await this.auditoriaService.persistirInspeccionAuditoria({
            inspeccionId,
            actorId,
            accion: op.tipo,
            payloadAnterior,
            payloadNuevo,
          });
          operacionesVistas.add(op.operationId);
          procesadas.push(op.operationId);
          if (TIPOS_ESTACION.has(op.tipo)) aceptadasMapa.push({ tipo: op.tipo, payload: payloadNuevo, actorId });
        } catch (error: any) {
          // BUG-08: Captura de violación de unicidad por índice único
          if (
            error?.code === '23505' ||
            error?.message?.includes('duplicate key') ||
            error?.message?.includes('unique constraint') ||
            error?.message?.includes('idx_auditoria_inspeccion_operation_id')
          ) {
            omitidasIdempotentes.push(op.operationId);
            continue;
          }
          throw error;
        }
      } else {
        operacionesVistas.add(op.operationId);
        procesadas.push(op.operationId);
        if (TIPOS_ESTACION.has(op.tipo)) aceptadasMapa.push({ tipo: op.tipo, payload: payloadNuevo, actorId });
      }
    }

    const respuesta: LoteSyncResponse = {
      inspeccionId,
      procesadas,
      omitidasIdempotentes,
      conflictos,
      serverReceivedAt,
    };
    if (this.mapaSync) {
      const hayCambios = operaciones.some((op) => TIPOS_ESTACION.has(op.tipo) && procesadas.includes(op.operationId));
      respuesta.mapa = await this.llevarAlMapa(inspeccionId, aceptadasMapa, hayCambios);
    }
    return respuesta;
  }

  /**
   * El lote ya quedó aceptado en la auditoría (fuente de verdad); el mapa es una proyección que se recalcula con cada
   * lote. Por eso un fallo del mapa no rechaza la sincronización: se informa PENDIENTE con el motivo.
   */
  private async llevarAlMapa(
    inspeccionId: string,
    aceptadas: OperacionAceptadaMapa[],
    hayCambios: boolean,
  ): Promise<EstadoMapaSync> {
    try {
      return await this.mapaSync!.ejecutar(inspeccionId, aceptadas, { hayCambios });
    } catch (error) {
      this.logger.error(`No se pudo llevar al mapa la inspección ${inspeccionId}`, error as Error);
      return {
        estado: 'PENDIENTE',
        visitaId: null,
        planos: [],
        motivos: ['No se pudo actualizar el mapa por un error interno; se reintentará con el próximo lote'],
      };
    }
  }
}
