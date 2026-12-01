import { InspeccionOrigen, InspeccionOrigenPort } from '../domain/ports/inspeccion-origen.port';

/** Para pruebas unitarias: inspecciones fijas. */
export class InspeccionOrigenMemory implements InspeccionOrigenPort {
  private readonly inspecciones = new Map<string, InspeccionOrigen>();

  agregar(inspeccion: InspeccionOrigen): void {
    this.inspecciones.set(inspeccion.id, inspeccion);
  }

  async buscar(inspeccionId: string): Promise<InspeccionOrigen | null> {
    return this.inspecciones.get(inspeccionId) ?? null;
  }
}
