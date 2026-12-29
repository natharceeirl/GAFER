import type { InputHTMLAttributes } from 'react';
import { limpiarTelefono } from '@gafer/contracts';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'inputMode' | 'maxLength' | 'value' | 'onChange'> & {
  value: string;
  onCambiar: (valor: string) => void;
};

/**
 * Campo de teléfono. No usa `maxLength`: el navegador cortaría lo pegado antes de limpiarlo («Tel. +51 959 123 456») y
 * daría por malo un número correcto. `limpiarTelefono` descarta primero lo que no va y después corta.
 */
export function InputTelefono({ value, onCambiar, ...props }: Props) {
  return <input {...props} type="tel" inputMode="tel" value={value} onChange={(e) => onCambiar(limpiarTelefono(e.target.value))} />;
}
