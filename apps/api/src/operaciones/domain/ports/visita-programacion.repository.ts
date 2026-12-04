import { TecnicoProgramable, VisitaProgramacion, VisitasFiltro, VisitasPagina } from '@gafer/contracts';
import { ServicioProgramable, TecnicoCandidato } from '../visita-programada';

export const VISITA_PROGRAMACION_REPOSITORY = Symbol('VISITA_PROGRAMACION_REPOSITORY');

export interface NuevaVisita {
  servicioId: string;
  proyectoId: string;
  clienteId: string;
  fecha: string;
  hora: string;
  tecnicoTitularId: string | null;
  observaciones: string;
}

export interface CambiosVisita {
  fecha?: string;
  hora?: string;
  tecnicoTitularId?: string | null;
  observaciones?: string;
}

/** Resultado de un cambio que se decide bajo bloqueo: la visita pudo iniciarse o borrarse entre la lectura y el cambio. */
export type ResultadoCambioVisita<T> = { tipo: 'OK'; valor: T } | { tipo: 'NO_EXISTE' } | { tipo: 'NO_EDITABLE' };

export interface VisitaProgramacionRepository {
  buscarServicio(servicioId: string): Promise<ServicioProgramable | null>;
  buscarTecnico(id: string): Promise<TecnicoCandidato | null>;
  listarTecnicosActivos(): Promise<TecnicoProgramable[]>;
  crear(visita: NuevaVisita): Promise<VisitaProgramacion>;
  buscarPorId(id: string): Promise<VisitaProgramacion | null>;
  listar(filtro: VisitasFiltro): Promise<VisitasPagina>;
  /** Aplica el cambio solo si la visita sigue sin inspección ni registro de campo, bloqueándola mientras decide. */
  actualizarSiEditable(id: string, cambios: CambiosVisita): Promise<ResultadoCambioVisita<VisitaProgramacion>>;
  /** Elimina la visita solo si sigue sin inspección ni registro de campo, bloqueándola mientras decide. */
  eliminarSiEditable(id: string): Promise<ResultadoCambioVisita<null>>;
}
