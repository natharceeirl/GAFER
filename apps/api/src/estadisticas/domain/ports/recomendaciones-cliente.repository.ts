export interface CumplimientoRecomendacion {
  cumplida: boolean;
  fechaCumplimiento: string | null;
  marcadoPor: string | null;
}

export interface RecomendacionCliente extends CumplimientoRecomendacion {
  texto: string;
  veces: number;
  ultimaFecha: string;
}

export interface RegistroRecomendaciones {
  inspeccionId: string;
  fecha: string;
  textos: unknown;
}

export interface RecomendacionesClienteRepository {
  cliente(clienteId: string): Promise<{ cumplimientos: Record<string, unknown> } | null>;
  registros(clienteId: string): Promise<RegistroRecomendaciones[]>;
  guardarCumplimiento(clienteId: string, clave: string, cumplimiento: CumplimientoRecomendacion): Promise<boolean>;
}

export const RECOMENDACIONES_CLIENTE_REPOSITORY = Symbol('RECOMENDACIONES_CLIENTE_REPOSITORY');
