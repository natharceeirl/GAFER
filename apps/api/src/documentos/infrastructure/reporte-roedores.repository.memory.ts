import type { ReporteRoedores } from '@gafer/contracts';
import type { DocumentoRepository } from '../domain/ports/documento.repository';
import { ReporteRoedoresRepository } from '../domain/ports/reporte-roedores.port';

/**
 * Para pruebas unitarias: guarda una copia, así un cambio posterior del objeto original no altera lo congelado. Como la
 * base (migraciones 019 y 036), nunca reemplaza un congelado: cada regeneración agrega una versión.
 */
export class ReporteRoedoresRepositoryMemory implements ReporteRoedoresRepository {
  private readonly reportes = new Map<string, ReporteRoedores[]>();

  /** Con los documentos se reconoce qué reportes están anulados; sin ellos, todos cuentan como vigentes. */
  constructor(private readonly documentos?: Pick<DocumentoRepository, 'buscarPorId'>) {}

  async buscarVigenteDeLaVisita(visitaId: string): Promise<string | null> {
    for (const [id, versiones] of [...this.reportes].reverse()) {
      if (versiones[0].visitaId !== visitaId) continue;
      if ((await this.documentos?.buscarPorId(id))?.getEstado() !== 'ANULADO') return id;
    }
    return null;
  }

  async guardar(documentoId: string, reporte: ReporteRoedores): Promise<void> {
    if (this.reportes.has(documentoId)) throw new Error(`Los datos del reporte ${documentoId} ya están congelados`);
    this.reportes.set(documentoId, [structuredClone(reporte)]);
  }

  async guardarVersion(documentoId: string, reporte: ReporteRoedores): Promise<number> {
    const versiones = this.reportes.get(documentoId);
    if (!versiones) throw new Error(`El documento ${documentoId} no tiene datos congelados de un reporte de roedores`);
    versiones.push(structuredClone(reporte));
    return versiones.length;
  }

  async buscar(documentoId: string): Promise<ReporteRoedores | null> {
    const vigente = this.reportes.get(documentoId)?.at(-1);
    return vigente ? structuredClone(vigente) : null;
  }

  /** Todas las versiones congeladas del documento, de la primera a la vigente. */
  versiones(documentoId: string): ReporteRoedores[] {
    return structuredClone(this.reportes.get(documentoId) ?? []);
  }
}
