import type { EvidenciasVista } from '../model/documento-mapper';

interface Props {
  evidencias: EvidenciasVista;
}

const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-PE');

/**
 * Fotos y firmas de la inspección del documento (GAF-39, decisión C15): se suben aparte de los datos, así que una puede
 * estar registrada antes de que su archivo llegue. Pendiente hasta que el servidor la encuentra en el almacenamiento.
 */
export function EvidenciasSeccion({ evidencias }: Props) {
  if (evidencias.items.length === 0) return null;
  const { pendientes } = evidencias;
  return (
    <section className="documento-seccion" aria-labelledby="evidencias-titulo">
      <h2 id="evidencias-titulo">Fotos y firmas</h2>
      {pendientes > 0 ? (
        <p className="documento-nota documento-evidencias__aviso" role="note">
          {pendientes === 1 ? '1 evidencia aún no llega al servidor' : `${pendientes} evidencias aún no llegan al servidor`}. La app
          las sube cuando tiene conexión; el documento se podrá aprobar cuando lleguen todas.
        </p>
      ) : null}
      <ol className="documento-versiones" aria-label="Fotos y firmas de la inspección">
        {evidencias.items.map((e, i) => (
          <li key={e.id} className="documento-versiones__item">
            <span className="documento-versiones__titulo">
              {e.etiqueta} {i + 1}{' '}
              <span className={`documento-evidencias__estado documento-evidencias__estado--${e.estado.toLowerCase()}`}>
                {e.estado === 'PENDIENTE' ? 'Pendiente' : 'Recibida'}
              </span>
            </span>
            <span className="documento-historial__meta">
              Capturada el <span className="tabular">{fechaHora(e.capturadaEn)}</span>
              {e.recibidaEn ? (
                <>
                  {' '}
                  · recibida el <span className="tabular">{fechaHora(e.recibidaEn)}</span>
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
