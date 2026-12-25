import type { CampoPersonalizado } from '@gafer/contracts';

/** Campos que el Administrador agrega a un bloque del formulario de campo (§4.5). */
export interface CampoPersonalizadoRepository {
  listar(): Promise<CampoPersonalizado[]>;
  buscarPorId(id: string): Promise<CampoPersonalizado | null>;
  guardar(campo: CampoPersonalizado): Promise<void>;
}

export const CAMPO_PERSONALIZADO_REPOSITORY = Symbol('CAMPO_PERSONALIZADO_REPOSITORY');
