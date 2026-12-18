import { Injectable } from '@nestjs/common';
import { ExpressionBuilder, Kysely, sql, SqlBool, Expression } from 'kysely';
import { TecnicoProgramable, VisitaProgramacion, VisitasFiltro, VisitasPagina } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import {
  CambiosVisita,
  NuevaVisita,
  ResultadoCambioVisita,
  VisitaProgramacionRepository,
} from '../../domain/ports/visita-programacion.repository';
import { ServicioProgramable, TecnicoCandidato } from '../../domain/visita-programada';
import { ESTADO_CAMPO_DERIVADO } from './estado-campo-visita';

/**
 * Una visita se puede cambiar mientras siga PENDIENTE en el campo, sin inspección vinculada (inspecciones.visita_id)
 * y sin estaciones registradas en su mapa. Mismo criterio en el listado (`editable`) y bajo bloqueo al cambiarla.
 */
const EDITABLE = sql<boolean>`(
  visitas.estado_campo = 'PENDIENTE'
  AND NOT EXISTS (SELECT 1 FROM inspecciones i WHERE i.visita_id = visitas.id)
  AND NOT EXISTS (SELECT 1 FROM mapa_visita_estaciones m WHERE m.visita_id = visitas.id)
)`;

type Db = Kysely<GaferDatabase>;

function condiciones(filtro: VisitasFiltro) {
  return (eb: ExpressionBuilder<GaferDatabase, 'visitas'>): Expression<SqlBool> => {
    const lista: Expression<SqlBool>[] = [];
    if (filtro.desde) lista.push(sql<boolean>`visitas.fecha >= ${filtro.desde}::date`);
    if (filtro.hasta) lista.push(sql<boolean>`visitas.fecha <= ${filtro.hasta}::date`);
    if (filtro.servicioId) lista.push(eb('visitas.servicio_id', '=', filtro.servicioId));
    if (filtro.proyectoId) lista.push(eb('visitas.proyecto_id', '=', filtro.proyectoId));
    if (filtro.clienteId) lista.push(eb('visitas.cliente_id', '=', filtro.clienteId));
    if (filtro.tecnicoTitularId) lista.push(eb('visitas.tecnico_titular_id', '=', filtro.tecnicoTitularId));
    if (filtro.sinTitular === true) lista.push(eb('visitas.tecnico_titular_id', 'is', null));
    if (filtro.sinTitular === false) lista.push(eb('visitas.tecnico_titular_id', 'is not', null));
    return eb.and(lista);
  };
}

@Injectable()
export class KyselyVisitaProgramacionRepository implements VisitaProgramacionRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async buscarServicio(servicioId: string): Promise<ServicioProgramable | null> {
    const fila = await this.db
      .selectFrom('servicios_contratados')
      .innerJoin('proyectos', 'proyectos.id', 'servicios_contratados.proyecto_id')
      .innerJoin('clientes', 'clientes.id', 'proyectos.cliente_id')
      .select([
        'servicios_contratados.id',
        'servicios_contratados.proyecto_id',
        'proyectos.cliente_id',
        'servicios_contratados.estado',
        'servicios_contratados.estado_trabajo',
        'proyectos.estado as proyecto_estado',
        'clientes.estado as cliente_estado',
      ])
      .where('servicios_contratados.id', '=', servicioId)
      .executeTakeFirst();
    if (!fila) return null;
    return {
      servicioId: fila.id,
      proyectoId: fila.proyecto_id,
      clienteId: fila.cliente_id,
      estado: fila.estado,
      estadoTrabajo: fila.estado_trabajo,
      proyectoActivo: fila.proyecto_estado === 'ACTIVO',
      clienteActivo: fila.cliente_estado === 'ACTIVO',
    };
  }

  async buscarTecnico(id: string): Promise<TecnicoCandidato | null> {
    const fila = await this.db.selectFrom('personal').select(['id', 'cargo', 'estado']).where('id', '=', id).executeTakeFirst();
    return fila ? { id: fila.id, cargo: fila.cargo, estado: fila.estado } : null;
  }

  async listarTecnicosActivos(): Promise<TecnicoProgramable[]> {
    const filas = await this.db
      .selectFrom('personal')
      .select(['id', 'nombres', 'apellidos'])
      .where('cargo', '=', 'TECNICO_OPERADOR')
      .where('estado', '=', 'ACTIVO')
      .orderBy('apellidos')
      .orderBy('nombres')
      .orderBy('id')
      .execute();
    return filas.map((f) => ({ id: f.id, nombreCompleto: `${f.nombres} ${f.apellidos}` }));
  }

  async crear(visita: NuevaVisita): Promise<VisitaProgramacion> {
    const { id } = await this.db
      .insertInto('visitas')
      .values({
        cliente_id: visita.clienteId,
        proyecto_id: visita.proyectoId,
        servicio_id: visita.servicioId,
        tecnico_titular_id: visita.tecnicoTitularId,
        fecha: visita.fecha,
        hora: visita.hora,
        observaciones: visita.observaciones,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return (await this.buscarEn(this.db, id)) as VisitaProgramacion;
  }

  buscarPorId(id: string): Promise<VisitaProgramacion | null> {
    return this.buscarEn(this.db, id);
  }

  async listar(filtro: VisitasFiltro): Promise<VisitasPagina> {
    const { total } = await this.db
      .selectFrom('visitas')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where(condiciones(filtro))
      .executeTakeFirstOrThrow();
    const filas = await consultaVisitas(this.db)
      .where(condiciones(filtro))
      .orderBy('visitas.fecha')
      .orderBy('visitas.hora')
      .orderBy('visitas.id')
      .limit(filtro.limit)
      .offset(filtro.offset)
      .execute();
    return { total: Number(total), items: filas.map(aVisita) };
  }

  async actualizarSiEditable(id: string, cambios: CambiosVisita): Promise<ResultadoCambioVisita<VisitaProgramacion>> {
    return this.db.transaction().execute(async (trx) => {
      const decision = await this.bloquear(trx, id);
      if (decision.tipo !== 'OK') return decision;

      await trx
        .updateTable('visitas')
        .set({
          ...(cambios.fecha !== undefined ? { fecha: cambios.fecha } : {}),
          ...(cambios.hora !== undefined ? { hora: cambios.hora } : {}),
          ...(cambios.tecnicoTitularId !== undefined ? { tecnico_titular_id: cambios.tecnicoTitularId } : {}),
          ...(cambios.observaciones !== undefined ? { observaciones: cambios.observaciones } : {}),
          updated_at: sql<Date>`now()`,
        })
        .where('id', '=', id)
        .execute();
      return { tipo: 'OK', valor: (await this.buscarEn(trx, id)) as VisitaProgramacion };
    });
  }

  async eliminarSiEditable(id: string): Promise<ResultadoCambioVisita<null>> {
    return this.db.transaction().execute(async (trx) => {
      const decision = await this.bloquear(trx, id);
      if (decision.tipo !== 'OK') return decision;
      await trx.deleteFrom('visitas').where('id', '=', id).execute();
      return { tipo: 'OK', valor: null };
    });
  }

  /**
   * Bloquea la fila de la visita (FOR UPDATE choca con el FOR KEY SHARE con que PostgreSQL protege la clave foránea
   * de una inspección que se le está vinculando) y recién entonces decide si sigue editable: así una inspección
   * vinculada en paralelo no queda desenganchada (ON DELETE SET NULL) ni apuntando a una visita movida.
   */
  private async bloquear(trx: Db, id: string): Promise<ResultadoCambioVisita<null>> {
    const fila = await trx.selectFrom('visitas').select('id').where('id', '=', id).forUpdate().executeTakeFirst();
    if (!fila) return { tipo: 'NO_EXISTE' };
    const { editable } = await trx
      .selectFrom('visitas')
      .select(EDITABLE.as('editable'))
      .where('visitas.id', '=', id)
      .executeTakeFirstOrThrow();
    return editable ? { tipo: 'OK', valor: null } : { tipo: 'NO_EDITABLE' };
  }

  private async buscarEn(db: Db, id: string): Promise<VisitaProgramacion | null> {
    const fila = await consultaVisitas(db).where('visitas.id', '=', id).executeTakeFirst();
    return fila ? aVisita(fila) : null;
  }
}

function consultaVisitas(db: Db) {
  return db
    .selectFrom('visitas')
    .innerJoin('clientes', 'clientes.id', 'visitas.cliente_id')
    .innerJoin('proyectos', 'proyectos.id', 'visitas.proyecto_id')
    .innerJoin('servicios_contratados', 'servicios_contratados.id', 'visitas.servicio_id')
    .leftJoin('personal', 'personal.id', 'visitas.tecnico_titular_id')
    .select([
      'visitas.id',
      sql<string>`to_char(visitas.fecha, 'YYYY-MM-DD')`.as('fecha'),
      sql<string>`to_char(visitas.hora, 'HH24:MI')`.as('hora'),
      'visitas.cliente_id',
      'visitas.proyecto_id',
      'visitas.servicio_id',
      'visitas.tecnico_titular_id',
      'visitas.observaciones',
      ESTADO_CAMPO_DERIVADO.as('estado_campo'),
      'visitas.origen',
      'clientes.razon_social',
      'clientes.codigo_corto',
      'proyectos.nombre as sede_nombre',
      'servicios_contratados.tipo_servicio',
      'personal.nombres as titular_nombres',
      'personal.apellidos as titular_apellidos',
      EDITABLE.as('editable'),
    ]);
}

type FilaVisita = Awaited<ReturnType<ReturnType<typeof consultaVisitas>['executeTakeFirstOrThrow']>>;

function aVisita(f: FilaVisita): VisitaProgramacion {
  return {
    id: f.id,
    fecha: f.fecha,
    hora: f.hora,
    clienteId: f.cliente_id,
    proyectoId: f.proyecto_id,
    servicioId: f.servicio_id,
    tecnicoTitularId: f.tecnico_titular_id,
    observaciones: f.observaciones,
    estadoCampo: f.estado_campo,
    clienteRazonSocial: f.razon_social,
    clienteCodigoCorto: f.codigo_corto,
    sedeNombre: f.sede_nombre,
    servicioTipo: f.tipo_servicio,
    tecnicoTitularNombre: f.titular_nombres ? `${f.titular_nombres} ${f.titular_apellidos}` : null,
    editable: f.editable,
    origen: f.origen,
  };
}
