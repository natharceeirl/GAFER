import { ForbiddenException } from '@nestjs/common';
import type { FiltrosRegistroAuditoria } from '../domain/ports/registro-auditoria.repository';

/** Quien consulta o exporta el registro, tal como viene de la sesión. */
export interface ActorAuditoria {
  id: string;
  usuario: string;
  rol: string;
}

/** Decisión C6: solo el Administrador consulta el registro. Se valida también aquí, no solo en la ruta. */
export function exigirAdministrador(actor: ActorAuditoria): void {
  if (actor.rol !== 'ADMINISTRADOR') {
    throw new ForbiddenException('Solo el Administrador puede consultar el registro de auditoría');
  }
}

/** Deja solo los filtros con valor, para consultar y para dejar constancia de lo exportado. */
export function filtrosDefinidos(filtros: FiltrosRegistroAuditoria): FiltrosRegistroAuditoria {
  return Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor !== undefined)) as FiltrosRegistroAuditoria;
}
