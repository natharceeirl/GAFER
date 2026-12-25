import type { EstadoInspeccion } from '@gafer/contracts';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import type { HorarioServicio } from './registro-servicio';

export type { EstadoInspeccion };

export interface InsumoSnapshotItem {
  insumoId: string;
  nombreHistorico: string;
  principioActivo: string;
  presentacion: string;
  unidadMedida: string;
  registroDigesa: string;
  concentracion: string;
  dosisAplicada: string;
  lote: string;
  cantidadUtilizada: number;
}

export interface InspeccionProps {
  id: string;
  servicioId: string;
  /** Visita programada que atiende la inspección (`null` si se abrió sin visita). */
  visitaId?: string | null;
  codigoInspeccion: string;
  fechaEjecucion: string;
  horaInicio?: string | null;
  horaFin?: string | null;
  tecnicosParticipantes?: Array<{ id: string; nombre: string }>;
  snapshotCatalogos?: Record<string, unknown>;
  versionSync?: number;
  estado?: EstadoInspeccion;
  clienteRazonSocial?: string;
  sedeNombre?: string;
  servicioTipo?: string;
}

export class Inspeccion {
  public readonly id: string;
  public readonly servicioId: string;
  private _visitaId: string | null;
  public readonly codigoInspeccion: string;
  public readonly fechaEjecucion: string;
  private _horaInicio: string | null;
  private _horaFin: string | null;
  public readonly tecnicosParticipantes: Array<{ id: string; nombre: string }>;
  public readonly clienteRazonSocial?: string;
  public readonly sedeNombre?: string;
  public readonly servicioTipo?: string;
  private snapshotCatalogos: Record<string, unknown>;
  private versionSync: number;
  private estado: EstadoInspeccion;

  constructor(props: InspeccionProps);
  constructor(id: string, servicioId: string, codigoInspeccion?: string);
  constructor(propsOrId: InspeccionProps | string, servicioId?: string, codigoInspeccion?: string) {
    if (typeof propsOrId === 'string') {
      this.id = propsOrId;
      this.servicioId = servicioId!;
      this._visitaId = null;
      this.codigoInspeccion = codigoInspeccion || `INSP-${propsOrId.slice(0, 8)}`;
      this.fechaEjecucion = fechaHoyLima();
      this._horaInicio = null;
      this._horaFin = null;
      this.tecnicosParticipantes = [];
      this.snapshotCatalogos = {};
      this.versionSync = 1;
      this.estado = 'BORRADOR';
    } else {
      const props = propsOrId;
      if (!props.servicioId) {
        throw new Error('La inspección debe estar asociada a un servicio contratado');
      }

      if (!props.codigoInspeccion || props.codigoInspeccion.trim().length === 0) {
        throw new Error('El código de inspección es obligatorio (ej. GAFER-2026-KAPPA-001)');
      }

      this.id = props.id;
      this.servicioId = props.servicioId;
      this._visitaId = props.visitaId ?? null;
      this.codigoInspeccion = props.codigoInspeccion.trim();
      this.fechaEjecucion = props.fechaEjecucion;
      this._horaInicio = props.horaInicio ?? null;
      this._horaFin = props.horaFin ?? null;
      this.tecnicosParticipantes = props.tecnicosParticipantes ?? [];
      this.clienteRazonSocial = props.clienteRazonSocial;
      this.sedeNombre = props.sedeNombre;
      this.servicioTipo = props.servicioTipo;
      this.snapshotCatalogos = props.snapshotCatalogos ?? {};
      this.versionSync = props.versionSync ?? 1;
      this.estado = props.estado ?? 'BORRADOR';
    }
  }

  /**
   * ¿Admite trabajo de campo (sincronizar, subir evidencias, sumar técnicos, cerrar)? Un borrador, o una inspección
   * que el Supervisor devolvió al técnico al observar su informe (OBSERVADO, GAF-48) hasta que se vuelva a cerrar.
   */
  esEditable(): boolean {
    return this.estado === 'BORRADOR' || this.estado === 'OBSERVADO';
  }

  cerrar(snapshot?: Record<string, unknown>, tecnicos?: Array<{ id: string; nombre: string }>): void {
    if (!this.esEditable()) {
      throw new Error('La inspección ya está cerrada y bloqueada contra ediciones');
    }

    if (snapshot) {
      this.snapshotCatalogos = Object.freeze({ ...snapshot });
    }

    if (tecnicos && tecnicos.length > 0) {
      this.tecnicosParticipantes.splice(0, this.tecnicosParticipantes.length, ...tecnicos);
    }

    this.estado = 'CERRADO';
    this.versionSync += 1;
  }

  get horaInicio(): string | null {
    return this._horaInicio;
  }

  get horaFin(): string | null {
    return this._horaFin;
  }

  /**
   * Horas de inicio y término registradas en campo (§4). Con `soloSiVacio` no reemplaza una hora ya guardada; una hora
   * `null` nunca borra la guardada.
   */
  registrarHorario(horario: HorarioServicio, soloSiVacio: boolean): void {
    if (horario.horaInicio && (!soloSiVacio || !this._horaInicio)) this._horaInicio = horario.horaInicio;
    if (horario.horaFin && (!soloSiVacio || !this._horaFin)) this._horaFin = horario.horaFin;
  }

  get visitaId(): string | null {
    return this._visitaId;
  }

  /** Vincula la inspección abierta a la visita programada que atiende. Una vez vinculada, no cambia de visita. */
  vincularVisita(visitaId: string): void {
    if (this.estado !== 'BORRADOR') {
      throw new Error('La inspección ya está cerrada: no se puede vincular a una visita');
    }
    if (this._visitaId && this._visitaId !== visitaId) {
      throw new Error('La inspección ya está vinculada a otra visita');
    }
    this._visitaId = visitaId;
  }

  /** ¿El técnico figura entre los participantes de la inspección? */
  participa(tecnicoId: string): boolean {
    return this.tecnicosParticipantes.some((t) => t.id === tecnicoId);
  }

  /**
   * Suma un técnico a la inspección mientras está en borrador (quien la abre o quien se une a ella en campo).
   * Devuelve `false` si ya participaba. Al cerrar, la lista declarada en el cierre la reemplaza.
   */
  agregarParticipante(tecnico: { id: string; nombre: string }): boolean {
    if (!this.esEditable()) {
      throw new Error('La inspección ya está cerrada: no admite nuevos participantes');
    }
    if (this.participa(tecnico.id)) return false;
    this.tecnicosParticipantes.push({ id: tecnico.id, nombre: tecnico.nombre });
    return true;
  }

  getEstado(): EstadoInspeccion {
    return this.estado;
  }

  getSnapshot(): Record<string, unknown> {
    return { ...this.snapshotCatalogos };
  }

  getVersionSync(): number {
    return this.versionSync;
  }
}
