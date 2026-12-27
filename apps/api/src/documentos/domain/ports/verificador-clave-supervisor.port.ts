export const VERIFICADOR_CLAVE_SUPERVISOR = Symbol('VERIFICADOR_CLAVE_SUPERVISOR');

export interface VerificadorClaveSupervisor {
  verificar(usuarioId: string, clave: string): Promise<boolean>;
}
