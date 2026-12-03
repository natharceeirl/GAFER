import { Inject, Injectable } from '@nestjs/common';
import { Kysely, SelectQueryBuilder, sql } from 'kysely';
import type { EventoAuditoriaListado } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../database/database.module';
import { GaferDatabase } from '../../database/types';
import {
  FiltrosRegistroAuditoria,
  RegistroAuditoriaRepository,
} from '../domain/ports/registro-auditoria.repository';

type Consulta = SelectQueryBuilder<GaferDatabase, 'auditoria_eventos', object>;

const ZONA_HORARIA = 'America/Lima';

/** Escapa los comodines de LIKE para que el texto libre se busque tal cual. */
function patronLiteral(texto: string): string {
  return `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function objetoJson(valor: unknown): Record<string, unknown> | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'string') {
    try {
      return JSON.parse(valor) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return valor as Record<string, unknown>;
}

@Injectable()
export class KyselyRegistroAuditoriaRepository implements RegistroAuditoriaRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async buscar(filtros: FiltrosRegistroAuditoria, pagina: { limit: number; offset: number }) {
    const [total, items] = await Promise.all([
      this.contar(filtros),
      this.seleccionar(filtros).limit(pagina.limit).offset(pagina.offset).execute(),
    ]);
    return { total, items: items.map(aEvento) };
  }

  async contar(filtros: FiltrosRegistroAuditoria): Promise<number> {
    const fila = await this.filtrar(this.db.selectFrom('auditoria_eventos'), filtros)
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    return Number(fila.total);
  }

  async listar(filtros: FiltrosRegistroAuditoria, limite: number): Promise<EventoAuditoriaListado[]> {
    return (await this.seleccionar(filtros).limit(limite).execute()).map(aEvento);
  }

  private seleccionar(filtros: FiltrosRegistroAuditoria) {
    return this.filtrar(this.db.selectFrom('auditoria_eventos'), filtros)
      .selectAll()
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc');
  }

  private filtrar(consulta: Consulta, f: FiltrosRegistroAuditoria): Consulta {
    let q = consulta;
    // Hay eventos históricos con el módulo en minúsculas (p. ej. `operaciones`): se compara sin distinguir mayúsculas.
    if (f.modulo) q = q.where(sql<string>`upper(modulo)`, '=', f.modulo);
    if (f.accion) q = q.where('accion', '=', f.accion);
    if (f.entidad) q = q.where('entidad', '=', f.entidad);
    if (f.entidadId) q = q.where('entidad_id', '=', f.entidadId);
    if (f.actorUsuario) q = q.where('actor_usuario', '=', f.actorUsuario.toUpperCase());
    if (f.actorRol) q = q.where('actor_rol', '=', f.actorRol);
    // Días completos en hora de Lima: desde las 00:00 de `desde` hasta antes de las 00:00 del día siguiente a `hasta`.
    if (f.desde) q = q.where('created_at', '>=', sql<Date>`(${f.desde}::date)::timestamp at time zone ${ZONA_HORARIA}`);
    if (f.hasta) {
      q = q.where('created_at', '<', sql<Date>`(${f.hasta}::date + 1)::timestamp at time zone ${ZONA_HORARIA}`);
    }
    if (f.texto) {
      q = q.where(
        sql<string>`concat_ws(' ', actor_usuario, actor_rol, modulo, accion, entidad, entidad_id,
          payload_anterior::text, payload_nuevo::text, detalles::text)`,
        'ilike',
        patronLiteral(f.texto),
      );
    }
    return q;
  }
}

function aEvento(fila: {
  id: string;
  actor_id: string | null;
  actor_usuario: string;
  actor_rol: string;
  modulo: string;
  accion: string;
  entidad: string;
  entidad_id: string;
  payload_anterior: unknown;
  payload_nuevo: unknown;
  detalles: unknown;
  created_at: Date;
}): EventoAuditoriaListado {
  return {
    id: fila.id,
    actorId: fila.actor_id,
    actorUsuario: fila.actor_usuario,
    actorRol: fila.actor_rol,
    modulo: fila.modulo,
    accion: fila.accion,
    entidad: fila.entidad,
    entidadId: fila.entidad_id,
    payloadAnterior: objetoJson(fila.payload_anterior),
    payloadNuevo: objetoJson(fila.payload_nuevo),
    detalles: objetoJson(fila.detalles) ?? {},
    createdAt: new Date(fila.created_at).toISOString(),
  };
}
