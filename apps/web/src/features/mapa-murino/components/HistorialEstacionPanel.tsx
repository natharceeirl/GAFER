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

  return (
    <aside className="historial-panel" aria-label={`Estación número ${estacion.numero}`}>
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
        <button type="button" className="historial-panel__cerrar" onClick={onCerrar} aria-label="Cerrar">
          ✕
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
                    {insp.huboConsumo ? `consumo ${insp.porcentajeConsumo}%` : 'sin consumo'}
                  </span>
                </div>
                <span className="historial-panel__detalle">
                  {insp.tipoCebo} · {insp.cantidadGramos} g · lote {insp.lote}
                  {insp.huboConsumo && insp.cantidadReposicion !== undefined ? ` · repuso ${insp.cantidadReposicion} g` : ''}
                </span>
                <span className="historial-panel__detalle">Estado: {LEYENDA_ESTADO_VISITA[estadoVisitaDe(insp)].texto}</span>
                {insp.estadoFisico ? (
                  <span className="historial-panel__detalle">Estado físico: {ESTADO_FISICO[insp.estadoFisico]}</span>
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
