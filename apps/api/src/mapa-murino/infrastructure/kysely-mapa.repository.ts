import { ESTADO_CAMPO_DERIVADO } from '../../operaciones/infrastructure/adapters/estado-campo-visita';
import { Inject, Injectable } from '@nestjs/common';
import { tipoDispositivoDesdeTipoEstacion, tipoEstacionDe } from '@gafer/contracts';
import type { InspeccionRegistrada, TipoDispositivo } from '@gafer/contracts';
import { Kysely, sql } from 'kysely';
import { KYSELY_DATABASE } from '../../database/database.module';
import { GaferDatabase } from '../../database/types';
import { EventoEstacion, LIMITES_MAPA, Punto } from '../domain/mapa';
import {
  MapaRepository,
  PlanoMapa,
  VisitaDelPlanoGuardada,
  VisitaProgramadaMapa,
} from '../domain/ports/mapa.repository';
import { ConflictoMapaError, LimiteMapaExcedidoError } from '../domain/registro-visita';

/** Traduce una violación de las restricciones de la migración 008 a un error de dominio con mensaje claro. */
export function traducirErrorDeBase(error: unknown): unknown {
  const e = error as { code?: string; constraint?: string };
  switch (e?.constraint) {
    case 'planos_limite_por_proyecto':
      return new LimiteMapaExcedidoError(`Una sede admite hasta ${LIMITES_MAPA.planosPorProyecto} planos`);
    case 'mapa_estaciones_limite_por_plano':
      return new LimiteMapaExcedidoError(`Un plano admite hasta ${LIMITES_MAPA.estacionesPorPlano} estaciones (numeradas del 1 al ${LIMITES_MAPA.estacionesPorPlano})`);
    case 'uq_plano_proyecto_nombre':
      // Las versiones de la app hasta la 0.9.0 reconocen este texto para reintentar con otro nombre: no cambiarlo. La web
      // lo muestra con «sede».
      return new ConflictoMapaError('Ya existe un plano con ese nombre en el proyecto');
    case 'planos_pkey':
      return new ConflictoMapaError('Ya existe un plano con ese identificador');
    case 'uq_mapa_estacion_plano_numero':
      return new ConflictoMapaError('El número de estación ya lo usa otra estación del plano');
    case 'mapa_visita_inmutable':
      return new ConflictoMapaError('La visita está en revisión: su mapa no se puede modificar');
    case 'mapa_visita_mismo_proyecto':
      return new ConflictoMapaError('La visita y el plano no son de la misma sede');
    case 'fk_mapa_visita_estacion':
      // Solo ocurre si otra transacción registró el mismo id de estación en otro plano entre la verificación y el alta.
      return new ConflictoMapaError('Una de las estaciones ya pertenece a otro plano');
    default:
      return error;
  }
}

const hhmm = (hora: string) => hora.slice(0, 5);

@Injectable()
export class KyselyMapaRepository implements MapaRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async proyectoExiste(proyectoId: string): Promise<boolean> {
    const fila = await this.db.selectFrom('proyectos').select('id').where('id', '=', proyectoId).executeTakeFirst();
    return fila !== undefined;
  }

  async primeraSedeConEstaciones(): Promise<{ clienteId: string; proyectoId: string } | null> {
    const fila = await this.db
      .selectFrom('proyectos as pr')
      .innerJoin('clientes as c', 'c.id', 'pr.cliente_id')
      .select(['pr.id as proyectoId', 'c.id as clienteId'])
      .where((eb) =>
        eb.exists(
          eb
            .selectFrom('planos as p')
            .innerJoin('mapa_estaciones as e', 'e.plano_id', 'p.id')
            .select(sql`1`.as('uno'))
            .whereRef('p.proyecto_id', '=', 'pr.id'),
        ),
      )
      // El mismo orden con que Mantenimiento lista clientes y sedes.
      .orderBy('c.razon_social', 'asc')
      .orderBy('pr.nombre', 'asc')
      .limit(1)
      .executeTakeFirst();
    return fila ?? null;
  }

  async contarPlanos(proyectoId: string): Promise<number> {
    const fila = await this.db
      .selectFrom('planos')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where('proyecto_id', '=', proyectoId)
      .executeTakeFirstOrThrow();
    return Number(fila.total);
  }

  async crearPlano(plano: PlanoMapa): Promise<void> {
    try {
      await this.db
        .insertInto('planos')
        .values({
          id: plano.id,
          proyecto_id: plano.proyectoId,
          nombre: plano.nombre,
          puntos: JSON.stringify(plano.puntos),
          cerrado: plano.cerrado,
        })
        .execute();
    } catch (error) {
      throw traducirErrorDeBase(error);
    }
  }

  async buscarPlano(planoId: string): Promise<PlanoMapa | null> {
    const fila = await this.db.selectFrom('planos').selectAll().where('id', '=', planoId).executeTakeFirst();
    return fila ? this.aPlano(fila) : null;
  }

  async listarPlanos(proyectoId: string): Promise<PlanoMapa[]> {
    const filas = await this.db
      .selectFrom('planos')
      .selectAll()
      .where('proyecto_id', '=', proyectoId)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return filas.map((f) => this.aPlano(f));
  }

  async buscarVisita(visitaId: string): Promise<VisitaProgramadaMapa | null> {
    const fila = await this.db
      .selectFrom('visitas')
      .select([
        'id',
        'proyecto_id',
        'estado_campo',
        'tecnico_titular_id',
        sql<string>`to_char(fecha, 'YYYY-MM-DD')`.as('fecha'),
        sql<string>`to_char(hora, 'HH24:MI')`.as('hora'),
      ])
      .where('id', '=', visitaId)
      .executeTakeFirst();
    return fila
      ? {
          id: fila.id,
          proyectoId: fila.proyecto_id,
          fecha: fila.fecha,
          hora: fila.hora,
          estadoCampo: fila.estado_campo,
          tecnicoTitularId: fila.tecnico_titular_id,
        }
      : null;
  }

  async participaEnVisita(visitaId: string, tecnicoId: string): Promise<boolean> {
    const fila = await this.db
      .selectFrom('inspecciones')
      .select('id')
      .where('visita_id', '=', visitaId)
      .where(sql<boolean>`tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', ${tecnicoId}::text))`)
      .limit(1)
      .executeTakeFirst();
    return fila !== undefined;
  }

  async tieneInspeccionCerrada(visitaId: string): Promise<boolean> {
    const fila = await this.db
      .selectFrom('visitas')
      .select(ESTADO_CAMPO_DERIVADO.as('estado'))
      .where('id', '=', visitaId)
      .executeTakeFirst();
    return fila?.estado === 'EN_REVISION';
  }

  async tecnicoPuedeGestionarPlanos(proyectoId: string, tecnicoId: string): Promise<boolean> {
    // "Activo" = `estado = 'ACTIVO'` (sin baja lógica), igual que al listar los servicios de un proyecto en documentos y estadísticas.
    const servicio = await this.db
      .selectFrom('servicios_contratados')
      .select('id')
      .where('proyecto_id', '=', proyectoId)
      .where('estado', '=', 'ACTIVO')
      .limit(1)
      .executeTakeFirst();
    if (servicio !== undefined) return true;
    const fila = await this.db
      .selectFrom('visitas')
      .select('id')
      .where('proyecto_id', '=', proyectoId)
      .where('tecnico_titular_id', '=', tecnicoId)
      .where('estado_campo', '!=', 'EN_REVISION')
      .limit(1)
      .executeTakeFirst();
    return fila !== undefined;
  }

  async historialDelPlano(planoId: string): Promise<VisitaDelPlanoGuardada[]> {
    return this.leerHistorial(this.db, planoId);
  }

  async registrarEnVisita(
    planoId: string,
    visitaId: string,
    decidir: (historial: VisitaDelPlanoGuardada[]) => EventoEstacion[],
  ): Promise<void> {
    try {
      await this.db.transaction().execute(async (trx) => {
        // Serializa las escrituras del plano: dos técnicos no pueden calcular sobre el mismo estado a la vez.
        await trx.selectFrom('planos').select('id').where('id', '=', planoId).forNoKeyUpdate().executeTakeFirstOrThrow();

        const historial = (await this.leerHistorial(trx, planoId)).filter((v) => v.id !== visitaId);
        const eventos = decidir(historial);

        await trx
          .deleteFrom('mapa_visita_estaciones')
          .where('visita_id', '=', visitaId)
          .where('plano_id', '=', planoId)
          .execute();

        await this.verificarEstacionesExistentes(trx, planoId, eventos);

        for (const e of eventos) {
          await trx
            .insertInto('mapa_estaciones')
            .values({
              id: e.estacionId,
              plano_id: planoId,
              numero: e.numero,
              tipo_estacion: e.tipoEstacion,
              tipo_dispositivo: tipoDispositivoDe(e),
            })
            .onConflict((oc) => oc.column('id').doNothing())
            .execute();
        }

        if (eventos.length > 0) {
          await trx
            .insertInto('mapa_visita_estaciones')
            .values(
              eventos.map((e) => ({
                visita_id: visitaId,
                estacion_id: e.estacionId,
                plano_id: planoId,
                pos_x: e.posicion.x,
                pos_y: e.posicion.y,
                instalada: e.instalada,
                reubicada_desde_x: e.reubicadaDesde?.x ?? null,
                reubicada_desde_y: e.reubicadaDesde?.y ?? null,
                inspeccion: e.inspeccion ? JSON.stringify(sinFecha(e.inspeccion)) : null,
                tipo_dispositivo: tipoDispositivoDe(e),
              })),
            )
            .execute();
        }
      });
    } catch (error) {
      throw traducirErrorDeBase(error);
    }
  }

  /**
   * Una estación ya guardada conserva su plano y su número: si el cliente envía otros valores para el mismo id, el alta
   * con ON CONFLICT DO NOTHING los descartaría en silencio (o fallaría la clave foránea si es de otro plano). El tipo
   * puede cambiar (GAF-102): se guarda en cada visita y `mapa_estaciones` conserva el tipo con que se registró.
   */
  private async verificarEstacionesExistentes(ex: Kysely<GaferDatabase>, planoId: string, eventos: EventoEstacion[]): Promise<void> {
    if (eventos.length === 0) return;
    const existentes = await ex
      .selectFrom('mapa_estaciones')
      .select(['id', 'plano_id', 'numero'])
      .where('id', 'in', eventos.map((e) => e.estacionId))
      .execute();
    const porId = new Map(existentes.map((f) => [f.id, f]));
    for (const e of eventos) {
      const guardada = porId.get(e.estacionId);
      if (!guardada) continue;
      if (guardada.plano_id !== planoId) {
        throw new ConflictoMapaError(`La estación ${e.estacionId} ya pertenece a otro plano`);
      }
      if (guardada.numero !== e.numero) {
        throw new ConflictoMapaError(`La estación ${e.estacionId} ya está registrada con el número ${guardada.numero}`);
      }
    }
  }

  private async leerHistorial(ex: Kysely<GaferDatabase>, planoId: string): Promise<VisitaDelPlanoGuardada[]> {
    const filas = await ex
      .selectFrom('mapa_visita_estaciones as mv')
      .innerJoin('mapa_estaciones as me', 'me.id', 'mv.estacion_id')
      .innerJoin('visitas as v', 'v.id', 'mv.visita_id')
      .leftJoin('personal as p', 'p.id', 'v.tecnico_titular_id')
      .select([
        'mv.visita_id',
        'mv.estacion_id',
        'mv.pos_x',
        'mv.pos_y',
        'mv.instalada',
        'mv.reubicada_desde_x',
        'mv.reubicada_desde_y',
        'mv.inspeccion',
        'me.numero',
        // GAF-102: el tipo de la visita; las filas anteriores a 022 no lo tienen y valen el de la estación.
        sql<TipoDispositivo>`coalesce(mv.tipo_dispositivo, me.tipo_dispositivo)`.as('tipo_dispositivo'),
        sql<string>`to_char(v.fecha, 'YYYY-MM-DD')`.as('fecha'),
        sql<string>`to_char(v.hora, 'HH24:MI')`.as('hora'),
        sql<string>`coalesce(p.nombres || ' ' || p.apellidos, '')`.as('tecnico'),
      ])
      .where('mv.plano_id', '=', planoId)
      .orderBy('v.fecha')
      .orderBy('v.hora')
      .orderBy('v.id')
      .orderBy('me.numero')
      .execute();

    const visitas: VisitaDelPlanoGuardada[] = [];
    for (const f of filas) {
      let visita = visitas[visitas.length - 1];
      if (!visita || visita.id !== f.visita_id) {
        visita = { id: f.visita_id, fecha: f.fecha, hora: hhmm(f.hora), tecnico: f.tecnico, eventos: [] };
        visitas.push(visita);
      }
      const inspeccion = f.inspeccion as Omit<InspeccionRegistrada, 'fecha'> | null;
      visita.eventos.push({
        estacionId: f.estacion_id,
        numero: f.numero,
        planoId,
        tipoEstacion: tipoEstacionDe(f.tipo_dispositivo),
        tipoDispositivo: f.tipo_dispositivo,
        posicion: { x: f.pos_x, y: f.pos_y },
        instalada: f.instalada,
        reubicadaDesde:
          f.reubicada_desde_x === null || f.reubicada_desde_y === null ? null : ({ x: f.reubicada_desde_x, y: f.reubicada_desde_y } satisfies Punto),
        inspeccion: inspeccion ? { ...inspeccion, fecha: f.fecha } : null,
      });
    }
    return visitas;
  }

  private aPlano(fila: { id: string; proyecto_id: string; nombre: string; puntos: unknown; cerrado: boolean }): PlanoMapa {
    return {
      id: fila.id,
      proyectoId: fila.proyecto_id,
      nombre: fila.nombre,
      puntos: fila.puntos as Punto[],
      cerrado: fila.cerrado,
    };
  }
}

function tipoDispositivoDe(e: EventoEstacion): TipoDispositivo {
  return e.tipoDispositivo ?? tipoDispositivoDesdeTipoEstacion(e.tipoEstacion);
}

function sinFecha(inspeccion: InspeccionRegistrada): Omit<InspeccionRegistrada, 'fecha'> {
  const { fecha: _fecha, ...resto } = inspeccion;
  return resto;
}
