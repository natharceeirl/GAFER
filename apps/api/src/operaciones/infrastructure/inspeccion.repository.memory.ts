import { Injectable } from '@nestjs/common';
import { Inspeccion } from '../domain/inspeccion';
import { InspeccionRepository } from '../domain/ports/inspeccion.repository';

@Injectable()
export class InspeccionRepositoryMemory implements InspeccionRepository {
  private readonly store = new Map<string, Inspeccion>();

  async guardar(inspeccion: Inspeccion): Promise<void> {
    this.store.set(inspeccion.id, inspeccion);
  }

  async buscarPorId(id: string): Promise<Inspeccion | null> {
    return this.store.get(id) ?? null;
  }

  async buscarAbiertaPorServicio(servicioId: string): Promise<Inspeccion | null> {
    for (const inspeccion of this.store.values()) {
      if (inspeccion.servicioId === servicioId && inspeccion.getEstado() === 'BORRADOR') {
        return inspeccion;
      }
    }
    return null;
  }

  async agregarParticipante(inspeccionId: string, tecnico: { id: string; nombre: string }): Promise<void> {
    const inspeccion = this.store.get(inspeccionId);
    if (inspeccion && inspeccion.getEstado() === 'BORRADOR') inspeccion.agregarParticipante(tecnico);
  }

  async listarPorTecnico(tecnicoId: string): Promise<Inspeccion[]> {
    const res: Inspeccion[] = [];
    for (const inspeccion of this.store.values()) {
      if (inspeccion.getEstado() !== 'CERRADO') {
        continue;
      }
      const participa = inspeccion.tecnicosParticipantes.some((t) => t.id === tecnicoId);
      if (participa) {
        res.push(inspeccion);
      }
    }
    return res;
  }

  async listarTodas(): Promise<Inspeccion[]> {
    return Array.from(this.store.values()).filter((i) => i.getEstado() === 'CERRADO');
  }
}
