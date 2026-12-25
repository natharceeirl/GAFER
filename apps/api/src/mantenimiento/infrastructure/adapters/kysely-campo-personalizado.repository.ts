import { Inject, Injectable } from '@nestjs/common';
import { Kysely, Selectable } from 'kysely';
import type { BloqueFormulario, CampoPersonalizado, TipoCampoPersonalizado, TipoServicio } from '@gafer/contracts';
import { CamposPersonalizadosTable, GaferDatabase } from '../../../database/types';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { CampoPersonalizadoRepository } from '../../domain/ports/campo-personalizado.repository';

function aDominio(f: Selectable<CamposPersonalizadosTable>): CampoPersonalizado {
  const opciones = typeof f.opciones === 'string' ? JSON.parse(f.opciones) : f.opciones;
  return {
    id: f.id,
    tipoServicio: f.tipo_servicio as TipoServicio | null,
    bloque: f.bloque as BloqueFormulario,
    etiqueta: f.etiqueta,
    tipo: f.tipo as TipoCampoPersonalizado,
    requerido: f.requerido,
    opciones: Array.isArray(opciones) ? opciones : [],
    orden: f.orden,
    activo: f.activo,
  };
}

@Injectable()
export class KyselyCampoPersonalizadoRepository implements CampoPersonalizadoRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async listar(): Promise<CampoPersonalizado[]> {
    const filas = await this.db.selectFrom('campos_personalizados').selectAll().orderBy('orden').orderBy('created_at').execute();
    return filas.map(aDominio);
  }

  async buscarPorId(id: string): Promise<CampoPersonalizado | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const fila = await this.db.selectFrom('campos_personalizados').selectAll().where('id', '=', id).executeTakeFirst();
    return fila ? aDominio(fila) : null;
  }

  async guardar(c: CampoPersonalizado): Promise<void> {
    const valores = {
      tipo_servicio: c.tipoServicio,
      bloque: c.bloque,
      etiqueta: c.etiqueta,
      tipo: c.tipo,
      requerido: c.requerido,
      opciones: JSON.stringify(c.opciones),
      orden: c.orden,
      activo: c.activo,
    };
    await this.db
      .insertInto('campos_personalizados')
      .values({ id: c.id, ...valores, updated_at: new Date() })
      .onConflict((oc) => oc.column('id').doUpdateSet({ ...valores, updated_at: new Date() }))
      .execute();
  }
}
