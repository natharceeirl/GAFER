import { etiquetaPdfLista, type EstadoPdf as Estado } from '../model/documento-mapper';
import { IconoError, IconoGenerado, IconoPendiente } from './Iconos';
import './estado-plano.css';

const TONO: Record<Estado, string> = {
  PENDIENTE: 'neutro',
  GENERANDO: 'amarillo',
  GENERADO: 'verde',
  ERROR: 'rojo',
};

/** Estado del PDF en una fila: icono y texto con el tono del semáforo (generado, pendiente, generando, con error). */
export function EstadoPdf({ estado }: { estado: Estado | null }) {
  const tono = estado ? TONO[estado] : 'neutro';
  return (
    <span className={`doc-pdf doc-pdf--${tono}`}>
      {estado === 'GENERADO' ? <IconoGenerado /> : estado === 'ERROR' ? <IconoError /> : <IconoPendiente />}
      {etiquetaPdfLista(estado)}
    </span>
  );
}
