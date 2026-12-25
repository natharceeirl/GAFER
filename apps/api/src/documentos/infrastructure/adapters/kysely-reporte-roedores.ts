import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Kysely, sql, Transaction } from 'kysely';
import { ReporteRoedoresSchema, type ReporteRoedores } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { ObtenerDatosReporteRoedoresUseCase } from '../../../mapa-murino/application/obtener-datos-reporte-roedores.usecase';
import { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';
import { cumplimientoDelPrograma } from '../../domain/reporte-roedores-programa';
import { ReporteRoedoresOrigenPort, ReporteRoedoresRepository } from '../../domain/ports/reporte-roedores.port';

/** Datos congelados del reporte en `reportes_roedores` (migración 019). La base impide modificarlos o borrarlos. */
@Injectable()
export class KyselyReporteRoedoresRepository implements ReporteRoedoresRepository {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async guardar(documentoId: string, reporte: ReporteRoedores, contexto?: ContextoTransaccional): Promise<void> {
    const ejecutor = (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
    await ejecutor
      .insertInto('reportes_roedores')
      .values({ documento_id: documentoId, proyecto_id: reporte.proyectoId, visita_id: reporte.visitaId, datos: JSON.stringify(reporte) })
      .execute();
  }

  /** Valida el JSON guardado: un dato corrupto falla la generación del PDF en vez de emitir un reporte equivocado. */
  async buscar(documentoId: string): Promise<ReporteRoedores | null> {
    const fila = await this.db.selectFrom('reportes_roedores').select('datos').where('documento_id', '=', documentoId).executeTakeFirst();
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
