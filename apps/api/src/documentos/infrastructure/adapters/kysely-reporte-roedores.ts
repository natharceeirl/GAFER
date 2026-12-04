import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Kysely, Transaction } from 'kysely';
import { ReporteRoedoresSchema, type ReporteRoedores } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { ObtenerDatosReporteRoedoresUseCase } from '../../../mapa-murino/application/obtener-datos-reporte-roedores.usecase';
import { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';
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

/** El mapa murino arma los datos (mismo cálculo que la web); de aquí sale además el cliente del proyecto. */
@Injectable()
export class MapaMurinoReporteRoedoresOrigen implements ReporteRoedoresOrigenPort {
  constructor(
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    private readonly mapa: ObtenerDatosReporteRoedoresUseCase,
  ) {}

  async armar(proyectoId: string, visitaId?: string): Promise<{ clienteId: string; reporte: ReporteRoedores }> {
    const proyecto = await this.db.selectFrom('proyectos').select('cliente_id').where('id', '=', proyectoId).executeTakeFirst();
    if (!proyecto) throw new NotFoundException(`Proyecto ${proyectoId} no encontrado`);
    return { clienteId: proyecto.cliente_id, reporte: await this.mapa.ejecutar(proyectoId, visitaId) };
  }
}
