import { Injectable } from '@nestjs/common';
import { ArchivoAlmacenadoPort } from '../../ports/archivo-almacenado.port';
import { S3StorageService } from './s3-storage.service';

/** Comprueba la llegada de un archivo con un HEAD en el bucket (MinIO en desarrollo, R2 en producción). */
@Injectable()
export class ArchivoAlmacenadoS3 implements ArchivoAlmacenadoPort {
  constructor(private readonly s3: S3StorageService) {}

  existe(clave: string): Promise<boolean> {
    return this.s3.existeObjeto(clave);
  }
}
