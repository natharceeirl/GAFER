import type { CertificadoSaneamiento } from '@gafer/contracts';
import {
  CertificadoEmitidoLectura,
  CertificadoOrigenPort,
  CertificadoRepository,
  ServicioCertificable,
} from '../domain/ports/certificado.port';
import { DocumentoRepository } from '../domain/ports/documento.repository';

/** Para pruebas unitarias: inspecciones y servicios fijos. */
export class CertificadoOrigenMemory implements CertificadoOrigenPort {
  private readonly porInspeccion = new Map<string, ServicioCertificable>();

  agregar(origen: ServicioCertificable): void {
    this.porInspeccion.set(origen.inspeccion.id, structuredClone(origen));
  }

  async servicioDeInspeccion(inspeccionId: string): Promise<ServicioCertificable | null> {
    const origen = this.porInspeccion.get(inspeccionId);
    return origen ? structuredClone(origen) : null;
  }
}

/**
 * Para pruebas unitarias: guarda una copia de los datos congelados y, como la base (índice único), rechaza un segundo
 * certificado para el mismo informe. El código y el estado salen del repositorio de documentos.
 */
export class CertificadoRepositoryMemory implements CertificadoRepository {
  private readonly datos = new Map<string, CertificadoSaneamiento>();

  constructor(private readonly documentos: DocumentoRepository) {}

  async guardar(documentoId: string, datos: CertificadoSaneamiento): Promise<void> {
    if (this.datos.has(documentoId)) throw new Error(`Los datos del certificado ${documentoId} ya están congelados`);
    if (await this.buscarPorInforme(datos.informeId)) throw new Error(`El informe ${datos.informeId} ya tiene un certificado`);
    this.datos.set(documentoId, structuredClone(datos));
  }

  async buscar(documentoId: string): Promise<CertificadoSaneamiento | null> {
    const datos = this.datos.get(documentoId);
    return datos ? structuredClone(datos) : null;
  }

  async buscarPorInforme(informeId: string): Promise<CertificadoEmitidoLectura | null> {
    for (const [documentoId, datos] of this.datos) {
      if (datos.informeId !== informeId) continue;
      const documento = await this.documentos.buscarPorId(documentoId);
      if (!documento || documento.getEstado() === 'ANULADO') continue;
      return { documentoId, codigo: documento.numeracion().codigo, estado: documento.getEstado(), fechaEmision: datos.fechaEmision, vigenteHasta: datos.vigenteHasta };
    }
    return null;
  }
}
