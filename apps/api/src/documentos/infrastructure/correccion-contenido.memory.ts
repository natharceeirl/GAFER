import type { CorreccionRegistrada } from '@gafer/contracts';
import type { BaseContenidoInforme, CatalogoCorreccion } from '../domain/correccion-contenido';
import type { ActorDocumento } from '../domain/documento';
import type {
  AutorizacionCorreccion,
  BaseContenidoInformePort,
  CorreccionContenidoRepository,
  CorreccionesGuardadas,
  DocumentoCorregible,
  RegistroCorrecciones,
} from '../domain/ports/correccion-contenido.port';

/** Para pruebas unitarias: documentos, correcciones y auditoría en memoria. */
export class CorreccionContenidoMemory implements CorreccionContenidoRepository, BaseContenidoInformePort {
  readonly documentos = new Map<string, DocumentoCorregible>();
  readonly guardadas = new Map<string, CorreccionesGuardadas & { actor: ActorDocumento }>();
  readonly eventos: Array<{ documentoId: string } & RegistroCorrecciones> = [];
  readonly bases = new Map<string, BaseContenidoInforme>();
  readonly reaperturas = new Map<string, AutorizacionCorreccion>();
  catalogoVigente: CatalogoCorreccion = { insumos: [], equipos: [], personal: [] };

  async documento(id: string) {
    return this.documentos.get(id) ?? null;
  }

  async correcciones(documentoId: string): Promise<CorreccionesGuardadas> {
    const guardada = this.guardadas.get(documentoId);
    return guardada ? { correcciones: structuredClone(guardada.correcciones), version: guardada.version } : { correcciones: {}, version: 0 };
  }

  async guardar(documentoId: string, guardadas: CorreccionesGuardadas, actor: ActorDocumento) {
    this.guardadas.set(documentoId, { ...structuredClone(guardadas), actor });
  }

  async catalogo() {
    return this.catalogoVigente;
  }

  async reaperturaVigente(documentoId: string) {
    return this.reaperturas.get(documentoId) ?? null;
  }

  async registrar(documentoId: string, registro: RegistroCorrecciones) {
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

  async baseContenido(inspeccionId: string) {
    const base = this.bases.get(inspeccionId);
    if (!base) throw new Error(`Inspección ${inspeccionId} sin contenido en memoria`);
    return structuredClone(base);
  }
}
