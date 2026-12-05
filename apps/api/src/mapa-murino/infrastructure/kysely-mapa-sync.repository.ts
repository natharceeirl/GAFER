import { Inject, Injectable } from '@nestjs/common';
import type { CargoPersonal, EstadoMapaSync } from '@gafer/contracts';
import { Kysely, sql } from 'kysely';
import { KYSELY_DATABASE } from '../../database/database.module';
import { GaferDatabase } from '../../database/types';
import { AtencionEnSede, ContextoInspeccionMapa, EstacionRegistradaPlano, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';

@Injectable()
export class KyselyMapaSyncRepository implements MapaSyncRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async contextoDeInspeccion(inspeccionId: string, fechaCampo?: string): Promise<ContextoInspeccionMapa | null> {
    return contextoEn(this.db, inspeccionId, fechaCampo);
  }

  async vincularAtencionEnSede(inspeccionId: string, atencion: AtencionEnSede): Promise<ContextoInspeccionMapa | null> {
    return this.db.transaction().execute(async (trx) => {
      // La fila bloqueada serializa las sincronizaciones de la inspección: la segunda ve la visita ya vinculada.
      const bloqueada = await trx.selectFrom('inspecciones').select('id').where('id', '=', inspeccionId).forUpdate().executeTakeFirst();
      if (!bloqueada) return null;
      const contexto = await contextoEn(trx, inspeccionId, atencion.fecha);
      if (!contexto || contexto.visitaId || !contexto.sinVisitaProgramada) return contexto;

      const insp = await trx
        .selectFrom('inspecciones as i')
        .innerJoin('servicios_contratados as s', 's.id', 'i.servicio_id')
        .innerJoin('proyectos as p', 'p.id', 's.proyecto_id')
        .select([
          'i.servicio_id',
          'i.codigo_inspeccion',
          's.proyecto_id',
          'p.cliente_id',
          sql<string>`to_char(i.fecha_ejecucion, 'YYYY-MM-DD')`.as('fecha'),
          sql<string>`to_char(COALESCE(i.hora_inicio, (now() AT TIME ZONE 'America/Lima')::time), 'HH24:MI')`.as('hora'),
        ])
        .where('i.id', '=', inspeccionId)
        .executeTakeFirstOrThrow();
      // El día en que se trabajó en el campo (la app sin señal crea la inspección al sincronizar, días después).
      if (atencion.fecha) insp.fecha = atencion.fecha;

      const creada = await trx
        .insertInto('visitas')
        .values({
          cliente_id: insp.cliente_id,
          proyecto_id: insp.proyecto_id,
          servicio_id: insp.servicio_id,
          tecnico_titular_id: atencion.titularId,
          fecha: insp.fecha,
          hora: insp.hora,
          estado_campo: 'EN_CURSO',
          origen: 'ATENCION_EN_SEDE',
          observaciones: `Atención en sede sin visita programada (inspección ${insp.codigo_inspeccion})`,
        })
        .onConflict((oc) => oc.columns(['servicio_id', 'fecha']).where('origen', '=', 'ATENCION_EN_SEDE').doNothing())
        .returning('id')
        .executeTakeFirst();
      // Si otra inspección del servicio ya creó la atención de ese día (índice único), se usa esa.
      const visitaId =
        creada?.id ??
        (
          await trx
            .selectFrom('visitas')
            .select('id')
            .where('servicio_id', '=', insp.servicio_id)
            .where('origen', '=', 'ATENCION_EN_SEDE')
            .where(sql<string>`to_char(fecha, 'YYYY-MM-DD')`, '=', insp.fecha)
            .executeTakeFirstOrThrow()
        ).id;

      await trx.updateTable('inspecciones').set({ visita_id: visitaId }).where('id', '=', inspeccionId).execute();
      if (creada) await this.auditarAtencion(trx, visitaId, inspeccionId, insp, atencion);
      return { proyectoId: insp.proyecto_id, visitaId };
    });
  }

  private async auditarAtencion(
    trx: Kysely<GaferDatabase>,
    visitaId: string,
    inspeccionId: string,
    insp: { servicio_id: string; codigo_inspeccion: string; fecha: string; hora: string },
    atencion: AtencionEnSede,
  ): Promise<void> {
    const actor = atencion.actorId
      ? await trx.selectFrom('personal').select(['id', 'usuario', 'cargo']).where('id', '=', atencion.actorId).executeTakeFirst()
      : undefined;
    await trx
      .insertInto('auditoria_eventos')
      .values({
        actor_id: actor?.id ?? null,
        actor_usuario: (actor?.usuario ?? 'SISTEMA').toUpperCase(),
        actor_rol: actor?.cargo ?? 'SISTEMA',
        modulo: 'OPERACIONES',
        accion: 'CREAR_VISITA_ATENCION_EN_SEDE',
        entidad: 'visita',
        entidad_id: visitaId,
        payload_anterior: null,
        payload_nuevo: JSON.stringify({
          servicioId: insp.servicio_id,
          fecha: insp.fecha,
          hora: insp.hora,
          tecnicoTitularId: atencion.titularId,
          estadoCampo: 'EN_CURSO',
          origen: 'ATENCION_EN_SEDE',
        }),
        detalles: JSON.stringify({ inspeccionId, codigoInspeccion: insp.codigo_inspeccion, servicioId: insp.servicio_id }),
      })
      .execute();
  }

  async estacionesDelPlano(planoId: string): Promise<EstacionRegistradaPlano[]> {
    const filas = await this.db
      .selectFrom('mapa_estaciones')
      .select(['id', 'numero', 'tipo_estacion', 'tipo_dispositivo'])
      .where('plano_id', '=', planoId)
      .orderBy('numero')
      .execute();
    return filas.map((f) => ({ id: f.id, numero: f.numero, tipoEstacion: f.tipo_estacion, tipoDispositivo: f.tipo_dispositivo }));
  }

  async cargosDePersonal(personalIds: readonly string[]): Promise<Map<string, CargoPersonal>> {
    if (personalIds.length === 0) return new Map();
    const filas = await this.db.selectFrom('personal').select(['id', 'cargo']).where('id', 'in', [...personalIds]).execute();
    return new Map(filas.map((f) => [f.id, f.cargo]));
  }

  async guardarEstado(inspeccionId: string, estado: EstadoMapaSync): Promise<void> {
    const valores = {
      visita_id: estado.visitaId,
      estado: estado.estado,
      planos: JSON.stringify(estado.planos),
      motivos: JSON.stringify(estado.motivos),
    };
    await this.db
      .insertInto('mapa_sync_inspecciones')
      .values({ inspeccion_id: inspeccionId, ...valores })
      .onConflict((oc) => oc.column('inspeccion_id').doUpdateSet({ ...valores, updated_at: sql<Date>`now()` }))
      .execute();
  }

  async buscarEstado(inspeccionId: string): Promise<EstadoMapaSync | null> {
    const fila = await this.db.selectFrom('mapa_sync_inspecciones').selectAll().where('inspeccion_id', '=', inspeccionId).executeTakeFirst();
    if (!fila) return null;
    return {
      estado: fila.estado,
      visitaId: fila.visita_id,
      planos: fila.planos as string[],
      motivos: fila.motivos as string[],
    };
  }

  async participaEnInspeccion(inspeccionId: string, personalId: string): Promise<boolean> {
    const fila = await this.db
      .selectFrom('inspecciones')
      .select('id')
      .where('id', '=', inspeccionId)
      .where(sql<boolean>`tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', ${personalId}::text))`)
      .executeTakeFirst();
    return Boolean(fila);
  }
}

/**
 * La visita es la vinculada a la inspección; si no tiene, la única del mismo servicio en el día en que se trabajó en
 * el campo (`fechaCampo`) o, sin él, en la fecha de ejecución.
 * Sin ninguna ese día se marca `sinVisitaProgramada` (atención en sede, GAF-114); con varias no se sabe cuál es.
 */
async function contextoEn(db: Kysely<GaferDatabase>, inspeccionId: string, fechaCampo?: string): Promise<ContextoInspeccionMapa | null> {
  const insp = await db
    .selectFrom('inspecciones as i')
    .innerJoin('servicios_contratados as s', 's.id', 'i.servicio_id')
    .select(['i.visita_id', 'i.servicio_id', 's.proyecto_id', sql<string>`to_char(i.fecha_ejecucion, 'YYYY-MM-DD')`.as('fecha')])
    .where('i.id', '=', inspeccionId)
    .executeTakeFirst();
  if (!insp) return null;

  if (insp.visita_id) return { proyectoId: insp.proyecto_id, visitaId: insp.visita_id };
  if (fechaCampo) insp.fecha = fechaCampo;

  const visitas = await db
    .selectFrom('visitas')
    .select('id')
    .where('servicio_id', '=', insp.servicio_id)
    .where(sql<string>`to_char(fecha, 'YYYY-MM-DD')`, '=', insp.fecha)
    .limit(2)
    .execute();
  if (visitas.length === 1) return { proyectoId: insp.proyecto_id, visitaId: visitas[0].id };
  if (visitas.length === 0) {
    return {
      proyectoId: insp.proyecto_id,
      visitaId: null,
      sinVisitaProgramada: true,
      motivoSinVisita: `La inspección no tiene visita vinculada y no hay una visita programada del servicio el ${insp.fecha}`,
    };
  }
  return {
    proyectoId: insp.proyecto_id,
    visitaId: null,
    motivoSinVisita: `La inspección no tiene visita vinculada y hay varias visitas del servicio el ${insp.fecha}: no se sabe a cuál pertenece`,
  };

}
