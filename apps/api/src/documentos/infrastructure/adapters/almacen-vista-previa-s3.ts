import { Injectable } from '@nestjs/common';
import { S3StorageService } from '../../../shared/infrastructure/storage/s3-storage.service';
import { AlmacenVistaPreviaPort } from '../../domain/ports/vista-previa.port';
import { PREFIJO_VISTAS_PREVIAS, prefijoVistasPreviasDe } from '../../domain/vista-previa';

/** Borradores de las vistas previas en el bucket de documentos, bajo `vistas-previas/` (nunca en `documentos/`). */
@Injectable()
export class AlmacenVistaPreviaS3 implements AlmacenVistaPreviaPort {
  constructor(private readonly s3: S3StorageService) {}

  guardar(clave: string, contenido: Buffer): Promise<void> {
    return this.s3.subirBuffer(clave, contenido, 'application/pdf');
  }

  obtener(clave: string): Promise<Buffer | null> {
    return this.s3.obtenerBuffer(clave);
  }

  async eliminarDeDocumento(documentoId: string): Promise<number> {
    const claves = (await this.s3.listarObjetos(prefijoVistasPreviasDe(documentoId))).map((o) => o.clave);
    await this.s3.eliminarObjetos(claves);
    return claves.length;
  }

  async eliminarAnterioresA(limite: Date): Promise<number> {
    const claves = (await this.s3.listarObjetos(PREFIJO_VISTAS_PREVIAS))
      .filter((o) => o.clave.startsWith(PREFIJO_VISTAS_PREVIAS) && o.modificado < limite)
      .map((o) => o.clave);
    await this.s3.eliminarObjetos(claves);
    return claves.length;
  }
}
