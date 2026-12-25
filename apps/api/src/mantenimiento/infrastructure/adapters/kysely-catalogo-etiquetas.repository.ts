import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import {
  CatalogoEtiquetasIdSchema,
  ETIQUETAS_CODIFICADAS_DEFECTO,
  type CatalogoEtiquetas,
  type OpcionEtiquetada,
} from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { CatalogoEtiquetasRepository } from '../../domain/ports/catalogo-etiquetas.repository';

/**
 * Etiquetas de `catalogos_etiquetas` (migración 034). Un catálogo sin fila (base anterior a la migración) usa las
 * etiquetas de fábrica: así nunca falta el texto de un código.
 */
@Injectable()
export class KyselyCatalogoEtiquetasRepository implements CatalogoEtiquetasRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async listar(): Promise<CatalogoEtiquetas[]> {
    const filas = await this.db.selectFrom('catalogos_etiquetas').select(['id', 'titulo', 'opciones']).execute();
    return CatalogoEtiquetasIdSchema.options.map((id) => {
      const fila = filas.find((f) => f.id === id);
      if (!fila) return ETIQUETAS_CODIFICADAS_DEFECTO[id];
      const opciones = (typeof fila.opciones === 'string' ? JSON.parse(fila.opciones) : fila.opciones) as OpcionEtiquetada[];
      return { id, titulo: fila.titulo, opciones };
    });
  }

  async guardar(catalogo: CatalogoEtiquetas): Promise<void> {
    const opciones = JSON.stringify(catalogo.opciones);
    await this.db
      .insertInto('catalogos_etiquetas')
      .values({ id: catalogo.id, titulo: catalogo.titulo, opciones })
      .onConflict((oc) => oc.column('id').doUpdateSet({ opciones, updated_at: new Date() as never }))
      .execute();
  }
}
