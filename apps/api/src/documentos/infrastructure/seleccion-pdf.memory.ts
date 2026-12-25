import type { CorreccionRegistrada } from '@gafer/contracts';
import type { AnexoConInsumo } from '../domain/contenido-pdf-inspeccion';
import type { ActorDocumento } from '../domain/documento';
import type {
  AnexosInformePort,
  RegistroSeleccion,
  SeleccionGuardada,
  SeleccionPdfRepository,
} from '../domain/ports/seleccion-pdf.port';
import { SELECCION_POR_DEFECTO } from '../domain/seleccion-pdf';

/** Para pruebas unitarias: selección, anexos y auditoría en memoria. */
export class SeleccionPdfMemory implements SeleccionPdfRepository, AnexosInformePort {
  readonly guardadas = new Map<string, SeleccionGuardada & { actor: ActorDocumento }>();
  readonly eventos: Array<{ documentoId: string } & RegistroSeleccion> = [];
  readonly anexos = new Map<string, AnexoConInsumo[]>();

  async seleccion(documentoId: string): Promise<SeleccionGuardada> {
    const guardada = this.guardadas.get(documentoId);
    return guardada
      ? { seleccion: structuredClone(guardada.seleccion), version: guardada.version }
      : { seleccion: structuredClone(SELECCION_POR_DEFECTO), version: 0 };
  }

  async guardar(documentoId: string, guardada: SeleccionGuardada, actor: ActorDocumento) {
    this.guardadas.set(documentoId, { ...structuredClone(guardada), actor });
  }

  async registrar(documentoId: string, registro: RegistroSeleccion) {
    this.eventos.push({ documentoId, ...registro });
  }

  async historial(documentoId: string): Promise<CorreccionRegistrada[]> {
    return this.eventos
      .filter((e) => e.documentoId === documentoId)
      .flatMap((e) => e.diferencias.map((d) => ({
        campo: d.campo,
        anterior: d.anterior,
        nuevo: d.nuevo,
        actorUsuario: e.actor.usuario,
        actorRol: e.actor.rol,
        fecha: new Date().toISOString(),
        autorizadoPor: e.autorizadoPor ? { usuario: e.autorizadoPor.usuario, rol: e.autorizadoPor.rol } : null,
      })))
      .reverse();
  }

  async anexosDelInforme(documentoId: string): Promise<AnexoConInsumo[]> {
    return structuredClone(this.anexos.get(documentoId) ?? []);
  }
}
