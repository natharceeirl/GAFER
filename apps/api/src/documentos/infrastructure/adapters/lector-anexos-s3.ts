import { Injectable } from '@nestjs/common';
import { S3StorageService } from '../../../shared/infrastructure/storage/s3-storage.service';
import { LecturaAnexo, LectorAnexosPort } from '../../domain/ports/pdf.ports';

/** Lee los anexos de insumos del mismo bucket donde el catálogo los sube (MinIO en desarrollo, R2 en producción). */
@Injectable()
export class LectorAnexosS3 implements LectorAnexosPort {
  constructor(private readonly s3: S3StorageService) {}

  leer(clave: string, maxBytes: number): Promise<LecturaAnexo> {
    return this.s3.obtenerBufferLimitado(clave, maxBytes);
  }
}
