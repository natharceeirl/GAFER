import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Kysely, sql, Transaction } from 'kysely';
import { GaferDatabase } from '../../database/types';
import { KYSELY_DATABASE } from '../../database/database.module';
import {
  PERSONAL_REPOSITORY,
  PersonalRepository,
} from '../../mantenimiento/domain/ports/personal.repository';
import { redactarCamposSensibles } from './redactar-sensibles';

export interface EventoAuditoria {
  actor: string;
  handler: string;
  /** Método y ruta (la plantilla, sin parámetros de consulta: pueden llevar nombres o DNI). */
  metodo?: string;
  ruta?: string;
  /** Identificadores (UUID) de los registros afectados. */
  ids?: Record<string, string>;
  timestamp: string;
  camposModificados: unknown;
}

export interface RegistroAuditoriaParams {
  inspeccionId: string;
  actorId: string;
  accion: string;
  payloadAnterior?: Record<string, unknown> | null;
  payloadNuevo?: Record<string, unknown> | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseJsonb<T = Record<string, unknown>>(val: unknown, fallback: T | null = null): T | null {
  if (!val) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

const DEFAULT_MEMORIA_EVENTOS_MAX = 200;

function resolverLimiteMemoriaEventos(): number {
  const raw = process.env.AUDITORIA_MEMORIA_MAX;
  if (raw !== undefined && raw.trim() !== '') {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  return process.env.NODE_ENV === 'production' ? 0 : DEFAULT_MEMORIA_EVENTOS_MAX;
}

@Injectable()
export class AuditoriaService {
  private readonly logger = new Logger(AuditoriaService.name);
  private readonly memoriaEventos: EventoAuditoria[] = [];
  private readonly maxMemoriaEventos: number;

  constructor(
    @Optional()
    @Inject(KYSELY_DATABASE)
    private readonly db?: Kysely<GaferDatabase>,
    @Optional()
    @Inject(PERSONAL_REPOSITORY)
    private readonly personalRepo?: PersonalRepository,
  ) {
    this.maxMemoriaEventos = resolverLimiteMemoriaEventos();
  }

  async registrar(entrada: EventoAuditoria): Promise<void> {
    // El cuerpo de la petición puede traer contraseñas, tokens, firmas o fotos: nunca se guardan ni se loguean.
    const evento: EventoAuditoria = {
      ...entrada,
      camposModificados: redactarCamposSensibles(entrada.camposModificados),
    };
    if (this.maxMemoriaEventos > 0) {
      if (this.memoriaEventos.length >= this.maxMemoriaEventos) {
        this.memoriaEventos.shift();
      }
      this.memoriaEventos.push(evento);
    }
    this.logger.log(`[auditoria] ${JSON.stringify(evento)}`);
  }

  async persistirInspeccionAuditoria(params: RegistroAuditoriaParams): Promise<void> {
    if (!this.db) {
      return;
    }

    await this.db
      .insertInto('inspecciones_auditoria')
      .values({
        inspeccion_id: params.inspeccionId,
        actor_id: params.actorId,
        accion: params.accion,
        // inspecciones_auditoria es el registro operativo de eventos de campo (no un log de depuración):
        // de payload_nuevo se leen firmas, conformidad y datos para generar PDFs y correcciones.
        payload_anterior: params.payloadAnterior
          ? JSON.stringify(params.payloadAnterior)
          : null,
        payload_nuevo: params.payloadNuevo
          ? JSON.stringify(params.payloadNuevo)
          : null,
      })
      .execute();
  }

  async resolverActorId(actorHeader?: string): Promise<string | null> {
    if (!actorHeader || !this.personalRepo) return null;

    const trimmed = actorHeader.trim();
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(trimmed)) {
      const personal = await this.personalRepo.buscarPorId(trimmed);
      return personal ? personal.id : null;
    }

    const porUsuario = await this.personalRepo.buscarPorUsuario(trimmed.toUpperCase());
    return porUsuario ? porUsuario.id : null;
  }

  /** Solicitudes de corrección registradas por los técnicos, de la más reciente a la más antigua (GAF-104). */
  async listarSolicitudesCorreccion(limit = 100) {
    if (!this.db) return [];
    const filas = await this.db
      .selectFrom('inspecciones_auditoria')
      .select(['inspeccion_id', 'actor_id', 'payload_nuevo', 'server_received_at'])
      .where('accion', '=', 'SOLICITUD_CORRECCION')
      .orderBy('server_received_at', 'desc')
      .limit(limit)
      .execute();
    return filas.map((f) => {
      const nuevo =
        typeof f.payload_nuevo === 'string' ? JSON.parse(f.payload_nuevo) : (f.payload_nuevo ?? {});
      return {
        inspeccionId: f.inspeccion_id,
        solicitanteId: f.actor_id,
        motivo: (nuevo as { motivo?: string }).motivo ?? '',
        solicitadoPor: (nuevo as { solicitadoPor?: string }).solicitadoPor ?? '',
        solicitadaEn: (nuevo as { fechaSolicitud?: string }).fechaSolicitud ?? String(f.server_received_at),
      };
    });
  }

  async listarPorInspeccion(inspeccionId: string) {
    if (!this.db) return [];
    return this.db
      .selectFrom('inspecciones_auditoria')
      .selectAll()
      .where('inspeccion_id', '=', inspeccionId)
      .orderBy('server_received_at', 'asc')
      .execute();
  }

  async registrarEvento(params: {
    actorId?: string | null;
    actorUsuario: string;
    actorRol: string;
    modulo: string;
    accion: string;
    entidad: string;
    entidadId: string;
    payloadAnterior?: Record<string, unknown> | null;
    payloadNuevo?: Record<string, unknown> | null;
    detalles?: Record<string, unknown>;
  }, transaccion?: Transaction<GaferDatabase>) {
    this.logger.log(
      `[auditoria:${params.modulo}] ${params.accion} sobre ${params.entidad}:${params.entidadId} por ${params.actorUsuario} (${params.actorRol})`,
    );

    const db = transaccion ?? this.db;
    if (!db) {
      return null;
    }

    // El actor se vincula solo si existe en personal; si no (p. ej. un token de servicio), el evento se registra igual
    // con su usuario y rol y sin actor_id, en lugar de fallar por la clave foránea (GAF-75).
    const actorId =
      params.actorId && UUID.test(params.actorId)
        ? sql<string>`(SELECT id FROM personal WHERE id = ${params.actorId}::uuid)`
        : null;

    const row = await db
      .insertInto('auditoria_eventos')
      .values({
        actor_id: actorId,
        actor_usuario: params.actorUsuario.toUpperCase(),
        actor_rol: params.actorRol,
        modulo: params.modulo,
        accion: params.accion,
        entidad: params.entidad,
        entidad_id: params.entidadId,
        payload_anterior: params.payloadAnterior
          ? JSON.stringify(redactarCamposSensibles(params.payloadAnterior))
          : null,
        payload_nuevo: params.payloadNuevo
          ? JSON.stringify(redactarCamposSensibles(params.payloadNuevo))
          : null,
        detalles: JSON.stringify(redactarCamposSensibles(params.detalles ?? {})),
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    return {
      id: row.id,
      actorId: row.actor_id,
      actorUsuario: row.actor_usuario,
      actorRol: row.actor_rol,
      modulo: row.modulo,
      accion: row.accion,
      entidad: row.entidad,
      entidadId: row.entidad_id,
      payloadAnterior: parseJsonb(row.payload_anterior),
      payloadNuevo: parseJsonb(row.payload_nuevo),
      detalles: parseJsonb(row.detalles, {})!,
      createdAt: row.created_at.toISOString(),
    };
  }

  async consultarEventos(filtros: {
    modulo?: string;
    entidad?: string;
    entidadId?: string;
    actorUsuario?: string;
    desde?: string;
    hasta?: string;
    limit?: number;
    offset?: number;
  }) {
    if (!this.db) {
      return { items: [], total: 0 };
    }

    let query = this.db.selectFrom('auditoria_eventos');

    if (filtros.modulo) {
      query = query.where('modulo', '=', filtros.modulo);
    }
    if (filtros.entidad) {
      query = query.where('entidad', '=', filtros.entidad);
    }
    if (filtros.entidadId) {
      query = query.where('entidad_id', '=', filtros.entidadId);
    }
    if (filtros.actorUsuario) {
      query = query.where(
        'actor_usuario',
        '=',
        filtros.actorUsuario.toUpperCase(),
      );
    }
    if (filtros.desde) {
      query = query.where('created_at', '>=', new Date(filtros.desde));
    }
    if (filtros.hasta) {
      const hastaFecha = new Date(filtros.hasta);
      hastaFecha.setDate(hastaFecha.getDate() + 1);
      query = query.where('created_at', '<', hastaFecha);
    }

    const countRes = await query
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .executeTakeFirst();
    const total = countRes ? parseInt(countRes.total, 10) : 0;

    const limit = filtros.limit ?? 20;
    const offset = filtros.offset ?? 0;

    const rows = await query
      .selectAll()
      .orderBy('created_at', 'desc')
      .limit(limit)
      .offset(offset)
      .execute();

    const items = rows.map((row) => ({
      id: row.id,
      actorId: row.actor_id,
      actorUsuario: row.actor_usuario,
      actorRol: row.actor_rol,
      modulo: row.modulo,
      accion: row.accion,
      entidad: row.entidad,
      entidadId: row.entidad_id,
      payloadAnterior: parseJsonb(row.payload_anterior),
      payloadNuevo: parseJsonb(row.payload_nuevo),
      detalles: parseJsonb(row.detalles, {})!,
      createdAt: row.created_at.toISOString(),
    }));

    return { items, total };
  }

  obtenerEventosMemoria(): ReadonlyArray<EventoAuditoria> {
    return this.memoriaEventos;
  }
}
