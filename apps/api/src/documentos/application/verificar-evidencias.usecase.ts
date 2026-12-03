import { Inject, Injectable, Logger } from '@nestjs/common';
import { EvidenciaDocumento } from '@gafer/contracts';
import { ARCHIVO_ALMACENADO, ArchivoAlmacenadoPort } from '../../shared/ports/archivo-almacenado.port';
import { EVIDENCIAS_INSPECCION, EvidenciasInspeccionPort } from '../domain/ports/evidencias-inspeccion.port';

/**
 * GAF-39 (decisión C15): fotos y firmas de una inspección con su estado de llegada. La sincronización puede referenciar
 * una evidencia antes de que su archivo exista; queda PENDIENTE hasta que el servidor comprueba (HEAD en el
 * almacenamiento) que el archivo está. Entonces se guarda la fecha y ya no se vuelve a consultar. Si el almacenamiento
 * no responde, la evidencia sigue pendiente: nunca se da por llegado un archivo que no se pudo comprobar.
 */
@Injectable()
export class VerificarEvidenciasUseCase {
  private readonly logger = new Logger(VerificarEvidenciasUseCase.name);

  constructor(
    @Inject(EVIDENCIAS_INSPECCION) private readonly evidencias: EvidenciasInspeccionPort,
    @Inject(ARCHIVO_ALMACENADO) private readonly archivos: ArchivoAlmacenadoPort,
  ) {}

  async ejecutar(inspeccionId: string): Promise<EvidenciaDocumento[]> {
    const registradas = await this.evidencias.listar(inspeccionId);
    const llegadas: string[] = [];
    for (const evidencia of registradas) {
      if (evidencia.recibidaEn !== null) continue;
      try {
        if (await this.archivos.existe(evidencia.storageKey)) llegadas.push(evidencia.id);
      } catch (error) {
        this.logger.warn(`No se pudo comprobar la evidencia ${evidencia.storageKey}: sigue pendiente (${(error as Error).message})`);
      }
    }
    const fecha = llegadas.length ? await this.evidencias.marcarRecibidas(llegadas) : null;
    return registradas.map((e) => {
      const recibidaEn = e.recibidaEn ?? (llegadas.includes(e.id) ? fecha : null);
      return {
        id: e.id,
        tipo: e.tipo,
        storageKey: e.storageKey,
        capturadaEn: e.capturadaEn,
        estado: recibidaEn ? 'RECIBIDA' : 'PENDIENTE',
        recibidaEn,
      };
    });
  }

  /** Las que siguen pendientes después de comprobarlas. */
  async pendientes(inspeccionId: string): Promise<EvidenciaDocumento[]> {
    return (await this.ejecutar(inspeccionId)).filter((e) => e.estado === 'PENDIENTE');
  }
}
