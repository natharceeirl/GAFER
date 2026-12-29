import { Inject, Injectable } from '@nestjs/common';
import { limpiarNombreProveedor, type Proveedor, type ProveedorRegistro } from '@gafer/contracts';
import { Kysely, sql, type Selectable } from 'kysely';
import { KYSELY_DATABASE } from '../../../database/database.module';
import type { GaferDatabase, ProveedoresTable } from '../../../database/types';
import type { ProveedorRepository } from '../../domain/ports/proveedor.repository';

function aProveedor(fila: Selectable<ProveedoresTable>): Proveedor {
  return {
    id: fila.id,
    razonSocial: fila.razon_social,
    ruc: fila.ruc,
    contactoNombre: fila.contacto_nombre,
    contactoTelefono: fila.contacto_telefono,
    contactoCorreo: fila.contacto_correo,
    estado: fila.estado,
  };
}

function aColumnas(datos: ProveedorRegistro) {
  return {
    razon_social: datos.razonSocial,
    ruc: datos.ruc ?? null,
    contacto_nombre: datos.contactoNombre || null,
    contacto_telefono: datos.contactoTelefono ?? null,
    contacto_correo: datos.contactoCorreo ?? null,
  };
}

@Injectable()
export class KyselyProveedorRepository implements ProveedorRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async listar(): Promise<Proveedor[]> {
    const filas = await this.db.selectFrom('proveedores').selectAll().orderBy(sql`lower(razon_social)`).execute();
    return filas.map(aProveedor);
  }

  async buscarPorId(id: string): Promise<Proveedor | null> {
    const fila = await this.db.selectFrom('proveedores').selectAll().where('id', '=', id).executeTakeFirst();
    return fila ? aProveedor(fila) : null;
  }

  async buscarPorRazonSocial(razonSocial: string): Promise<Proveedor | null> {
    const fila = await this.db
      .selectFrom('proveedores')
      .selectAll()
      .where(sql<boolean>`lower(razon_social) = lower(${limpiarNombreProveedor(razonSocial)})`)
      .executeTakeFirst();
    return fila ? aProveedor(fila) : null;
  }

  async crear(datos: ProveedorRegistro): Promise<Proveedor> {
    return aProveedor(await this.db.insertInto('proveedores').values(aColumnas(datos)).returningAll().executeTakeFirstOrThrow());
  }

  async actualizar(proveedor: Proveedor, razonSocialAnterior: string): Promise<Proveedor> {
    return this.db.transaction().execute(async (trx) => {
      const fila = await trx
        .updateTable('proveedores')
        .set({ ...aColumnas(proveedor), estado: proveedor.estado, updated_at: new Date() })
        .where('id', '=', proveedor.id)
        .returningAll()
        .executeTakeFirstOrThrow();
      if (proveedor.razonSocial !== razonSocialAnterior) {
        await trx
          .updateTable('insumos')
          .set({ proveedor: proveedor.razonSocial })
          .where(sql<boolean>`lower(btrim(regexp_replace(proveedor, '\\s+', ' ', 'g'))) = lower(${razonSocialAnterior})`)
          .execute();
      }
      return aProveedor(fila);
    });
  }
}
