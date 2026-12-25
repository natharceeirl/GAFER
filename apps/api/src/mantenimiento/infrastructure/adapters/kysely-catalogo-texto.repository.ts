import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import type { VinculosCatalogo } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { CatalogoTexto } from '../../domain/catalogo-texto';
import { CatalogoTextoRepository } from '../../domain/ports/catalogo-texto.repository';

/** Columnas JSONB: el driver las entrega interpretadas, pero se aceptan también como texto. */
function json<T>(valor: unknown, porDefecto: T): T {
  if (typeof valor === 'string') {
    try {
      return (JSON.parse(valor) ?? porDefecto) as T;
    } catch {
      return porDefecto;
    }
  }
  return (valor ?? porDefecto) as T;
}

type Fila = {
  id: string;
  titulo: string;
  items: unknown;
  solo_administrador: boolean;
  vinculos?: unknown;
};

function aDominio(row: Fila): CatalogoTexto {
  const items = json<unknown>(row.items, []);
  return new CatalogoTexto(
    row.id,
    row.titulo,
    Array.isArray(items) ? (items as string[]) : [],
    row.solo_administrador,
    json<VinculosCatalogo>(row.vinculos, {}),
  );
}

@Injectable()
export class KyselyCatalogoTextoRepository implements CatalogoTextoRepository {
  constructor(
    @Inject(KYSELY_DATABASE)
    private readonly db: Kysely<GaferDatabase>,
  ) {}

  async buscarPorId(id: string): Promise<CatalogoTexto | null> {
    const row = await this.db.selectFrom('catalogos_texto').selectAll().where('id', '=', id).executeTakeFirst();
    return row ? aDominio(row) : null;
  }

  async listar(): Promise<CatalogoTexto[]> {
    const rows = await this.db.selectFrom('catalogos_texto').selectAll().orderBy('id', 'asc').execute();
    return rows.map(aDominio);
  }

  async guardar(catalogo: CatalogoTexto): Promise<void> {
    const items = JSON.stringify(catalogo.items);
    const vinculos = JSON.stringify(catalogo.vinculos);
    await this.db
      .insertInto('catalogos_texto')
      .values({
        id: catalogo.id,
        titulo: catalogo.titulo,
        items,
        vinculos,
        solo_administrador: catalogo.soloAdministrador,
        updated_at: new Date() as any,
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          items,
          vinculos,
          updated_at: new Date() as any,
        }),
      )
      .execute();
  }
}
