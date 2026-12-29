import { Inject, Injectable } from '@nestjs/common';
import { Kysely, SelectQueryBuilder, sql } from 'kysely';
import { NOMBRES_TIPO_SERVICIO, type EventoAuditoriaListado } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../database/database.module';
import { GaferDatabase } from '../../database/types';
import { claveReferencia, type ReferenciaEntidad } from '../domain/nombre-entidad';
import {
  FiltrosRegistroAuditoria,
  RegistroAuditoriaRepository,
} from '../domain/ports/registro-auditoria.repository';

type Consulta = SelectQueryBuilder<GaferDatabase, 'auditoria_eventos', object>;

const ZONA_HORARIA = 'America/Lima';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOMBRES_TIPO_DOCUMENTO: Record<string, string> = { INFORME: 'Informe', REPORTE: 'Reporte', CERTIFICADO: 'Certificado' };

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

  async nombresDe(referencias: ReferenciaEntidad[]): Promise<Map<string, string>> {
    const porTipo = new Map<string, Set<string>>();
    for (const { tipo, id } of referencias) porTipo.set(tipo, (porTipo.get(tipo) ?? new Set<string>()).add(id));
    const nombres = new Map<string, string>();
    await Promise.all(
      [...porTipo].map(async ([tipo, ids]) => {
        for (const fila of await this.nombresDelTipo(tipo, [...ids])) nombres.set(claveReferencia({ tipo, id: fila.id }), fila.nombre);
      }),
    );
    return nombres;
  }

  /** Una sola consulta por tipo de entidad. Un ID que no es UUID (eventos históricos) no se busca: la base lo rechazaría. */
  private async nombresDelTipo(tipo: string, todos: string[]): Promise<Array<{ id: string; nombre: string }>> {
    if (tipo === 'catalogo_texto') {
      return this.db.selectFrom('catalogos_texto').select(['id', 'titulo as nombre']).where('id', 'in', todos).execute();
    }
    const ids = todos.filter((id) => UUID.test(id));
    if (ids.length === 0) return [];
    switch (tipo) {
      case 'cliente':
        return this.db.selectFrom('clientes').select(['id', 'razon_social as nombre']).where('id', 'in', ids).execute();
      case 'proveedor':
        return this.db.selectFrom('proveedores').select(['id', 'razon_social as nombre']).where('id', 'in', ids).execute();
      case 'proyecto':
        return this.db.selectFrom('proyectos').select(['id', 'nombre']).where('id', 'in', ids).execute();
      case 'insumo':
        return this.db.selectFrom('insumos').select(['id', 'nombre_comercial as nombre']).where('id', 'in', ids).execute();
      case 'equipo':
        return this.db.selectFrom('equipos').select(['id', 'nombre']).where('id', 'in', ids).execute();
      case 'campo_personalizado':
        return this.db.selectFrom('campos_personalizados').select(['id', 'etiqueta as nombre']).where('id', 'in', ids).execute();
      case 'inspeccion':
        return this.db.selectFrom('inspecciones').select(['id', 'codigo_inspeccion as nombre']).where('id', 'in', ids).execute();
      case 'personal':
      // Un bloqueo de inicio de sesión apunta a la persona, si el usuario existe.
      case 'auth_intentos_login':
        return this.db
          .selectFrom('personal')
          .select(['id', sql<string>`nombres || ' ' || apellidos`.as('nombre')])
          .where('id', 'in', ids)
          .execute();
      case 'visita':
        return this.db
          .selectFrom('visitas as v')
          .innerJoin('clientes as c', 'c.id', 'v.cliente_id')
          .innerJoin('proyectos as p', 'p.id', 'v.proyecto_id')
          .select(['v.id', sql<string>`c.razon_social || ' · ' || p.nombre`.as('nombre')])
          .where('v.id', 'in', ids)
          .execute();
      case 'servicio_contratado': {
        const filas = await this.db
          .selectFrom('servicios_contratados as s')
          .innerJoin('proyectos as p', 'p.id', 's.proyecto_id')
          .innerJoin('clientes as c', 'c.id', 'p.cliente_id')
          .select(['s.id', 's.tipo_servicio', 'p.nombre as sede', 'c.razon_social'])
          .where('s.id', 'in', ids)
          .execute();
        return filas.map((f) => ({ id: f.id, nombre: `${NOMBRES_TIPO_SERVICIO[f.tipo_servicio] ?? f.tipo_servicio} · ${f.razon_social} · ${f.sede}` }));
      }
      case 'documento': {
        const filas = await this.db
          .selectFrom('documentos as d')
          .innerJoin('clientes as c', 'c.id', 'd.cliente_id')
          .select(['d.id', 'd.codigo', 'd.tipo', 'c.razon_social'])
          .where('d.id', 'in', ids)
          .execute();
        // Sin aprobar todavía no tiene número: se reconoce por su tipo y su cliente.
        return filas.map((f) => ({ id: f.id, nombre: f.codigo ?? `${NOMBRES_TIPO_DOCUMENTO[f.tipo] ?? f.tipo} de ${f.razon_social} (sin número)` }));
      }
      default:
        return [];
    }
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
    // Inventario escribe `INSUMO` y Mantenimiento `insumo`: es la misma entidad. La lista conserva el uso del índice.
    if (f.entidad) q = q.where('entidad', 'in', [...new Set([f.entidad, f.entidad.toLowerCase(), f.entidad.toUpperCase()])]);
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
