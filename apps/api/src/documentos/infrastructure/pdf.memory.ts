import { Injectable } from '@nestjs/common';
import { AlmacenPdfPort, ColaPdfPort, LecturaAnexo, LectorAnexosPort } from '../domain/ports/pdf.ports';
import type { ColaVistaPreviaPort, ConsultaTrabajoVistaPrevia, TrabajoVistaPreviaPdf } from '../domain/ports/vista-previa.port';

/** Solo para pruebas: la aplicación usa la cola de Redis (`ColaPdfBullmq`). */
@Injectable()
export class ColaPdfMemory implements ColaPdfPort {
  readonly trabajos: string[] = [];
  fallar: Error | null = null;

  async encolar(documentoId: string): Promise<void> {
    if (this.fallar) throw this.fallar;
    this.trabajos.push(documentoId);
  }
}

/** Solo para pruebas: la aplicación usa MinIO (`AlmacenPdfS3`). */
@Injectable()
export class AlmacenPdfMemory implements AlmacenPdfPort, LectorAnexosPort {
  private readonly objetos = new Map<string, Buffer>();
  fallar: Error | null = null;
  /** Simula un almacenamiento caído al comprobar si un archivo existe. */
  fallarExiste: Error | null = null;

  async guardar(clave: string, contenido: Buffer): Promise<void> {
    if (this.fallar) throw this.fallar;
    this.objetos.set(clave, contenido);
  }

  async obtener(clave: string): Promise<Buffer | null> {
    return this.objetos.get(clave) ?? null;
  }

  /** También hace de `LectorAnexosPort` en las pruebas: anexos e imágenes de los planos viven en el mismo bucket. */
  async leer(clave: string, maxBytes: number): Promise<LecturaAnexo> {
    const contenido = this.objetos.get(clave);
    if (!contenido) return { estado: 'NO_EXISTE' };
    return contenido.length > maxBytes ? { estado: 'EXCEDE_LIMITE' } : { estado: 'LEIDO', contenido };
  }

  /** También hace de `ArchivoAlmacenadoPort` en las pruebas (GAF-39: ¿llegó la foto?). */
  async existe(clave: string): Promise<boolean> {
    if (this.fallarExiste) throw this.fallarExiste;
    return this.objetos.has(clave);
  }

  vaciar(): void {
    this.objetos.clear();
  }
}

/** Solo para pruebas: la aplicación usa la cola de Redis (`ColaVistaPreviaBullmq`). */
@Injectable()
export class ColaVistaPreviaMemory implements ColaVistaPreviaPort {
  readonly trabajos: TrabajoVistaPreviaPdf[] = [];
  private readonly estados = new Map<string, ConsultaTrabajoVistaPrevia>();
  fallar: Error | null = null;

  async encolar(trabajo: TrabajoVistaPreviaPdf): Promise<void> {
    if (this.fallar) throw this.fallar;
    this.trabajos.push(trabajo);
    this.estados.set(trabajo.solicitudId, { documentoId: trabajo.documentoId, estado: 'PENDIENTE', error: null });
  }

  async consultar(solicitudId: string): Promise<ConsultaTrabajoVistaPrevia | null> {
    return this.estados.get(solicitudId) ?? null;
  }

  /** Simula lo que hace el worker al terminar (o fallar) el trabajo. */
  terminar(solicitudId: string, estado: 'LISTA' | 'ERROR', error: string | null = null): void {
    const actual = this.estados.get(solicitudId);
    if (actual) this.estados.set(solicitudId, { ...actual, estado, error });
  }

  vaciar(): void {
    this.trabajos.length = 0;
    this.estados.clear();
    this.fallar = null;
  }
}
