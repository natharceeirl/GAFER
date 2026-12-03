import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { ARCHIVO_ALMACENADO, ArchivoAlmacenadoPort } from '../../shared/ports/archivo-almacenado.port';
import { INSPECCION_EVIDENCIA_PORT, InspeccionEvidenciaPort } from '../domain/ports/inspeccion-evidencia.port';
import { AutorizarEvidenciaUseCase } from './autorizar-evidencia.usecase';

export interface EvidenciaConfirmada {
  key: string;
  estado: 'RECIBIDA';
  /** `false` si la sincronización todavía no referencia la evidencia: se asociará a su inspección cuando llegue. */
  registrada: boolean;
}

/**
 * GAF-39 (decisión C15): el teléfono confirma que subió una foto o firma. La palabra del teléfono no basta: el servidor
 * comprueba con un HEAD que el archivo existe en el almacenamiento y recién entonces marca la evidencia como recibida.
 * Idempotente: confirmar dos veces responde lo mismo y conserva la fecha de la primera recepción.
 */
@Injectable()
export class ConfirmarEvidenciaUseCase {
  constructor(
    private readonly autorizar: AutorizarEvidenciaUseCase,
    @Inject(INSPECCION_EVIDENCIA_PORT) private readonly inspecciones: InspeccionEvidenciaPort,
    @Inject(ARCHIVO_ALMACENADO) private readonly archivos: ArchivoAlmacenadoPort,
  ) {}

  async ejecutar(clave: string, usuario?: TokenPayload): Promise<EvidenciaConfirmada> {
    await this.autorizar.paraConfirmar(clave, usuario);
    if (!(await this.archivos.existe(clave))) {
      throw new ConflictException(
        'El archivo aún no está en el almacenamiento: súbalo con la URL firmada (puede pedir otra) y vuelva a confirmar',
      );
    }
    const registrada = await this.inspecciones.marcarRecibida(clave);
    return { key: clave, estado: 'RECIBIDA', registrada };
  }
}
