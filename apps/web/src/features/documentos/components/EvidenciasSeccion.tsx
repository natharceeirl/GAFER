import type { EvidenciasVista } from '../model/documento-mapper';

interface Props {
  evidencias: EvidenciasVista;
  /** Da formato a un instante (fecha y hora de Lima). */
  momento: (iso: string) => string;
}

/**
 * Fotos y firmas de la inspección del documento (GAF-39, decisión C15): se suben aparte de los datos, así que una puede
 * estar registrada antes de que su archivo llegue. Pendiente hasta que el servidor la encuentra en el almacenamiento.
 */
export function EvidenciasSeccion({ evidencias, momento }: Props) {
  if (evidencias.items.length === 0) return null;
  const { pendientes } = evidencias;
  return (
    <section className="documento-seccion" aria-labelledby="evidencias-titulo">
      <h2 id="evidencias-titulo">Fotos y firmas</h2>
      {pendientes > 0 ? (
        <p className="documento-evidencias__aviso" role="note">
          {pendientes === 1 ? '1 evidencia aún no llega al servidor' : `${pendientes} evidencias aún no llegan al servidor`}. La app
          las sube cuando tiene conexión; el documento se podrá aprobar cuando lleguen todas.
        </p>
      ) : null}
      <ol className="documento-lista" aria-label="Fotos y firmas de la inspección">
        {evidencias.items.map((e, i) => (
          <li key={e.id} className="documento-lista__item documento-evidencia">
            <span className="documento-lista__titulo">
              {e.etiqueta} {i + 1}
            </span>
            <span className={`documento-evidencia__estado documento-evidencia__estado--${e.estado.toLowerCase()}`}>
              {e.estado === 'PENDIENTE' ? 'Pendiente' : 'Recibida'}
            </span>
            <span className="documento-meta documento-evidencia__meta">
              Capturada: <span className="tabular">{momento(e.capturadaEn)}</span>
              {e.recibidaEn ? (
                <>
                  {' '}
                  · recibida: <span className="tabular">{momento(e.recibidaEn)}</span>
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
