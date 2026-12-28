import type { LucideIcon } from 'lucide-react';
import type { MouseEventHandler } from 'react';

interface Props {
  icono: LucideIcon;
  etiqueta: string;
  titulo?: string;
  disabled?: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
  'aria-describedby'?: string;
  'aria-expanded'?: boolean;
}

export function AccionTabla({ icono: Icono, etiqueta, titulo = etiqueta, ...props }: Props) {
  return (
    <button type="button" className="mant-accion-tabla" aria-label={etiqueta} title={titulo} {...props}>
      <Icono size={16} aria-hidden="true" />
    </button>
  );
}
