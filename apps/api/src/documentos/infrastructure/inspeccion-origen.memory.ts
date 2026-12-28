import { ConflictException } from '@nestjs/common';
import { CierreWeb, InspeccionOrigen, InspeccionOrigenPort, mensajeInspeccionNoCerrable, mensajeInspeccionNoDevolvible } from '../domain/ports/inspeccion-origen.port';

/** Para pruebas unitarias: inspecciones fijas. */
export class InspeccionOrigenMemory implements InspeccionOrigenPort {
  private readonly inspecciones = new Map<string, InspeccionOrigen>();

  agregar(inspeccion: InspeccionOrigen): void {
    this.inspecciones.set(inspeccion.id, inspeccion);
  }

  async buscar(inspeccionId: string): Promise<InspeccionOrigen | null> {
    const inspeccion = this.inspecciones.get(inspeccionId);
    return inspeccion ? { ...inspeccion } : null;
  }

  async devolverParaCorreccion(inspeccionId: string): Promise<void> {
    const inspeccion = this.inspecciones.get(inspeccionId);
    if (inspeccion?.estado !== 'CERRADO') throw new ConflictException(mensajeInspeccionNoDevolvible(inspeccionId));
    this.inspecciones.set(inspeccionId, { ...inspeccion, estado: 'OBSERVADO' });
  }

  /** Cierres hechos desde la web, en orden, como la bitácora de la inspección. */
  readonly cierresWeb: Array<{ inspeccionId: string } & CierreWeb> = [];

  async cerrarTrasCorreccionWeb(inspeccionId: string, cierre: CierreWeb): Promise<void> {
    const inspeccion = this.inspecciones.get(inspeccionId);
    if (inspeccion?.estado !== 'OBSERVADO') throw new ConflictException(mensajeInspeccionNoCerrable(inspeccionId));
    this.inspecciones.set(inspeccionId, { ...inspeccion, estado: 'CERRADO' });
    this.cierresWeb.push({ inspeccionId, ...cierre });
  }
}
