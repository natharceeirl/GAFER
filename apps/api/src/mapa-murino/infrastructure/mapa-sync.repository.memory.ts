import type { CargoPersonal, EstadoMapaSync } from '@gafer/contracts';
import { AtencionEnSede, ContextoInspeccionMapa, EstacionRegistradaPlano, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';
import { MapaRepositoryMemory } from './mapa.repository.memory';

/** Repositorio en memoria para pruebas unitarias del puente sync → mapa. Lee las estaciones del repositorio del mapa. */
export class MapaSyncRepositoryMemory implements MapaSyncRepository {
  private readonly contextos = new Map<string, ContextoInspeccionMapa>();
  private readonly estados = new Map<string, EstadoMapaSync>();
  private readonly personal = new Map<string, CargoPersonal>();
  private readonly atenciones: { inspeccionId: string; titularId: string | null }[] = [];
  private readonly participantes = new Map<string, string[]>();

  constructor(private readonly mapa: MapaRepositoryMemory) {}

  sembrarInspeccion(inspeccionId: string, contexto: ContextoInspeccionMapa): void {
    this.contextos.set(inspeccionId, { ...contexto });
  }

  sembrarParticipantes(inspeccionId: string, personalIds: string[]): void {
    this.participantes.set(inspeccionId, [...personalIds]);
  }

  async participaEnInspeccion(inspeccionId: string, personalId: string): Promise<boolean> {
    return (this.participantes.get(inspeccionId) ?? []).includes(personalId);
  }

  sembrarPersonal(personalId: string, cargo: CargoPersonal): void {
    this.personal.set(personalId, cargo);
  }

  async cargosDePersonal(personalIds: readonly string[]): Promise<Map<string, CargoPersonal>> {
    return new Map(personalIds.flatMap((id) => (this.personal.has(id) ? [[id, this.personal.get(id)!] as const] : [])));
  }

  async contextoDeInspeccion(inspeccionId: string): Promise<ContextoInspeccionMapa | null> {
    const c = this.contextos.get(inspeccionId);
    return c ? { ...c } : null;
  }

  async vincularAtencionEnSede(inspeccionId: string, { titularId, fecha }: AtencionEnSede): Promise<ContextoInspeccionMapa | null> {
    const c = this.contextos.get(inspeccionId);
    if (!c) return null;
    if (c.visitaId || !c.sinVisitaProgramada) return { ...c };
    const visitaId = `atencion-${inspeccionId}`;
    this.mapa.sembrarVisita({ id: visitaId, proyectoId: c.proyectoId, fecha: fecha ?? '2026-03-15', hora: '08:00', estadoCampo: 'EN_CURSO', tecnicoTitularId: titularId });
    this.atenciones.push({ inspeccionId, titularId });
    const vinculado = { proyectoId: c.proyectoId, visitaId };
    this.contextos.set(inspeccionId, vinculado);
    return { ...vinculado };
  }

  /** Visitas de atención en sede creadas, en orden. */
  atencionesCreadas(): { inspeccionId: string; titularId: string | null }[] {
    return this.atenciones.map((a) => ({ ...a }));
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
