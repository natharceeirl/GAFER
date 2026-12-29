import type { ButtonHTMLAttributes } from 'react';
import type { LucideIcon } from 'lucide-react';
import './boton-icono.css';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> & {
  icono: LucideIcon;
  /** Nombre accesible; también es el texto que aparece al pasar el cursor. */
  etiqueta: string;
  tamano?: number;
};

/** Botón compacto de solo icono. */
export function BotonIcono({ icono: Icono, etiqueta, tamano = 16, className, title = etiqueta, ...props }: Props) {
  return (
    <button type="button" className={['boton-icono', className].filter(Boolean).join(' ')} aria-label={etiqueta} title={title} {...props}>
      <Icono size={tamano} aria-hidden="true" />
    </button>
  );
}
