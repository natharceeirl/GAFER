import type { LucideIcon } from 'lucide-react';

interface Props {
  icono: LucideIcon;
  etiqueta: string;
  titulo?: string;
  disabled?: boolean;
  onClick: () => void;
}

export function AccionTabla({ icono: Icono, etiqueta, titulo = etiqueta, disabled, onClick }: Props) {
  return (
    <button type="button" className="mant-accion-tabla" aria-label={etiqueta} title={titulo} disabled={disabled} onClick={onClick}>
      <Icono size={16} aria-hidden="true" />
    </button>
  );
}
