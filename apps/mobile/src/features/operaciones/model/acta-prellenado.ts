/**
 * Datos que el acta DRT reutiliza del formulario general del mismo servicio, para no pedirlos dos veces.
 * Nunca pisa lo que el técnico ya puso en el acta: solo llena lo que está vacío.
 */
import type { ActaServicioDrtBorrador } from '@gafer/contracts';
import type { FormularioCampo } from './formulario-campo';

export type DatosFormularioGeneral = Pick<FormularioCampo, 'fecha' | 'horaInicio'>;

function vacio(texto: string | undefined | null): boolean {
  return texto === undefined || texto === null || texto.trim() === '';
}

/** Devuelve el mismo objeto si no hay nada que completar. */
export function prellenarActaDesdeFormulario(
  acta: ActaServicioDrtBorrador,
  formulario: Partial<DatosFormularioGeneral> | null | undefined,
): ActaServicioDrtBorrador {
  if (!formulario) return acta;
  const cambios: Partial<ActaServicioDrtBorrador> = {};
  if (vacio(acta.fecha) && !vacio(formulario.fecha)) cambios.fecha = formulario.fecha;
  if (vacio(acta.horaInicio) && !vacio(formulario.horaInicio)) cambios.horaInicio = formulario.horaInicio;
  return Object.keys(cambios).length > 0 ? { ...acta, ...cambios } : acta;
}
