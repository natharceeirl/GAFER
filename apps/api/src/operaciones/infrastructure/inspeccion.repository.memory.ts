import { Injectable } from '@nestjs/common';
import { Inspeccion } from '../domain/inspeccion';
import { AsignacionVisita, InspeccionRepository } from '../domain/ports/inspeccion.repository';
import type { HorarioServicio } from '../domain/registro-servicio';

@Injectable()
export class InspeccionRepositoryMemory implements InspeccionRepository {
  private readonly store = new Map<string, Inspeccion>();
  /** visitaId -> servicioId de las visitas programadas conocidas (solo pruebas). */
  readonly visitas = new Map<string, string>();
  /** visitaId -> técnico titular (sin entrada: la visita no tiene titular). */
  readonly titulares = new Map<string, string>();
  /** visitaId -> origen (sin entrada: PROGRAMADA). */
  readonly origenes = new Map<string, AsignacionVisita['origen']>();
  /** Servicios dados de baja (los demás están activos). */
  readonly serviciosInactivos = new Set<string>();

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

  async buscarPorVisita(servicioId: string, visitaId: string): Promise<Inspeccion | null> {
    const deVisita = [...this.store.values()].filter((i) => i.servicioId === servicioId && i.visitaId === visitaId);
    return deVisita[deVisita.length - 1] ?? null;
  }

  async vincularVisita(inspeccionId: string, visitaId: string): Promise<void> {
    const inspeccion = this.store.get(inspeccionId);
    if (inspeccion && inspeccion.getEstado() === 'BORRADOR' && !inspeccion.visitaId) inspeccion.vincularVisita(visitaId);
  }

  async visitaEsDelServicio(visitaId: string, servicioId: string): Promise<boolean> {
    return this.visitas.get(visitaId) === servicioId;
  }

  async asignacionDeVisita(visitaId: string): Promise<AsignacionVisita | null> {
    if (!this.visitas.has(visitaId)) return null;
    return { titularId: this.titulares.get(visitaId) ?? null, origen: this.origenes.get(visitaId) ?? 'PROGRAMADA' };
  }

  async servicioActivo(servicioId: string): Promise<boolean> {
    return !this.serviciosInactivos.has(servicioId);
  }

  async agregarParticipante(inspeccionId: string, tecnico: { id: string; nombre: string }): Promise<void> {
    const inspeccion = this.store.get(inspeccionId);
    if (inspeccion?.esEditable()) inspeccion.agregarParticipante(tecnico);
  }

  async listarPorTecnico(tecnicoId: string): Promise<Inspeccion[]> {
    const res: Inspeccion[] = [];
    for (const inspeccion of this.store.values()) {
      if (!['CERRADO', 'OBSERVADO'].includes(inspeccion.getEstado())) {
        continue;
      }
      const participa = inspeccion.tecnicosParticipantes.some((t) => t.id === tecnicoId);
      if (participa) {
        res.push(inspeccion);
      }
    }
    return res;
  }

  async registrarHorario(inspeccionId: string, horario: HorarioServicio, opciones: { soloSiVacio: boolean }): Promise<void> {
    this.store.get(inspeccionId)?.registrarHorario(horario, opciones.soloSiVacio);
  }

  async listarTodas(): Promise<Inspeccion[]> {
    return Array.from(this.store.values()).filter((i) => ['CERRADO', 'OBSERVADO'].includes(i.getEstado()));
  }
}
