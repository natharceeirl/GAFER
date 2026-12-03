import type { ReporteRoedores } from '@gafer/contracts';
import { ReporteRoedoresRepository } from '../domain/ports/reporte-roedores.port';

/** Para pruebas unitarias: guarda una copia, así un cambio posterior del objeto original no altera lo congelado. */
export class ReporteRoedoresRepositoryMemory implements ReporteRoedoresRepository {
  private readonly reportes = new Map<string, ReporteRoedores>();

  async guardar(documentoId: string, reporte: ReporteRoedores): Promise<void> {
    if (this.reportes.has(documentoId)) throw new Error(`Los datos del reporte ${documentoId} ya están congelados`);
    this.reportes.set(documentoId, structuredClone(reporte));
  }

  async buscar(documentoId: string): Promise<ReporteRoedores | null> {
    const reporte = this.reportes.get(documentoId);
    return reporte ? structuredClone(reporte) : null;
  }
}
