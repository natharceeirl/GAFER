import { Global, Module } from '@nestjs/common';
import { S3StorageService } from './s3-storage.service';
import { ARCHIVO_ALMACENADO } from '../../ports/archivo-almacenado.port';
import { ArchivoAlmacenadoS3 } from './archivo-almacenado-s3';

@Global()
@Module({
  providers: [S3StorageService, { provide: ARCHIVO_ALMACENADO, useClass: ArchivoAlmacenadoS3 }],
  exports: [S3StorageService, ARCHIVO_ALMACENADO],
})
export class StorageModule {}
