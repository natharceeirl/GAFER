import { useState } from 'react';
import { codigoDocumentoVisible } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { fechaCorta } from '../../../shared/lib/fecha';
import { informeYaAprobado, type CorreccionReporteApi } from '../model/documento-mapper';
import './corregir-reporte-seccion.css';

interface Props {
  correccion: CorreccionReporteApi;
  /** El reporte observado vuelve a revisión al regenerarlo: el diálogo lo advierte. */
  observado: boolean;
  hoy: string;
  regenerando: boolean;
  /** Abre el informe de la visita directamente en «Editar contenido». */
  onCorregirInforme?: (informeId: string) => void;
  /** Abre el informe de la visita (ya aprobado: solo para verlo). */
  onAbrirInforme?: (informeId: string) => void;
  /** Abre el Mapa Murino en la sede y la visita del reporte; sin él, no se ofrece. */
  onAbrirMapa?: () => void;
  onRegenerar: () => Promise<boolean>;
}

/**
 * Spec §4: el Administrador o el Supervisor corrige el reporte de roedores antes de aprobarlo. Las secciones de texto
 * salen del informe de la visita y se corrigen allí; las estaciones y el mapa se congelaron al crear el reporte: se
 * corrigen en el Mapa Murino y luego se regenera el reporte (mismo documento, sin número hasta aprobarlo).
 */
export function CorregirReporteSeccion({ correccion, observado, hoy, regenerando, onCorregirInforme, onAbrirInforme, onAbrirMapa, onRegenerar }: Props) {
  const [confirmando, setConfirmando] = useState(false);
  const fecha = fechaCorta(correccion.fechaVisita, hoy);
  // "visita de hoy", "visita del 15/10/2026".
  const deLaFecha = fecha === 'Hoy' || fecha === 'Ayer' ? `de ${fecha.toLowerCase()}` : `del ${fecha}`;
  const informe = correccion.informeVisita;

  async function confirmar() {
    if (await onRegenerar()) setConfirmando(false);
  }

  return (
    <section className="documento-seccion corregir-reporte" aria-labelledby="corregir-reporte-titulo">
      <h2 id="corregir-reporte-titulo">Corregir el reporte</h2>
      <p className="documento-ayuda">
        Las observaciones, recomendaciones, el personal, los insumos declarados, las horas y los técnicos del reporte salen del informe de la
        visita {deLaFecha}: corríjalos en ese informe y el reporte los mostrará. Las estaciones y el mapa se tomaron del Mapa Murino al crear
        el reporte: si los corrige allí, regenere el reporte para incorporarlos.
      </p>

      {informe && informeYaAprobado(informe.estado) ? (
        <p className="documento-acciones__nota">El informe de la visita ya está aprobado: para corregirlo, el Administrador debe reabrirlo.</p>
      ) : !informe ? (
        <p className="documento-acciones__nota">La visita no tiene informe: sus secciones de texto no se pueden corregir desde aquí.</p>
      ) : null}

      {confirmando ? (
        <div className="documento-confirmacion" role="dialog" aria-labelledby="regenerar-reporte-titulo">
          <p id="regenerar-reporte-titulo" className="documento-confirmacion__titulo">
            Regenerar el reporte
          </p>
          <p className="documento-ayuda">
            Se volverán a tomar las estaciones y el mapa de la visita {deLaFecha} tal como están ahora en el Mapa Murino, en este mismo reporte.
            No se anula ni se crea otro documento, y el número se asigna al aprobarlo. Los datos anteriores se conservan y la regeneración
            queda en el historial.{observado ? ' El reporte volverá a revisión.' : ''}
          </p>
          <div className="documento-confirmacion__botones">
            <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={regenerando}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void confirmar()} disabled={regenerando}>
              Confirmar regeneración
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
          {onAbrirMapa ? (
            <Button variant="secondary" onClick={onAbrirMapa}>
              Corregir estaciones en Mapa Murino
            </Button>
          ) : null}
          <Button variant="primary" onClick={() => setConfirmando(true)}>
            Regenerar reporte
          </Button>
        </div>
      )}
    </section>
  );
}
