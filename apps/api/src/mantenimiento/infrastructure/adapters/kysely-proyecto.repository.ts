import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { Moneda, Proyecto } from '../../domain/proyecto';
import { EstadoGeneral } from '../../domain/cliente';
import { ProyectoRepository } from '../../domain/ports/proyecto.repository';

@Injectable()
export class KyselyProyectoRepository implements ProyectoRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async guardar(proyecto: Proyecto): Promise<void> {
    await this.db
      .insertInto('proyectos')
      .values({
        id: proyecto.id,
        cliente_id: proyecto.clienteId,
        nombre: proyecto.nombre,
        direccion_sede: proyecto.direccionSede,
        distrito: proyecto.distrito,
        provincia: proyecto.provincia,
        departamento: proyecto.departamento,
        contacto_nombre: proyecto.contactoNombre,
        contacto_cargo: proyecto.contactoCargo,
        contacto_telefono: proyecto.contactoTelefono,
        estado: proyecto.getEstado(),
        observaciones: proyecto.observaciones,
        monto_presupuestado: proyecto.montoPresupuestado,
        moneda: proyecto.moneda,
        dni_persona: proyecto.dniPersona,
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          nombre: proyecto.nombre,
          direccion_sede: proyecto.direccionSede,
          distrito: proyecto.distrito,
          provincia: proyecto.provincia,
          departamento: proyecto.departamento,
          contacto_nombre: proyecto.contactoNombre,
          contacto_cargo: proyecto.contactoCargo,
          contacto_telefono: proyecto.contactoTelefono,
          estado: proyecto.getEstado(),
          observaciones: proyecto.observaciones,
          monto_presupuestado: proyecto.montoPresupuestado,
          moneda: proyecto.moneda,
          dni_persona: proyecto.dniPersona,
        }),
      )
      .execute();
  }

  async buscarPorId(id: string): Promise<Proyecto | null> {
    const row = await this.db
      .selectFrom('proyectos')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async buscarPorClienteId(clienteId: string): Promise<Proyecto[]> {
    const rows = await this.db
      .selectFrom('proyectos')
      .selectAll()
      .where('cliente_id', '=', clienteId)
      .orderBy('nombre', 'asc')
      .execute();

    return rows.map((r) => this.mapToDomain(r));
  }

  async buscarPorClienteYNombre(clienteId: string, nombre: string): Promise<Proyecto | null> {
    const row = await this.db
      .selectFrom('proyectos')
      .selectAll()
      .where('cliente_id', '=', clienteId)
      .where('nombre', '=', nombre)
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  private mapToDomain(row: any): Proyecto {
    return new Proyecto({
      id: row.id,
      clienteId: row.cliente_id,
      nombre: row.nombre,
      direccionSede: row.direccion_sede,
      distrito: row.distrito,
      provincia: row.provincia,
      departamento: row.departamento,
      contactoNombre: row.contacto_nombre,
      contactoCargo: row.contacto_cargo,
      contactoTelefono: row.contacto_telefono,
      estado: row.estado as EstadoGeneral,
      observaciones: row.observaciones,
      montoPresupuestado: row.monto_presupuestado !== null && row.monto_presupuestado !== undefined ? Number(row.monto_presupuestado) : null,
      moneda: (row.moneda as Moneda | null) ?? null,
      dniPersona: row.dni_persona ?? null,
    });
  }
}
