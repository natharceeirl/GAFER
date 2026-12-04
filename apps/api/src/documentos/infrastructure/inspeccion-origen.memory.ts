import { ConflictException } from '@nestjs/common';
import { InspeccionOrigen, InspeccionOrigenPort, mensajeInspeccionNoDevolvible } from '../domain/ports/inspeccion-origen.port';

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
}
