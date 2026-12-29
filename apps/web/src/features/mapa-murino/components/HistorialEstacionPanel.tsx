import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { LEYENDA_ESTADO_VISITA, estadoVisitaDe } from '@gafer/contracts';
import type { Estacion } from '@gafer/contracts';
import { fechaCorta } from '../../../shared/lib/fecha';
import { Badge } from '../../../shared/ui/atoms/Badge';
import type { InspeccionRegistrada } from '../model/aura';
import { etiquetaCebo } from '../../mantenimiento/model/catalogos-etiquetas';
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
  enfocar?: boolean;
  onCerrar: () => void;
}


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
  if (trampa) return insp.tipoCebo ? `Atrayente: ${etiquetaCebo(insp.tipoCebo)}` : 'Sin cebo ni atrayente';
  const partes = [
    insp.tipoCebo ? etiquetaCebo(insp.tipoCebo) : undefined,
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
  enfocar = false,
  onCerrar,
}: HistorialEstacionPanelProps) {
  const ultimasTres = historial.slice(-3).reverse();
  const marcador = marcadorDe(estacion);
  const trampa = marcador.tipo !== 'CEBO_RATICIDA';
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (enfocar) panel.current?.focus();
  }, [enfocar, estacion.id]);

  return (
    <aside
      ref={panel}
      className="mapa-inspector historial-panel"
      aria-label={`Estación número ${estacion.numero}`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        onCerrar();
      }}
    >
      <div className="mapa-inspector__cabecera">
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
        <button type="button" className="mapa-inspector__cerrar" onClick={onCerrar} aria-label="Cerrar">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {instaladaEnVisita ? (
        <p className="historial-panel__ubicacion">Instalada en esta visita: su consumo se evalúa desde la próxima.</p>
      ) : null}
      {reubicaciones.length > 0 ? (
        <p className="historial-panel__ubicacion">Reubicada el {reubicaciones.map((f) => fechaCorta(f)).join(', ')}. Conserva su historial y su aura.</p>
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
                  <span className="tabular">{fechaCorta(insp.fecha)}</span>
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
    </aside>
  );
}
