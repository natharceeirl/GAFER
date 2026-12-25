import { Inject, Injectable, Optional } from '@nestjs/common';
import { Kysely, Transaction, sql } from 'kysely';
import type { CorreccionRegistrada, TipoAnexoInsumo } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { AuditoriaService } from '../../../shared/auditoria/auditoria.service';
import type { ActorDocumento } from '../../domain/documento';
import type { ContextoTransaccional } from '../../domain/ports/numerador-correlativo.port';
import type { RegistroSeleccion, SeleccionGuardada, SeleccionPdfRepository } from '../../domain/ports/seleccion-pdf.port';
import { SELECCION_POR_DEFECTO, type SeleccionPdf } from '../../domain/seleccion-pdf';
import { historialDeDiferencias, jsonDe, registrarDiferencias } from './auditoria-diferencias-documento';

/** Acción de auditoría de cada cambio de los anexos o las fotografías del PDF. */
export const ACCION_SELECCIONAR_CONTENIDO_PDF = 'SELECCIONAR_CONTENIDO_PDF';

type Ejecutor = Kysely<GaferDatabase> | Transaction<GaferDatabase>;

/** Fila de `documentos_seleccion_pdf` como selección del dominio. */
export function seleccionDeFila(fila: { anexos_excluidos: unknown; fotos: unknown } | undefined): SeleccionPdf {
  if (!fila) return { anexosExcluidos: {}, fotos: SELECCION_POR_DEFECTO.fotos };
  const fotos = jsonDe<unknown>(fila.fotos, null);
  return {
    anexosExcluidos: jsonDe<Record<string, TipoAnexoInsumo[]>>(fila.anexos_excluidos, {}),
    fotos: Array.isArray(fotos) ? fotos.filter((id): id is string => typeof id === 'string') : null,
  };
}

@Injectable()
export class KyselySeleccionPdf implements SeleccionPdfRepository {
  constructor(
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    // El worker arma este módulo sin la auditoría: allí no se elige. Sin auditoría, ningún cambio se guarda.
    @Optional() private readonly auditoria?: AuditoriaService,
  ) {}

  private ejecutor(contexto?: ContextoTransaccional): Ejecutor {
    return (contexto as Transaction<GaferDatabase> | undefined) ?? this.db;
  }

  async seleccion(documentoId: string, contexto?: ContextoTransaccional): Promise<SeleccionGuardada> {
    const fila = await this.ejecutor(contexto)
      .selectFrom('documentos_seleccion_pdf')
      .select(['anexos_excluidos', 'fotos', 'version'])
      .where('documento_id', '=', documentoId)
      .executeTakeFirst();
    return { seleccion: seleccionDeFila(fila), version: fila?.version ?? 0 };
  }

  async guardar(documentoId: string, { seleccion, version }: SeleccionGuardada, actor: ActorDocumento, contexto?: ContextoTransaccional) {
    const valores = {
      anexos_excluidos: JSON.stringify(seleccion.anexosExcluidos),
      fotos: seleccion.fotos === null ? null : JSON.stringify(seleccion.fotos),
      version,
      actualizado_por_usuario: actor.usuario.toUpperCase(),
      updated_at: sql<Date>`NOW()`,
    };
    await this.ejecutor(contexto)
      .insertInto('documentos_seleccion_pdf')
      .values({ documento_id: documentoId, ...valores })
      .onConflict((oc) => oc.column('documento_id').doUpdateSet(valores))
      .execute();
  }

  async registrar(documentoId: string, registro: RegistroSeleccion, contexto?: ContextoTransaccional): Promise<void> {
    if (!this.auditoria) throw new Error('Auditoría no disponible: la selección no se puede registrar');
    await registrarDiferencias(this.auditoria, ACCION_SELECCIONAR_CONTENIDO_PDF, documentoId, registro, contexto as Transaction<GaferDatabase> | undefined);
  }

  historial(documentoId: string): Promise<CorreccionRegistrada[]> {
    return historialDeDiferencias(this.db, ACCION_SELECCIONAR_CONTENIDO_PDF, documentoId);
  }
}
