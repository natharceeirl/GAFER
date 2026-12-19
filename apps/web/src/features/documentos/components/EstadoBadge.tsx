import type { EstadoDocumento } from '@gafer/contracts';
import '../../../shared/ui/atoms/badge.css';
import './estado-plano.css';

export const ETIQUETA_ESTADO: Record<EstadoDocumento, string> = {
  BORRADOR: 'Borrador',
  CERRADO: 'Cerrado',
  ENVIADO_A_REVISION: 'En revisión',
  OBSERVADO: 'Observado',
  APROBADO: 'Aprobado',
  ENVIADO: 'Enviado',
  ANULADO: 'Anulado',
};

const CLASE: Record<EstadoDocumento, string> = {
  BORRADOR: 'badge badge--sin-color',
  CERRADO: 'badge badge--sin-color',
  ENVIADO_A_REVISION: 'badge badge--amarillo',
  OBSERVADO: 'badge badge--naranja',
  APROBADO: 'badge badge--verde',
  ENVIADO: 'badge badge--verde',
  ANULADO: 'badge badge--sin-color',
};

/** Estado de un Documento: en las páginas de Documentos se ve como etiqueta plana (estado-plano.css). */
export function EstadoBadge({ estado }: { estado: EstadoDocumento }) {
  return <span className={CLASE[estado]}>{ETIQUETA_ESTADO[estado]}</span>;
}
