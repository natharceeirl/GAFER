/**
 * Spec §7.7: catálogo "Motivos de modificación" (solo lo edita el Administrador). Una reapertura de un documento
 * aprobado elige uno de estos motivos.
 */
export interface MotivosModificacionPort {
  /** Motivos vigentes del catálogo, en su orden. */
  listar(): Promise<string[]>;
}

export const MOTIVOS_MODIFICACION = Symbol('MOTIVOS_MODIFICACION');
