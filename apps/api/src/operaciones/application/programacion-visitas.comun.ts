import { BadRequestException, ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import { ResultadoCambioVisita, VisitaProgramacionRepository } from '../domain/ports/visita-programacion.repository';
import { exigirServicioProgramable, exigirTitularValido, VisitaReglaError } from '../domain/visita-programada';

/** Quién hace el cambio: sale del token y queda en la auditoría. */
export interface ActorVisita {
  actorId: string;
  actorUsuario: string;
  actorRol: string;
}

export const MODULO_AUDITORIA = 'OPERACIONES';
export const ENTIDAD_AUDITORIA = 'visita';

/** Ejecuta las reglas y traduce su error a HTTP: dato inválido → 400 con el campo; conflicto con lo guardado → 409. */
export function aplicarReglas(reglas: () => void): void {
  try {
    reglas();
  } catch (error) {
    throw traducir(error);
  }
}

function traducir(error: unknown): unknown {
  if (!(error instanceof VisitaReglaError)) return error;
  if (error.tipo === 'CONFLICTO') return new ConflictException(error.message);
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: error.campo ? [`${error.campo}: ${error.message}`] : [error.message],
    errors: error.campo ? [{ path: error.campo, message: error.message }] : [],
  });
}

export function visitaNoEncontrada(id: string): HttpException {
  return new NotFoundException(`Visita con ID ${id} no encontrada`);
}

/** Traduce el resultado de un cambio hecho bajo bloqueo. */
export function exigirResultado<T>(id: string, resultado: ResultadoCambioVisita<T>): T {
  if (resultado.tipo === 'NO_EXISTE') throw visitaNoEncontrada(id);
  if (resultado.tipo === 'NO_EDITABLE') {
    throw new ConflictException('La visita ya tiene una inspección iniciada: no se puede reprogramar, cambiar ni cancelar.');
  }
  return resultado.valor;
}

/** El servicio debe existir y admitir visitas (no concluido ni cancelado, activo, con sede y cliente activos). */
export async function exigirServicio(repo: VisitaProgramacionRepository, servicioId: string) {
  const servicio = await repo.buscarServicio(servicioId);
  if (!servicio) throw new NotFoundException(`Servicio contratado con ID ${servicioId} no encontrado`);
  aplicarReglas(() => exigirServicioProgramable(servicio));
  return servicio;
}

/** Un titular indicado debe ser un técnico operador activo; null o ausente no exige nada. */
export async function exigirTitular(repo: VisitaProgramacionRepository, tecnicoTitularId: string | null | undefined): Promise<void> {
  if (!tecnicoTitularId) return;
  const candidato = await repo.buscarTecnico(tecnicoTitularId);
  aplicarReglas(() => exigirTitularValido(candidato));
}
