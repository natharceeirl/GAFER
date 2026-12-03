import { Injectable } from '@nestjs/common';
import type { TipoImagenPlano } from '@gafer/contracts';
import { S3StorageService } from '../../shared/infrastructure/storage/s3-storage.service';
import { AlmacenImagenPlano, ArchivoImagenPlano } from '../domain/ports/almacen-imagen-plano';

/** Imágenes de los planos en MinIO S3, con URLs prefirmadas como las fichas técnicas de los insumos. */
@Injectable()
export class AlmacenImagenPlanoS3 implements AlmacenImagenPlano {
  readonly vigenciaSubidaSegundos = 900;

  constructor(private readonly storage: S3StorageService) {}

  urlDeSubida(clave: string, tipo: TipoImagenPlano): Promise<string> {
    return this.storage.generarPresignedUploadUrl(clave, tipo, this.vigenciaSubidaSegundos);
  }

  urlDeDescarga(clave: string): Promise<string> {
    return this.storage.generarPresignedDownloadUrl(clave);
  }

  leerInicio(clave: string, bytes: number): Promise<ArchivoImagenPlano | null> {
    return this.storage.leerInicio(clave, bytes);
  }
}
