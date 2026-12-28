import {
  Inject,
  Injectable,
  Logger,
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
  CODIGOS_RECHAZO_OPERACION,
  OperacionSync,
  LoteSyncResponse,
  ConflictoSync,
  EstadoMapaSync,
} from '@gafer/contracts';
import { MAPA_SYNC_PORT, MapaSyncPort, OperacionAceptadaMapa } from '../domain/ports/mapa-sync.port';
import { EVIDENCIA_REPOSITORY, EvidenciaRepository } from '../domain/ports/evidencia.repository';
import { evidenciaDesdeOperacion } from '../domain/evidencia';
import { rechazoOperacion } from './rechazos-operacion';
import { horarioDesdeRegistro, TIPOS_DATOS_TARDIOS, TIPOS_REGISTRO_SERVICIO } from '../domain/registro-servicio';
import { INFORME_INSPECCION, InformeInspeccionPort } from '../domain/ports/informe-inspeccion.port';
import { Inspeccion } from '../domain/inspeccion';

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
    @Optional()
    @Inject(INFORME_INSPECCION)
    private readonly informe?: InformeInspeccionPort,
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
      throw rechazoOperacion(404, CODIGOS_RECHAZO_OPERACION.INSPECCION_INEXISTENTE, `Inspección ${inspeccionId} no encontrada`);
    }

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

    // Solo un borrador o una inspección devuelta al técnico (OBSERVADO, GAF-48) admiten trabajo de campo. La excepción
    // es una inspección que se cerró sin su registro del servicio (el cierre llegó antes que el formulario) y cuyo
    // informe aún no se aprueba: recibe los datos que le faltan para no dejar el informe sin conformidad ni horas.
    const tardia = !inspeccion.esEditable();
    // Solo un lote que trae el registro del servicio que falta abre la excepción (sus fotos y firmas viajan con él); uno
    // con solo estaciones o solo fotos sigue recibiendo 409 (§8.2).
    const traeDatosTardios = operaciones.some((op) => TIPOS_REGISTRO_SERVICIO.has(op.tipo));
    if (tardia && !(traeDatosTardios && (await this.admiteDatosTardios(inspeccion, auditoriaPrevia)))) {
      throw rechazoOperacion(
        409,
        CODIGOS_RECHAZO_OPERACION.INSPECCION_CERRADA,
        'La inspección está cerrada y no acepta más sincronizaciones de campo (Sección 8.2)',
      );
    }
    // Registros del servicio ya recibidos, por tipo: en una inspección cerrada no se reemplazan.
    const registrosRecibidos = new Set<string>(
      auditoriaPrevia.filter((fila) => TIPOS_REGISTRO_SERVICIO.has(fila.accion)).map((fila) => fila.accion as string),
    );

    if (actor && this.personalRepo && !tardia) {
      const persona = await this.personalRepo.buscarPorId(actor.id);
      if (!persona) {
        throw rechazoOperacion(
          400,
          CODIGOS_RECHAZO_OPERACION.TECNICO_NO_REGISTRADO,
          `La persona ${actor.id} de la sesión no existe en el personal`,
        );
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

      // Inspección cerrada: solo entra lo que completa el informe (el registro que falta y sus fotos o firmas). Lo
      // demás queda como conflicto resuelto: el teléfono lo conserva sin reenviarlo y nada se reabre.
      if (tardia && (!TIPOS_DATOS_TARDIOS.has(op.tipo) || registrosRecibidos.has(op.tipo))) {
        conflictos.push({
          operationId: op.operationId,
          motivo: 'La inspección ya está cerrada: este dato no se agregó al informe',
        });
        continue;
      }

      // 2. Actor: el de la sesión; sin sesión, el declarado en la operación (validado contra el personal).
      const actorId = actor?.id ?? op.actorId;
      if (!actor && this.personalRepo) {
        const declarado = await this.personalRepo.buscarPorId(op.actorId);
        if (!declarado) {
          throw rechazoOperacion(
            400,
            CODIGOS_RECHAZO_OPERACION.TECNICO_NO_REGISTRADO,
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
          await this.registrarAceptado(inspeccionId, op, tardia, registrosRecibidos);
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
        await this.registrarAceptado(inspeccionId, op, tardia, registrosRecibidos);
      }
    }

    const respuesta: LoteSyncResponse = {
      inspeccionId,
      procesadas,
      omitidasIdempotentes,
      conflictos,
      serverReceivedAt,
    };
    // Una inspección cerrada no recibe estaciones: su mapa no se recalcula.
    if (this.mapaSync && !tardia) {
      const hayCambios = operaciones.some((op) => TIPOS_ESTACION.has(op.tipo) && procesadas.includes(op.operationId));
      respuesta.mapa = await this.llevarAlMapa(inspeccionId, aceptadasMapa, hayCambios);
    }
    return respuesta;
  }

  /**
   * ¿La inspección cerrada admite los datos que le faltan? Solo si se cerró sin ningún registro del servicio (formulario
   * o acta) y su informe sigue sin aprobar (cerrado o en revisión). Un informe aprobado es inmutable.
   */
  private async admiteDatosTardios(inspeccion: Inspeccion, auditoria: any[]): Promise<boolean> {
    if (inspeccion.getEstado() !== 'CERRADO' || !this.informe?.admiteDatosTardios) return false;
    const fechaCierre = Date.parse(String(inspeccion.getSnapshot().fechaCierre ?? ''));
    if (Number.isNaN(fechaCierre)) return false;
    const cerradaConRegistro = auditoria.some(
      (fila) => TIPOS_REGISTRO_SERVICIO.has(fila.accion) && new Date(fila.server_received_at).getTime() <= fechaCierre,
    );
    if (cerradaConRegistro) return false;
    return this.informe.admiteDatosTardios(inspeccion.id);
  }

  /**
   * Las horas de inicio y término del registro del servicio pasan a la inspección (§4 Identificación). Con la
   * inspección abierta manda el formulario de campo (el acta DRT solo completa lo vacío); cerrada, solo se completa.
   */
  private async registrarAceptado(
    inspeccionId: string,
    op: OperacionSync,
    tardia: boolean,
    registrosRecibidos: Set<string>,
  ): Promise<void> {
    if (!TIPOS_REGISTRO_SERVICIO.has(op.tipo)) return;
    registrosRecibidos.add(op.tipo);
    const horario = horarioDesdeRegistro(op.tipo, op.payload);
    if (!horario || !this.inspeccionRepo.registrarHorario) return;
    const soloSiVacio = tardia || op.tipo !== 'REGISTRO_SERVICIO_CAMPO';
    await this.inspeccionRepo.registrarHorario(inspeccionId, horario, { soloSiVacio });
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
