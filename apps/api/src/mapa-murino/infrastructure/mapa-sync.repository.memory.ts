import type { EstadoMapaSync } from '@gafer/contracts';
import { ContextoInspeccionMapa, EstacionRegistradaPlano, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';
import { MapaRepositoryMemory } from './mapa.repository.memory';

/** Repositorio en memoria para pruebas unitarias del puente sync → mapa. Lee las estaciones del repositorio del mapa. */
export class MapaSyncRepositoryMemory implements MapaSyncRepository {
  private readonly contextos = new Map<string, ContextoInspeccionMapa>();
  private readonly estados = new Map<string, EstadoMapaSync>();

  constructor(private readonly mapa: MapaRepositoryMemory) {}

  sembrarInspeccion(inspeccionId: string, contexto: ContextoInspeccionMapa): void {
    this.contextos.set(inspeccionId, { ...contexto });
  }

  async contextoDeInspeccion(inspeccionId: string): Promise<ContextoInspeccionMapa | null> {
    const c = this.contextos.get(inspeccionId);
    return c ? { ...c } : null;
  }

  async estacionesDelPlano(planoId: string): Promise<EstacionRegistradaPlano[]> {
    return this.mapa.estacionesRegistradas(planoId);
  }

  async guardarEstado(inspeccionId: string, estado: EstadoMapaSync): Promise<void> {
    this.estados.set(inspeccionId, structuredClone(estado));
  }

  async buscarEstado(inspeccionId: string): Promise<EstadoMapaSync | null> {
    const e = this.estados.get(inspeccionId);
    return e ? structuredClone(e) : null;
  }
}
