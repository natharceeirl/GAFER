import { useState } from 'react';
import { codigoDocumentoVisible } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { fechaCorta } from '../../../shared/lib/fecha';
import { informeYaAprobado, type CorreccionReporteApi } from '../model/documento-mapper';
import './corregir-reporte-seccion.css';

interface Props {
  correccion: CorreccionReporteApi;
  /** El reporte observado vuelve a revisión al actualizarlo: el diálogo lo advierte. */
  observado: boolean;
  hoy: string;
  regenerando: boolean;
  /** Abre el informe de la visita directamente en «Editar contenido». */
  onCorregirInforme?: (informeId: string) => void;
  /** Abre el informe de la visita (ya aprobado: solo para verlo). */
  onAbrirInforme?: (informeId: string) => void;
  onRegenerar: () => Promise<boolean>;
}

/**
 * Spec §4: el Administrador o el Supervisor corrige el reporte de roedores antes de aprobarlo. Las secciones de texto
 * salen del informe de la visita y se corrigen allí; las estaciones y el mapa se congelaron al crear el reporte: se
 * corrigen en el Mapa Murino y aquí se vuelven a traer (mismo documento, sin número hasta aprobarlo).
 */
export function CorregirReporteSeccion({ correccion, observado, hoy, regenerando, onCorregirInforme, onAbrirInforme, onRegenerar }: Props) {
  const [confirmando, setConfirmando] = useState(false);
  const fecha = fechaCorta(correccion.fechaVisita, hoy);
  // "visita de hoy", "visita del 15 oct 2026".
  const deLaFecha = fecha === 'Hoy' || fecha === 'Ayer' ? `de ${fecha.toLowerCase()}` : `del ${fecha}`;
  const informe = correccion.informeVisita;

  async function confirmar() {
    if (await onRegenerar()) setConfirmando(false);
  }

  return (
    <section className="documento-seccion corregir-reporte" aria-labelledby="corregir-reporte-titulo">
      <h2 id="corregir-reporte-titulo">Corregir el reporte</h2>
      <p className="documento-ayuda">
        Los textos salen del informe de la visita {deLaFecha} y se corrigen allí. «Actualizar estaciones y mapa» trae a este reporte lo que
        el Mapa Murino tiene ahora.
      </p>

      {informe && informeYaAprobado(informe.estado) ? (
        <p className="documento-acciones__nota">El informe de la visita ya está aprobado: para corregirlo, el Administrador debe reabrirlo.</p>
      ) : !informe ? (
        <p className="documento-acciones__nota">La visita no tiene informe: sus secciones de texto no se pueden corregir desde aquí.</p>
      ) : null}

      {confirmando ? (
        <div className="documento-confirmacion" role="dialog" aria-labelledby="regenerar-reporte-titulo">
          <p id="regenerar-reporte-titulo" className="documento-confirmacion__titulo">
            Actualizar estaciones y mapa
          </p>
          <p className="documento-ayuda">
            Se reemplazarán las estaciones y el mapa de este reporte por los que el Mapa Murino tiene ahora para la visita {deLaFecha}. El cambio
            queda en el historial.{observado ? ' El reporte volverá a revisión.' : ''}
          </p>
          <div className="documento-confirmacion__botones">
            <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={regenerando}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void confirmar()} disabled={regenerando}>
              Confirmar actualización
            </Button>
          </div>
        </div>
      ) : (
        <div className="corregir-reporte__acciones">
          {informe && informeYaAprobado(informe.estado) ? (
            onAbrirInforme ? (
              <Button variant="secondary" onClick={() => onAbrirInforme(informe.id)}>
                Ver el informe {codigoDocumentoVisible(informe.codigo)}
              </Button>
            ) : null
          ) : informe && onCorregirInforme ? (
            <Button variant="secondary" onClick={() => onCorregirInforme(informe.id)}>
              Corregir observaciones, personal e insumos
            </Button>
          ) : null}
          <Button variant="primary" onClick={() => setConfirmando(true)}>
            Actualizar estaciones y mapa
          </Button>
        </div>
      )}
    </section>
  );
}
