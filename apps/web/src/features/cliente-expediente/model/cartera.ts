import { CLIENTES_MOCK, type ClienteFila } from './clientes-mock';

/**
 * Clientes de ejemplo que todavía usan las alertas y estadísticas del tablero y el mapa murino (la programación y
 * los servicios de hoy ya usan el API, GAF-72). La cartera real, con sus sedes y servicios, viene del API
 * (`useClientes`, `useSedes`).
 */
export interface CarteraEstado {
  clientes: ClienteFila[];
}

export function estadoInicialCartera(): CarteraEstado {
  return { clientes: CLIENTES_MOCK };
}
