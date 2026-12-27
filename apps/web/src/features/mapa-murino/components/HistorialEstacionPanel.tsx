import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { LEYENDA_ESTADO_VISITA, estadoVisitaDe } from '@gafer/contracts';
import type { Estacion } from '@gafer/contracts';
import { Badge } from '../../../shared/ui/atoms/Badge';
import type { InspeccionRegistrada } from '../model/aura';
import { marcadorDe } from '../model/marcador';
import { CirculoEstado, TrianguloTipo } from './MarcadorEstacion';
import './historial-estacion-panel.css';

interface HistorialEstacionPanelProps {
  estacion: Estacion;
  historial: InspeccionRegistrada[];
  /** Fechas en que el técnico la reubicó; conserva su aura (decisión A). */
  reubicaciones?: string[];
  instaladaEnVisita?: boolean;
  /** GAF-102: con la capa del aura activada se muestra su nivel. */
  aura?: boolean;
  onCerrar: () => void;
}

const fecha = (f: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(f)
    ? new Date(`${f}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })
    : f;


const ESTADO_FISICO: Record<NonNullable<InspeccionRegistrada['estadoFisico']>, string> = {
  BUENAS_CONDICIONES: 'buenas condiciones',
  MALAS_CONDICIONES: 'malas condiciones',
};

/** GAF-102: en una trampa la actividad es la captura; en el cebo raticida, el porcentaje consumido. */
function actividad(insp: InspeccionRegistrada, trampa: boolean): string {
  if (trampa) return insp.huboConsumo ? 'con captura' : 'sin captura';
  if (!insp.huboConsumo) return 'sin consumo';
  return insp.porcentajeConsumo !== undefined ? `consumo ${insp.porcentajeConsumo}%` : 'con consumo';
}

/** Una trampa no lleva cebo: solo su atrayente, si lo tiene. Del cebo raticida, lo que se registró. */
function detalleCebo(insp: InspeccionRegistrada, trampa: boolean): string {
  if (trampa) return insp.tipoCebo ? `Atrayente: ${insp.tipoCebo}` : 'Sin cebo ni atrayente';
  const partes = [
    insp.tipoCebo,
    insp.cantidadGramos !== undefined ? `${insp.cantidadGramos} g` : undefined,
    insp.lote ? `lote ${insp.lote}` : undefined,
    insp.huboConsumo && insp.cantidadReposicion !== undefined ? `repuso ${insp.cantidadReposicion} g` : undefined,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(' · ') : 'Sin datos del cebo';
}

/**
 * Vista digital de una estación (§5.6): últimas 3 inspecciones con tipo de cebo, cantidad, estado físico y observaciones. En la web
 * es solo consulta; las inspecciones se registran desde la app Android
 * (decisión C11).
 */
export function HistorialEstacionPanel({
  estacion,
  historial,
  reubicaciones = [],
  instaladaEnVisita = false,
  aura = true,
  onCerrar,
}: HistorialEstacionPanelProps) {
  const ultimasTres = historial.slice(-3).reverse();
  const marcador = marcadorDe(estacion);
  const trampa = marcador.tipo !== 'CEBO_RATICIDA';
  const dialogo = useRef<HTMLDialogElement>(null);
  const cerrar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const modal = dialogo.current;
    if (!modal) return;
    const disparador = document.activeElement;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.open = true;
    cerrar.current?.focus({ preventScroll: true });

    return () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.open = false;
      if (disparador instanceof HTMLElement && disparador.isConnected) disparador.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialogo}
      className="historial-dialogo"
      role="dialog"
      aria-modal="true"
      aria-label={`Estación número ${estacion.numero}`}
      onCancel={(e) => {
        e.preventDefault();
        onCerrar();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div className="historial-panel">
        <div className="historial-panel__cabecera">
          <div>
            <span className="historial-panel__numero">
              ESTACIÓN N.° {estacion.numero} · {marcador.textoTipo.toUpperCase()}
            </span>
            <div className="historial-panel__estados">
              <span className="historial-panel__leyenda">
                <TrianguloTipo tipo={marcador.tipo} />
                {marcador.textoTipo}
              </span>
              <span className="historial-panel__leyenda">
                <CirculoEstado estado={marcador.estado} />
                {marcador.textoEstado}
              </span>
              {aura ? (
                <Badge color={estacion.colorAura}>
                  {estacion.colorAura === 'SIN_COLOR' ? 'sin aura' : `aura ${estacion.colorAura.toLowerCase()}`}
                </Badge>
              ) : null}
            </div>
          </div>
          <button ref={cerrar} type="button" className="historial-panel__cerrar" onClick={onCerrar} aria-label="Cerrar">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {instaladaEnVisita ? (
          <p className="historial-panel__ubicacion">Instalada en esta visita: su consumo se evalúa desde la próxima.</p>
        ) : null}
        {reubicaciones.length > 0 ? (
          <p className="historial-panel__ubicacion">Reubicada el {reubicaciones.map(fecha).join(', ')}. Conserva su historial y su aura.</p>
        ) : null}

        <section className="historial-panel__lista">
          <h3>Últimas inspecciones</h3>
          {ultimasTres.length === 0 ? (
            <p className="historial-panel__vacio">Sin inspecciones registradas todavía en esta estación.</p>
          ) : (
            <ul>
              {ultimasTres.map((insp, i) => (
                <li key={`${insp.fecha}-${i}`}>
                  <div className="historial-panel__fila">
                    <span className="tabular">{fecha(insp.fecha)}</span>
                    <span className={insp.huboConsumo ? 'historial-panel__consumo--si' : 'historial-panel__consumo--no'}>
                      {actividad(insp, trampa)}
                    </span>
                  </div>
                  <span className="historial-panel__detalle">{detalleCebo(insp, trampa)}</span>
                  <span className="historial-panel__detalle">Estado: {LEYENDA_ESTADO_VISITA[estadoVisitaDe(insp)].texto}</span>
                  {insp.estadoFisico ? (
                    <span className="historial-panel__detalle">
                      Estado físico: {ESTADO_FISICO[insp.estadoFisico]}
                      {insp.estadoFisico === 'MALAS_CONDICIONES' && insp.causaEstadoFisico ? ` (${insp.causaEstadoFisico})` : ''}
                    </span>
                  ) : null}
                  <span className="historial-panel__detalle">Observaciones: {insp.observaciones ?? 'sin observaciones'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="historial-panel__nota">Las inspecciones se registran desde la app Android de los técnicos.</p>
      </div>
    </dialog>
  );
}
