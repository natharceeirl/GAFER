import { EvidenciaRegistrada, EvidenciasInspeccionPort } from '../domain/ports/evidencias-inspeccion.port';

/** Para pruebas unitarias: evidencias fijas por inspección. */
export class EvidenciasInspeccionMemory implements EvidenciasInspeccionPort {
  private readonly porInspeccion = new Map<string, EvidenciaRegistrada[]>();
  ahora = '2026-12-01T15:00:00.000Z';

  agregar(inspeccionId: string, evidencia: Omit<EvidenciaRegistrada, 'recibidaEn'> & { recibidaEn?: string | null }): void {
    const lista = this.porInspeccion.get(inspeccionId) ?? [];
    lista.push({ recibidaEn: null, ...evidencia });
    this.porInspeccion.set(inspeccionId, lista);
  }

  async listar(inspeccionId: string): Promise<EvidenciaRegistrada[]> {
    return (this.porInspeccion.get(inspeccionId) ?? []).map((e) => ({ ...e }));
  }

  async marcarRecibidas(ids: string[]): Promise<string> {
    for (const lista of this.porInspeccion.values()) {
      for (const e of lista) if (ids.includes(e.id) && e.recibidaEn === null) e.recibidaEn = this.ahora;
    }
    return this.ahora;
  }
}
