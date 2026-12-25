import { Injectable } from '@nestjs/common';
import { codigoAsignado, Documento } from '../domain/documento';
import {
  DocumentoDetalleLectura,
  DocumentoRepository,
  DocumentoResumenLectura,
  FiltroDocumentos,
  ObservacionVigenteLectura,
  TransicionLectura,
  VersionPdfAlmacenada,
  VersionPdfLectura,
} from '../domain/ports/documento.repository';

/** Solo para pruebas unitarias. La aplicación usa `KyselyDocumentoRepository`. */
@Injectable()
export class DocumentoRepositoryMemory implements DocumentoRepository {
  private readonly store = new Map<string, Documento>();
  private readonly historial = new Map<string, TransicionLectura[]>();
  private readonly versiones = new Map<string, Array<VersionPdfLectura & { storageKey: string }>>();

  async guardar(documento: Documento): Promise<void> {
    this.store.set(documento.id, documento);
    const archivadas = this.versiones.get(documento.id) ?? [];
    for (const v of documento.vaciarVersionesPdfPendientes()) {
      const aprobacion = [...(this.historial.get(documento.id) ?? [])].reverse().find((t) => t.estadoNuevo === 'APROBADO');
      archivadas.push({
        version: v.version,
        storageKey: v.storageKey,
        sha256: v.sha256,
        generadoAt: v.generadoAt?.toISOString() ?? null,
        aprobadoPor: aprobacion ? { usuario: aprobacion.actorUsuario, rol: aprobacion.actorRol } : null,
        reemplazadoPor: { usuario: v.reemplazadoPor.usuario, rol: v.reemplazadoPor.rol },
        motivo: v.motivo,
        reemplazadoAt: v.fecha.toISOString(),
      });
    }
    this.versiones.set(documento.id, archivadas);
    const lista = this.historial.get(documento.id) ?? [];
    for (const t of documento.vaciarTransicionesPendientes()) {
      lista.push({
        estadoAnterior: t.estadoAnterior,
        estadoNuevo: t.estadoNuevo,
        actorId: t.actor.id,
        actorUsuario: t.actor.usuario,
        actorRol: t.actor.rol,
        motivo: t.motivo,
        fecha: t.fecha.toISOString(),
      });
    }
    this.historial.set(documento.id, lista);
  }

  async buscarPorId(id: string): Promise<Documento | null> {
    return this.store.get(id) ?? null;
  }

  async buscarPorInspeccion(inspeccionId: string): Promise<Documento | null> {
    return [...this.store.values()].find((d) => d.inspeccionId === inspeccionId) ?? null;
  }

  async listar(filtro: FiltroDocumentos): Promise<DocumentoResumenLectura[]> {
    return [...this.store.values()]
      .filter((d) => (!filtro.estado || d.getEstado() === filtro.estado) && (!filtro.tipo || d.tipo === filtro.tipo))
      .filter((d) => !filtro.clienteId || d.clienteId === filtro.clienteId)
      .map((d) => this.resumen(d));
  }

  async obtenerDetalle(id: string): Promise<DocumentoDetalleLectura | null> {
    const doc = this.store.get(id);
    if (!doc) return null;
    const pdf = doc.getPdf();
    return {
      ...this.resumen(doc),
      transiciones: [...(this.historial.get(id) ?? [])],
      pdf: {
        estado: pdf.estado,
        generadoAt: pdf.generadoAt?.toISOString() ?? null,
        error: pdf.error,
        sha256: pdf.sha256,
        version: doc.getVersionPdf(),
      },
      versionesPdf: (this.versiones.get(id) ?? []).map(({ storageKey: _clave, ...v }) => v),
    };
  }

  async buscarVersionPdf(documentoId: string, version: number): Promise<VersionPdfAlmacenada | null> {
    const doc = this.store.get(documentoId);
    const v = (this.versiones.get(documentoId) ?? []).find((x) => x.version === version);
    return doc && v ? { version, codigo: codigoAsignado(doc.codigo, documentoId), storageKey: v.storageKey, sha256: v.sha256 } : null;
  }

  async observacionesVigentes(inspeccionIds: string[]): Promise<ObservacionVigenteLectura[]> {
    return [...this.store.values()]
      .filter((d) => d.inspeccionId !== null && inspeccionIds.includes(d.inspeccionId) && d.getEstado() === 'OBSERVADO')
      .flatMap((d) => {
        const ultima = [...(this.historial.get(d.id) ?? [])].reverse().find((t) => t.estadoNuevo === 'OBSERVADO');
        if (!ultima) return [];
        return [
          {
            inspeccionId: d.inspeccionId as string,
            documentoId: d.id,
            documentoCodigo: d.codigo,
            motivo: ultima.motivo ?? '',
            actorUsuario: ultima.actorUsuario,
            actorRol: ultima.actorRol,
            fecha: ultima.fecha,
          },
        ];
      });
  }

  private resumen(d: Documento): DocumentoResumenLectura {
    return {
      id: d.id,
      codigo: d.codigo,
      clienteId: d.clienteId,
      cliente: d.clienteId,
      proyecto: null,
      inspeccionId: d.inspeccionId,
      tipo: d.tipo,
      numeroCorrelativo: d.numeroCorrelativo,
      estado: d.getEstado(),
      fecha: (d.fecha ?? new Date()).toISOString().slice(0, 10),
      pdfEstado: d.getPdf().estado,
    };
  }
}
