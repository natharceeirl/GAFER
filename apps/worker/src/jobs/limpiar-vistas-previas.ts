import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { LimpiarVistasPreviasUseCase } from '@gafer/api';

export const INTERVALO_LIMPIEZA_VISTAS_PREVIAS_MS = 60 * 60 * 1000;

/**
 * Borra cada hora (y al arrancar) los borradores de vista previa de más de 24 horas. Los demás se borran al pedir otro
 * del mismo documento o al cambiar de estado el documento; este limpiador recoge los que quedaron (p. ej. si el
 * almacenamiento no respondió en ese momento). Un fallo se registra y se reintenta en la siguiente vuelta.
 */
@Injectable()
export class LimpiadorVistasPrevias implements OnModuleDestroy {
  private readonly logger = new Logger(LimpiadorVistasPrevias.name);
  private temporizador: NodeJS.Timeout | null = null;

  constructor(private readonly limpiarVistasPrevias: LimpiarVistasPreviasUseCase) {}

  iniciar(intervaloMs = INTERVALO_LIMPIEZA_VISTAS_PREVIAS_MS): void {
    if (this.temporizador) return;
    void this.limpiar();
    this.temporizador = setInterval(() => void this.limpiar(), intervaloMs);
    this.temporizador.unref?.();
  }

  /** Devuelve cuántos borró, o `null` si falló. */
  async limpiar(): Promise<number | null> {
    try {
      const borrados = await this.limpiarVistasPrevias.ejecutar();
      if (borrados > 0) this.logger.log(`Vistas previas vencidas borradas: ${borrados}`);
      return borrados;
    } catch (error) {
      this.logger.warn(`No se pudieron limpiar las vistas previas vencidas: ${(error as Error).message}`);
      return null;
    }
  }

  onModuleDestroy(): void {
    if (this.temporizador) clearInterval(this.temporizador);
    this.temporizador = null;
  }
}
