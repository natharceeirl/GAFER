import { useState } from 'react';
import type { Alerta, CategoriaAlerta } from '@gafer/contracts';
import { agruparAlertas, enlaceDeAlerta, type EnlaceAlerta } from '../model/estadisticas';

interface Props {
  alertas: Alerta[];
  onAbrir: (enlace: EnlaceAlerta) => void;
}

const DESTINO: Record<EnlaceAlerta['tipo'], string> = {
  documento: 'Abrir documento →',
  mapa: 'Ver mapa →',
  cliente: 'Ver cliente →',
  inventario: 'Ver inventario →',
};

/**
 * Alertas activas (§11, GAF-74) resumidas en tarjetas fijas por categoría: el espacio no crece con la cantidad de alertas.
 * Cada tarjeta despliega su lista en filas de una línea, con scroll propio; cada fila lleva a su documento, al mapa
 * de la sede, al inventario o a la ficha del cliente.
 */
export function AlertasResumen({ alertas, onAbrir }: Props) {
  const grupos = agruparAlertas(alertas);
  const [abierta, setAbierta] = useState<CategoriaAlerta | null>(null);
  const grupo = grupos.find((g) => g.categoria === abierta);

  return (
    <div className="alertas">
      <div className="alertas__tarjetas">
        {grupos.map((g) => {
          const vacia = g.alertas.length === 0;
          const clases = [
            'alertas__tarjeta',
            `alertas__tarjeta--${g.tono}`,
            vacia ? 'alertas__tarjeta--vacia' : '',
            abierta === g.categoria ? 'alertas__tarjeta--abierta' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={g.categoria}
              type="button"
              className={clases}
              aria-expanded={abierta === g.categoria}
              aria-controls="alertas-detalle"
              disabled={vacia}
              onClick={() => setAbierta((prev) => (prev === g.categoria ? null : g.categoria))}
            >
              <b className="tabular">{g.alertas.length}</b>
              <span>{g.titulo}</span>
            </button>
          );
        })}
      </div>

      {grupo ? (
        <div className={`alertas__detalle alertas__detalle--${grupo.tono}`} id="alertas-detalle">
          <div className="alertas__detalle-cabecera">
            <h3>
              {grupo.titulo} <span className="tabular">({grupo.alertas.length})</span>
            </h3>
            <button type="button" className="alertas__cerrar" onClick={() => setAbierta(null)}>
              Ocultar
            </button>
          </div>
          <ul className="alertas__lista">
            {grupo.alertas.map((a) => {
              const enlace = enlaceDeAlerta(a);
              return (
                <li key={a.id}>
                  <button type="button" className="alertas__fila alertas__fila--accion" onClick={() => onAbrir(enlace)}>
                    <span className="alertas__texto">{a.mensaje}</span>
                    <span className="alertas__detalle-texto tabular">{a.fecha}</span>
                    <span className="alertas__ir" aria-hidden="true">
                      {DESTINO[enlace.tipo]}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
