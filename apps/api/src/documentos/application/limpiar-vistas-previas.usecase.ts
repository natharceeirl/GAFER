import { Inject, Injectable, Optional } from '@nestjs/common';
import { ALMACEN_VISTA_PREVIA, AlmacenVistaPreviaPort, RELOJ_VISTA_PREVIA } from '../domain/ports/vista-previa.port';
import { VIGENCIA_VISTA_PREVIA_MS } from '../domain/vista-previa';

/**
 * Borra los borradores de más de 24 horas. Lo corre el worker periódicamente: los que no se borraron al pedir otro o
 * al cambiar de estado el documento (p. ej. el almacenamiento no respondió) no se acumulan.
 */
@Injectable()
export class LimpiarVistasPreviasUseCase {
  constructor(
    @Inject(ALMACEN_VISTA_PREVIA) private readonly almacen: AlmacenVistaPreviaPort,
    @Optional() @Inject(RELOJ_VISTA_PREVIA) private readonly ahora: () => Date = () => new Date(),
  ) {}

  /** Devuelve cuántos archivos borró. */
  ejecutar(): Promise<number> {
    return this.almacen.eliminarAnterioresA(new Date(this.ahora().getTime() - VIGENCIA_VISTA_PREVIA_MS));
  }
}
