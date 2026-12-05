export type EstadoPaso = 'completo' | 'faltan' | 'sinRevisar';

export interface ResumenPaso {
  numero: number;
  titulo: string;
  estado: EstadoPaso;
  faltan: number;
  texto: string;
}

export function textoEstadoPaso(estado: EstadoPaso, faltan: number): string {
  if (estado === 'completo') return 'Completo';
  if (estado === 'sinRevisar') return 'Sin revisar';
  return faltan === 1 ? 'Falta 1 dato' : `Faltan ${faltan > 99 ? '99+' : faltan} datos`;
}
