import type { TipoImagenPlano } from '@gafer/contracts';
import { AlmacenImagenPlano, ArchivoImagenPlano } from '../domain/ports/almacen-imagen-plano';

/** Almacenamiento en memoria: las pruebas no necesitan MinIO. `guardar` hace lo que haría el PUT del navegador. */
export class AlmacenImagenPlanoMemory implements AlmacenImagenPlano {
  readonly vigenciaSubidaSegundos = 900;
  private readonly archivos = new Map<string, Uint8Array>();

  guardar(clave: string, contenido: Uint8Array): void {
    this.archivos.set(clave, contenido);
  }

  async urlDeSubida(clave: string, _tipo: TipoImagenPlano): Promise<string> {
    return `memoria://subida/${clave}`;
  }

  async urlDeDescarga(clave: string): Promise<string> {
    return `memoria://${clave}`;
  }

  async leerInicio(clave: string, bytes: number): Promise<ArchivoImagenPlano | null> {
    const archivo = this.archivos.get(clave);
    return archivo ? { tamanoBytes: archivo.length, inicio: archivo.slice(0, bytes) } : null;
  }
}
