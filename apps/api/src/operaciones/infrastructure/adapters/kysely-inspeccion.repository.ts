import { ConflictException, Injectable } from '@nestjs/common';
import { Kysely, sql, Transaction } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { Inspeccion, EstadoInspeccion } from '../../domain/inspeccion';
import { AsignacionVisita, InspeccionRepository } from '../../domain/ports/inspeccion.repository';
import type { HorarioServicio } from '../../domain/registro-servicio';

/** Lo que el técnico ve en "mis servicios": sus inspecciones cerradas y las devueltas para corregir (GAF-48). */
const ESTADOS_VISIBLES_TECNICO: EstadoInspeccion[] = ['CERRADO', 'OBSERVADO'];
/** Estados en que la inspección admite trabajo de campo (ver `Inspeccion.esEditable`). */
const ESTADOS_EDITABLES: EstadoInspeccion[] = ['BORRADOR', 'OBSERVADO'];

@Injectable()
export class KyselyInspeccionRepository implements InspeccionRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async guardar(inspeccion: Inspeccion, contexto?: unknown): Promise<void> {
    const ejecutor = (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
    if (inspeccion.getEstado() === 'CERRADO') {
      // Cierre condicional: desde un borrador o desde una inspección devuelta al técnico (OBSERVADO). Dos cierres
      // simultáneos: el segundo no encuentra la fila en un estado editable y responde 409.
      const result = await ejecutor
        .updateTable('inspecciones')
        .set({
          estado: inspeccion.getEstado(),
          version_sync: inspeccion.getVersionSync(),
          // Las horas no se tocan al cerrar: las registra la sincronización del formulario (registrarHorario), que
          // pudo llegar después de leer la inspección para cerrarla.
          tecnicos_participantes: JSON.stringify(inspeccion.tecnicosParticipantes),
          snapshot_catalogos: JSON.stringify(inspeccion.getSnapshot()),
        })
        .where('id', '=', inspeccion.id)
        .where('estado', 'in', ESTADOS_EDITABLES)
        .executeTakeFirst();

      if (Number(result.numUpdatedRows ?? 0) === 0) {
        throw new ConflictException(
          'La inspección ya está cerrada y bloqueada contra ediciones',
        );
      }
      return;
    }

    await ejecutor
      .insertInto('inspecciones')
      .values({
        id: inspeccion.id,
        servicio_id: inspeccion.servicioId,
        visita_id: inspeccion.visitaId,
        codigo_inspeccion: inspeccion.codigoInspeccion,
        estado: inspeccion.getEstado(),
        version_sync: inspeccion.getVersionSync(),
        fecha_ejecucion: inspeccion.fechaEjecucion,
        hora_inicio: inspeccion.horaInicio,
        hora_fin: inspeccion.horaFin,
        tecnicos_participantes: JSON.stringify(inspeccion.tecnicosParticipantes),
        snapshot_catalogos: JSON.stringify(inspeccion.getSnapshot()),
      })
      .onConflict((oc) =>
        oc.column('id').doUpdateSet({
          visita_id: inspeccion.visitaId,
          estado: inspeccion.getEstado(),
          version_sync: inspeccion.getVersionSync(),
          hora_inicio: inspeccion.horaInicio,
          hora_fin: inspeccion.horaFin,
          tecnicos_participantes: JSON.stringify(inspeccion.tecnicosParticipantes),
          snapshot_catalogos: JSON.stringify(inspeccion.getSnapshot()),
        }).where('inspecciones.estado', '=', 'BORRADOR'),
      )
      .execute();
  }

  async registrarHorario(inspeccionId: string, horario: HorarioServicio, opciones: { soloSiVacio: boolean }): Promise<void> {
    const valor = (columna: 'hora_inicio' | 'hora_fin', hora: string | null) => {
      if (hora === null) return sql<string | null>`${sql.ref(columna)}`;
      return opciones.soloSiVacio
        ? sql<string | null>`COALESCE(${sql.ref(columna)}, ${hora}::time)`
        : sql<string | null>`${hora}::time`;
    };
    await this.db
      .updateTable('inspecciones')
      .set({ hora_inicio: valor('hora_inicio', horario.horaInicio), hora_fin: valor('hora_fin', horario.horaFin) })
      .where('id', '=', inspeccionId)
      .execute();
  }

  async buscarPorId(id: string): Promise<Inspeccion | null> {
    const row = await this.db
      .selectFrom('inspecciones')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async buscarAbiertaPorServicio(servicioId: string): Promise<Inspeccion | null> {
    const row = await this.db
      .selectFrom('inspecciones')
      .selectAll()
      .where('servicio_id', '=', servicioId)
      .where('estado', '=', 'BORRADOR')
      .orderBy('created_at', 'desc')
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async buscarPorVisita(servicioId: string, visitaId: string): Promise<Inspeccion | null> {
    const row = await this.db
      .selectFrom('inspecciones')
      .selectAll()
      .where('servicio_id', '=', servicioId)
      .where('visita_id', '=', visitaId)
      .orderBy('created_at', 'desc')
      .executeTakeFirst();

    return row ? this.mapToDomain(row) : null;
  }

  async vincularVisita(inspeccionId: string, visitaId: string): Promise<void> {
    await this.db
      .updateTable('inspecciones')
      .set({ visita_id: visitaId })
      .where('id', '=', inspeccionId)
      .where('estado', '=', 'BORRADOR')
      .where('visita_id', 'is', null)
      .execute();
  }

  async visitaEsDelServicio(visitaId: string, servicioId: string): Promise<boolean> {
    const fila = await this.db
      .selectFrom('visitas')
      .select('id')
      .where('id', '=', visitaId)
      .where('servicio_id', '=', servicioId)
      .executeTakeFirst();
    return Boolean(fila);
  }

  async asignacionDeVisita(visitaId: string): Promise<AsignacionVisita | null> {
    const fila = await this.db
      .selectFrom('visitas')
      .select(['tecnico_titular_id', 'origen'])
      .where('id', '=', visitaId)
      .executeTakeFirst();
    return fila ? { titularId: fila.tecnico_titular_id, origen: fila.origen } : null;
  }

  async servicioActivo(servicioId: string): Promise<boolean> {
    const fila = await this.db
      .selectFrom('servicios_contratados')
      .select('id')
      .where('id', '=', servicioId)
      .where('estado', '=', 'ACTIVO')
      .executeTakeFirst();
    return Boolean(fila);
  }

  async agregarParticipante(inspeccionId: string, tecnico: { id: string; nombre: string }): Promise<void> {
    const participante = JSON.stringify([{ id: tecnico.id, nombre: tecnico.nombre }]);
    await this.db
      .updateTable('inspecciones')
      .set({
        tecnicos_participantes: sql`tecnicos_participantes || ${participante}::jsonb`,
      })
      .where('id', '=', inspeccionId)
      .where('estado', 'in', ESTADOS_EDITABLES)
      .where(
        sql<boolean>`NOT (tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', ${tecnico.id}::text)))`,
      )
      .execute();
  }

  async listarPorTecnico(tecnicoId: string): Promise<Inspeccion[]> {
    const rows = await this.db
      .selectFrom('inspecciones')
      .leftJoin('servicios_contratados', 'servicios_contratados.id', 'inspecciones.servicio_id')
      .leftJoin('proyectos', 'proyectos.id', 'servicios_contratados.proyecto_id')
      .leftJoin('clientes', 'clientes.id', 'proyectos.cliente_id')
      .select([
        'inspecciones.id',
        'inspecciones.servicio_id',
        'inspecciones.visita_id',
        'inspecciones.codigo_inspeccion',
        'inspecciones.estado',
        'inspecciones.version_sync',
        'inspecciones.fecha_ejecucion',
        'inspecciones.hora_inicio',
        'inspecciones.hora_fin',
        'inspecciones.tecnicos_participantes',
        'inspecciones.snapshot_catalogos',
        'clientes.razon_social as cliente_razon_social',
        'proyectos.nombre as sede_nombre',
        'servicios_contratados.tipo_servicio as servicio_tipo',
      ])
      .where('inspecciones.estado', 'in', ESTADOS_VISIBLES_TECNICO)
      .where(
        sql<boolean>`inspecciones.tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', ${tecnicoId}::text))`,
      )
      .orderBy('inspecciones.fecha_ejecucion', 'desc')
      .orderBy('inspecciones.created_at', 'desc')
      .execute();

    return rows.map((r) => this.mapToDomain(r));
  }

  async listarTodas(): Promise<Inspeccion[]> {
    const rows = await this.db
      .selectFrom('inspecciones')
      .leftJoin('servicios_contratados', 'servicios_contratados.id', 'inspecciones.servicio_id')
      .leftJoin('proyectos', 'proyectos.id', 'servicios_contratados.proyecto_id')
      .leftJoin('clientes', 'clientes.id', 'proyectos.cliente_id')
      .select([
        'inspecciones.id',
        'inspecciones.servicio_id',
        'inspecciones.visita_id',
        'inspecciones.codigo_inspeccion',
        'inspecciones.estado',
        'inspecciones.version_sync',
        'inspecciones.fecha_ejecucion',
        'inspecciones.hora_inicio',
        'inspecciones.hora_fin',
        'inspecciones.tecnicos_participantes',
        'inspecciones.snapshot_catalogos',
        'clientes.razon_social as cliente_razon_social',
        'proyectos.nombre as sede_nombre',
        'servicios_contratados.tipo_servicio as servicio_tipo',
      ])
      .where('inspecciones.estado', 'in', ESTADOS_VISIBLES_TECNICO)
      .orderBy('inspecciones.fecha_ejecucion', 'desc')
      .orderBy('inspecciones.created_at', 'desc')
      .execute();

    return rows.map((r) => this.mapToDomain(r));
  }

  private formatFecha(val: unknown): string {
    if (!val) return '';
    if (val instanceof Date) {
      return val.toISOString().slice(0, 10);
    }
    const str = String(val);
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      return str.slice(0, 10);
    }
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
    return str;
  }

  private formatHora(val: unknown): string | null {
    if (val === null || val === undefined) return null;
    const str = String(val).trim();
    if (!str) return null;
    const match = str.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/);
    if (match) {
      return `${match[1]}:${match[2]}`;
    }
    return str;
  }

  private mapToDomain(row: any): Inspeccion {
    const snapshotCatalogos =
      typeof row.snapshot_catalogos === 'string'
        ? JSON.parse(row.snapshot_catalogos)
        : (row.snapshot_catalogos ?? {});

    const tecnicos =
      typeof row.tecnicos_participantes === 'string'
        ? JSON.parse(row.tecnicos_participantes)
        : (row.tecnicos_participantes ?? []);

    return new Inspeccion({
      id: row.id,
      servicioId: row.servicio_id,
      visitaId: row.visita_id ?? null,
      codigoInspeccion: row.codigo_inspeccion,
      estado: row.estado as EstadoInspeccion,
      versionSync: row.version_sync,
      fechaEjecucion: this.formatFecha(row.fecha_ejecucion),
      horaInicio: this.formatHora(row.hora_inicio),
      horaFin: this.formatHora(row.hora_fin),
      tecnicosParticipantes: tecnicos,
      snapshotCatalogos,
      clienteRazonSocial: row.cliente_razon_social ?? undefined,
      sedeNombre: row.sede_nombre ?? undefined,
      servicioTipo: row.servicio_tipo ?? undefined,
    });
  }
}
