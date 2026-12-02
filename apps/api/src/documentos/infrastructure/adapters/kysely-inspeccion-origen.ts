import { Inject, Injectable } from '@nestjs/common';
import { Kysely, Transaction } from 'kysely';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';
import { InspeccionOrigen, InspeccionOrigenPort } from '../../domain/ports/inspeccion-origen.port';

@Injectable()
export class KyselyInspeccionOrigen implements InspeccionOrigenPort {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async buscar(inspeccionId: string, contexto?: ContextoTransaccional): Promise<InspeccionOrigen | null> {
    const ejecutor = (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
    let consulta = ejecutor
      .selectFrom('inspecciones as i')
      .innerJoin('servicios_contratados as s', 's.id', 'i.servicio_id')
      .innerJoin('proyectos as p', 'p.id', 's.proyecto_id')
      .select(['i.id as id', 'i.codigo_inspeccion as codigo', 'i.estado as estado', 'p.cliente_id as clienteId', 'p.id as proyectoId'])
      .where('i.id', '=', inspeccionId);
    // Dos vínculos simultáneos a la misma inspección se serializan: el segundo ve el documento del primero.
    if (contexto) consulta = consulta.forUpdate('i');
    const fila = await consulta.executeTakeFirst();
    return fila ?? null;
  }
}
