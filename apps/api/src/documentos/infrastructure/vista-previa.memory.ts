import { Injectable } from '@nestjs/common';
import type {
  AlmacenVistaPreviaPort,
  ColaVistaPreviaPort,
  ConsultaTrabajoVistaPrevia,
  TrabajoVistaPreviaPdf,
} from '../domain/ports/vista-previa.port';
import { PREFIJO_VISTAS_PREVIAS, prefijoVistasPreviasDe } from '../domain/vista-previa';

/** Solo para pruebas: la aplicación usa la cola de Redis (`ColaVistaPreviaBullmq`). */
@Injectable()
export class ColaVistaPreviaMemory implements ColaVistaPreviaPort {
  readonly trabajos: TrabajoVistaPreviaPdf[] = [];
  private readonly estados = new Map<string, ConsultaTrabajoVistaPrevia>();
  fallar: Error | null = null;

  async encolar(trabajo: TrabajoVistaPreviaPdf): Promise<void> {
    if (this.fallar) throw this.fallar;
    this.trabajos.push(trabajo);
    this.estados.set(trabajo.solicitudId, { ...trabajo, estado: 'PENDIENTE', error: null });
  }

  async consultar(solicitudId: string): Promise<ConsultaTrabajoVistaPrevia | null> {
    return this.estados.get(solicitudId) ?? null;
  }

  /** Simula lo que hace el worker al terminar (o fallar) el trabajo. */
  terminar(solicitudId: string, estado: 'LISTA' | 'ERROR', error: string | null = null): void {
    const actual = this.estados.get(solicitudId);
    if (actual) this.estados.set(solicitudId, { ...actual, estado, error });
  }

  /** Simula que la solicitud se pidió hace `ms` milisegundos (p. ej. con el worker caído). */
  envejecer(solicitudId: string, ms: number): void {
    const actual = this.estados.get(solicitudId);
    if (actual) this.estados.set(solicitudId, { ...actual, solicitadaEn: new Date(new Date(actual.solicitadaEn).getTime() - ms).toISOString() });
  }

  vaciar(): void {
    this.trabajos.length = 0;
    this.estados.clear();
    this.fallar = null;
  }
}

/** Solo para pruebas: la aplicación usa MinIO (`AlmacenVistaPreviaS3`). `ahora` fija la fecha de cada archivo. */
@Injectable()
export class AlmacenVistaPreviaMemory implements AlmacenVistaPreviaPort {
  private readonly objetos = new Map<string, { contenido: Buffer; guardadoEn: Date }>();
  ahora: Date | null = null;
  fallarAlBorrar: Error | null = null;

  async guardar(clave: string, contenido: Buffer): Promise<void> {
    this.objetos.set(clave, { contenido, guardadoEn: this.ahora ?? new Date() });
  }

  async obtener(clave: string): Promise<Buffer | null> {
    return this.objetos.get(clave)?.contenido ?? null;
  }

  async eliminarDeDocumento(documentoId: string): Promise<number> {
    return this.eliminarSi((clave) => clave.startsWith(prefijoVistasPreviasDe(documentoId)));
  }

  async eliminarAnterioresA(limite: Date): Promise<number> {
    return this.eliminarSi((clave, guardadoEn) => clave.startsWith(PREFIJO_VISTAS_PREVIAS) && guardadoEn < limite);
  }

  claves(): string[] {
    return [...this.objetos.keys()];
  }

  vaciar(): void {
    this.objetos.clear();
    this.ahora = null;
    this.fallarAlBorrar = null;
  }

  private eliminarSi(condicion: (clave: string, guardadoEn: Date) => boolean): number {
    if (this.fallarAlBorrar) throw this.fallarAlBorrar;
    let borrados = 0;
    for (const [clave, { guardadoEn }] of this.objetos) {
      if (condicion(clave, guardadoEn)) {
        this.objetos.delete(clave);
        borrados++;
      }
    }
    return borrados;
  }
}
