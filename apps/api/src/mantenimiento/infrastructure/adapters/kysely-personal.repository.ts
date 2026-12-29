import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { reiniciarIntentosLogin } from '../../../auth/infrastructure/adapters/kysely-intentos-login.repository';
import { GaferDatabase } from '../../../database/types';
import { Personal, CargoPersonal } from '../../domain/personal';
import { EstadoGeneral } from '../../domain/cliente';
import { AuditarDesbloqueoPersonal, PersonalRepository } from '../../domain/ports/personal.repository';

@Injectable()
export class KyselyPersonalRepository implements PersonalRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async guardar(personal: Personal, auditarDesbloqueo?: AuditarDesbloqueoPersonal): Promise<void> {
    if (!auditarDesbloqueo) return this.guardarPersonal(this.db, personal);

    await this.db.transaction().execute(async (trx) => {
      const anterior = await trx.selectFrom('personal')
        .select('usuario')
        .where('id', '=', personal.id)
        .forUpdate()
        .executeTakeFirst();
      await this.guardarPersonal(trx, personal);
      await reiniciarIntentosLogin(trx, anterior?.usuario, personal.usuario);
      await auditarDesbloqueo(personal, trx);
    });
  }

  private async guardarPersonal(db: Kysely<GaferDatabase>, personal: Personal): Promise<void> {
    await db
      .insertInto('personal')
      .values({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        telefono: personal.telefono,
        usuario: personal.usuario,
        estado: personal.getEstado(),
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          dni: personal.dni,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
          cargo: personal.cargo,
          telefono: personal.telefono,
          usuario: personal.usuario,
          estado: personal.getEstado(),
          // H-007: otro cargo u otro estado termina las sesiones abiertas, aunque después se vuelva al anterior.
          sesion_valida_desde: sql<Date | null>`CASE
            WHEN personal.cargo IS DISTINCT FROM excluded.cargo OR personal.estado IS DISTINCT FROM excluded.estado
            THEN ${new Date()}::timestamptz ELSE personal.sesion_valida_desde END`,
        }),
      )
      .execute();
  }

  async buscarPorId(id: string): Promise<Personal | null> {
    const row = await this.db
      .selectFrom('personal')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async buscarPorDni(dni: string): Promise<Personal | null> {
    const row = await this.db
      .selectFrom('personal')
      .selectAll()
      .where('dni', '=', dni)
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async buscarPorUsuario(usuario: string): Promise<Personal | null> {
    const row = await this.db
      .selectFrom('personal')
      .selectAll()
      .where('usuario', '=', usuario.toUpperCase())
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async listarActivos(): Promise<Personal[]> {
    const rows = await this.db
      .selectFrom('personal')
      .selectAll()
      .where('estado', '=', 'ACTIVO')
      .orderBy('apellidos', 'asc')
      .execute();

    return rows.map((r) => this.mapToDomain(r));
  }

  async listarTodos(): Promise<Personal[]> {
    const rows = await this.db
      .selectFrom('personal')
      .selectAll()
      .orderBy('apellidos', 'asc')
      .execute();

    return rows.map((r) => this.mapToDomain(r));
  }

  private mapToDomain(row: any): Personal {
    return new Personal({
      id: row.id,
      dni: row.dni,
      nombres: row.nombres,
      apellidos: row.apellidos,
      cargo: row.cargo as CargoPersonal,
      telefono: row.telefono,
      usuario: row.usuario,
      estado: row.estado as EstadoGeneral,
      creadoEn: row.created_at ? new Date(row.created_at) : null,
    });
  }
}
