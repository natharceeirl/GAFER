import { Inject, Injectable } from '@nestjs/common';
import type { CargoPersonal, EstadoMapaSync } from '@gafer/contracts';
import { Kysely, sql } from 'kysely';
import { KYSELY_DATABASE } from '../../database/database.module';
import { GaferDatabase } from '../../database/types';
import { ContextoInspeccionMapa, EstacionRegistradaPlano, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';

@Injectable()
export class KyselyMapaSyncRepository implements MapaSyncRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async contextoDeInspeccion(inspeccionId: string): Promise<ContextoInspeccionMapa | null> {
    const insp = await this.db
      .selectFrom('inspecciones as i')
      .innerJoin('servicios_contratados as s', 's.id', 'i.servicio_id')
      .select(['i.visita_id', 'i.servicio_id', 's.proyecto_id', sql<string>`to_char(i.fecha_ejecucion, 'YYYY-MM-DD')`.as('fecha')])
      .where('i.id', '=', inspeccionId)
      .executeTakeFirst();
    if (!insp) return null;

    if (insp.visita_id) return { proyectoId: insp.proyecto_id, visitaId: insp.visita_id };

    const visitas = await this.db
      .selectFrom('visitas')
      .select('id')
      .where('servicio_id', '=', insp.servicio_id)
      .where(sql<string>`to_char(fecha, 'YYYY-MM-DD')`, '=', insp.fecha)
      .limit(2)
      .execute();
    if (visitas.length === 1) return { proyectoId: insp.proyecto_id, visitaId: visitas[0].id };
    return {
      proyectoId: insp.proyecto_id,
      visitaId: null,
      motivoSinVisita:
        visitas.length === 0
          ? `La inspección no tiene visita vinculada y no hay una visita programada del servicio el ${insp.fecha}`
          : `La inspección no tiene visita vinculada y hay varias visitas del servicio el ${insp.fecha}: no se sabe a cuál pertenece`,
    };
  }

  async estacionesDelPlano(planoId: string): Promise<EstacionRegistradaPlano[]> {
    const filas = await this.db
      .selectFrom('mapa_estaciones')
      .select(['id', 'numero', 'tipo_estacion'])
      .where('plano_id', '=', planoId)
      .orderBy('numero')
      .execute();
    return filas.map((f) => ({ id: f.id, numero: f.numero, tipoEstacion: f.tipo_estacion }));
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
}
