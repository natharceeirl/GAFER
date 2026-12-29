import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Kysely, sql, Transaction } from 'kysely';
import { ReporteRoedoresSchema, type ReporteRoedores } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { ObtenerDatosReporteRoedoresUseCase } from '../../../mapa-murino/application/obtener-datos-reporte-roedores.usecase';
import type { ActorDocumento } from '../../domain/documento';
import { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';
import { cumplimientoDelPrograma } from '../../domain/reporte-roedores-programa';
import { InformeDeLaVisita, ReporteRoedoresOrigenPort, ReporteRoedoresRepository } from '../../domain/ports/reporte-roedores.port';

/**
 * Datos congelados del reporte: la versión 1 en `reportes_roedores` (migración 019) y cada regeneración en
 * `reportes_roedores_versiones` (036). La base impide modificar o borrar cualquiera de ellas.
 */
@Injectable()
export class KyselyReporteRoedoresRepository implements ReporteRoedoresRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async buscarVigenteDeLaVisita(visitaId: string, contexto: ContextoTransaccional): Promise<string | null> {
    const trx = contexto as Transaction<GaferDatabase>;
    await trx.selectFrom('visitas').select('id').where('id', '=', visitaId).forNoKeyUpdate().executeTakeFirst();
    const fila = await trx
      .selectFrom('reportes_roedores as r')
      .innerJoin('documentos as d', 'd.id', 'r.documento_id')
      .select('d.id')
      .where('r.visita_id', '=', visitaId)
      .where('d.estado', '!=', 'ANULADO')
      .orderBy('d.created_at', 'desc')
      .orderBy('d.id', 'desc')
      .limit(1)
      .executeTakeFirst();
    return fila?.id ?? null;
  }

  async guardar(documentoId: string, reporte: ReporteRoedores, contexto?: ContextoTransaccional): Promise<void> {
    const ejecutor = (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
    await ejecutor
      .insertInto('reportes_roedores')
      .values({ documento_id: documentoId, proyecto_id: reporte.proyectoId, visita_id: reporte.visitaId, datos: JSON.stringify(reporte) })
      .execute();
  }

  /**
   * La versión siguiente se calcula con la fila del documento bloqueada por quien llama (misma transacción), así que dos
   * regeneraciones simultáneas no chocan; si chocaran, la clave primaria rechaza la segunda.
   */
  async guardarVersion(documentoId: string, reporte: ReporteRoedores, actor: ActorDocumento, contexto?: ContextoTransaccional): Promise<number> {
    const ejecutor = (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
    const { ultima } = await ejecutor
      .selectFrom('reportes_roedores_versiones')
      .select((eb) => eb.fn.max<number | null>('version').as('ultima'))
      .where('documento_id', '=', documentoId)
      .executeTakeFirstOrThrow();
    const version = (ultima ?? 1) + 1;
    await ejecutor
      .insertInto('reportes_roedores_versiones')
      .values({
        documento_id: documentoId,
        version,
        datos: JSON.stringify(reporte),
        // El actor se vincula solo si existe en personal (como en la auditoría); su usuario queda siempre.
        actor_id: actor.id ? sql<string>`(SELECT id FROM personal WHERE id::text = ${actor.id})` : null,
        actor_usuario: actor.usuario,
      })
      .execute();
    return version;
  }

  /**
   * La versión vigente: la última regeneración o, si no hubo, la de la creación. Valida el JSON guardado: un dato
   * corrupto falla la generación del PDF en vez de emitir un reporte equivocado.
   */
  async buscar(documentoId: string): Promise<ReporteRoedores | null> {
    const regenerada = await this.db
      .selectFrom('reportes_roedores_versiones')
      .select('datos')
      .where('documento_id', '=', documentoId)
      .orderBy('version', 'desc')
      .limit(1)
      .executeTakeFirst();
    const fila =
      regenerada ?? (await this.db.selectFrom('reportes_roedores').select('datos').where('documento_id', '=', documentoId).executeTakeFirst());
    if (!fila) return null;
    const crudo = typeof fila.datos === 'string' ? JSON.parse(fila.datos) : fila.datos;
    return ReporteRoedoresSchema.parse(crudo);
  }
}

/** Inspección ejecutada: cerrada, en revisión o aprobada (igual que el panel de estadísticas). */
const ESTADOS_EJECUTADA = ['CERRADO', 'ENVIADO_A_REVISION', 'APROBADO'] as const;

/**
 * Inspección de la visita del reporte: la que tiene el acta DRT sincronizada y, si ninguna la tiene, la más reciente.
 * `null` si la visita no tiene inspección.
 */
export async function inspeccionDeLaVisita(db: Kysely<GaferDatabase>, visitaId: string): Promise<string | null> {
  const fila = await db
    .selectFrom('inspecciones as i')
    .select('i.id')
    .where('i.visita_id', '=', visitaId)
    .orderBy(
      sql`EXISTS (SELECT 1 FROM inspecciones_auditoria a WHERE a.inspeccion_id = i.id AND a.accion = 'REGISTRO_SERVICIO_DRT')`,
      'desc',
    )
    .orderBy('i.created_at', 'desc')
    .orderBy('i.id', 'desc')
    .executeTakeFirst();
  return fila?.id ?? null;
}

/**
 * Informe (INFORME no anulado, el más reciente) de la inspección. De él salen las secciones de texto del reporte de
 * roedores con sus correcciones (spec §4).
 */
export async function informeDeLaInspeccion(db: Kysely<GaferDatabase>, inspeccionId: string): Promise<InformeDeLaVisita | null> {
  const fila = await db
    .selectFrom('documentos')
    .select(['id', 'codigo', 'estado'])
    .where('inspeccion_id', '=', inspeccionId)
    .where('tipo', '=', 'INFORME')
    .where('estado', '!=', 'ANULADO')
    .orderBy('created_at', 'desc')
    .executeTakeFirst();
  return fila ? { id: fila.id, codigo: fila.codigo, estado: fila.estado } : null;
}

/** Inspección del reporte: la congelada al crearlo o, en los reportes anteriores a ese dato, la buscada por la visita. */
export async function inspeccionDelReporte(db: Kysely<GaferDatabase>, reporte: Pick<ReporteRoedores, 'inspeccionId' | 'visitaId'>): Promise<string | null> {
  return reporte.inspeccionId !== undefined ? reporte.inspeccionId : inspeccionDeLaVisita(db, reporte.visitaId);
}

/**
 * El mapa murino arma los datos (mismo cálculo que la web); de aquí salen además el cliente del proyecto, la inspección
 * de la visita y el cumplimiento del programa (§10.2): las visitas programadas del servicio contratado de la visita.
 */
@Injectable()
export class MapaMurinoReporteRoedoresOrigen implements ReporteRoedoresOrigenPort {
  constructor(
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    private readonly mapa: ObtenerDatosReporteRoedoresUseCase,
  ) {}

  async armar(proyectoId: string, visitaId?: string): Promise<{ clienteId: string; reporte: ReporteRoedores }> {
    const proyecto = await this.db.selectFrom('proyectos').select('cliente_id').where('id', '=', proyectoId).executeTakeFirst();
    if (!proyecto) throw new NotFoundException(`Proyecto ${proyectoId} no encontrado`);
    const reporte = await this.mapa.ejecutar(proyectoId, visitaId);
    const [inspeccionId, programadas] = await Promise.all([
      inspeccionDeLaVisita(this.db, reporte.visitaId),
      this.visitasDelContrato(reporte.visitaId),
    ]);
    return {
      clienteId: proyecto.cliente_id,
      reporte: {
        ...reporte,
        inspeccionId,
        ...(reporte.estadisticas
          ? {
              estadisticas: {
                ...reporte.estadisticas,
                cumplimiento: cumplimientoDelPrograma(programadas, { id: reporte.visitaId, fecha: reporte.fechaVisita }),
              },
            }
          : {}),
      },
    };
  }

  async informeDeLaVisita(reporte: ReporteRoedores): Promise<InformeDeLaVisita | null> {
    const inspeccionId = await inspeccionDelReporte(this.db, reporte);
    return inspeccionId ? informeDeLaInspeccion(this.db, inspeccionId) : null;
  }

  /** Visitas programadas del servicio contratado de la visita, con si se ejecutaron (inspección cerrada vinculada). */
  private async visitasDelContrato(visitaId: string) {
    const filas = await this.db
      .selectFrom('visitas as v')
      .select([
        'v.id',
        sql<string>`to_char(v.fecha, 'YYYY-MM-DD')`.as('fecha'),
        sql<boolean>`EXISTS (SELECT 1 FROM inspecciones i WHERE i.visita_id = v.id AND i.estado IN (${sql.join(ESTADOS_EJECUTADA.map((e) => sql.lit(e)))}))`.as('ejecutada'),
      ])
      .where('v.servicio_id', '=', (eb) => eb.selectFrom('visitas').select('servicio_id').where('id', '=', visitaId))
      .execute();
    return filas.map((f) => ({ id: f.id, fecha: f.fecha, ejecutada: f.ejecutada === true }));
  }
}
