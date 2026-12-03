import { Button } from '../../../shared/ui/atoms/Button';
import type { VersionPdfVista } from '../model/documento-mapper';

interface Props {
  versiones: VersionPdfVista[];
  /** El rol puede descargar las versiones anteriores (Administrador y Supervisor). */
  puedeDescargar: boolean;
  ocupado: boolean;
  onDescargar: (version: number) => void;
}

const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-PE');

/**
 * PDF anteriores del documento (GAF-51): cada reapertura conserva el PDF emitido con su huella SHA-256. Nunca se borran
 * ni se sobrescriben; la descarga queda auditada.
 */
export function VersionesPdfSeccion({ versiones, puedeDescargar, ocupado, onDescargar }: Props) {
  if (versiones.length === 0) return null;
  return (
    <section className="documento-seccion" aria-labelledby="versiones-pdf-titulo">
      <h2 id="versiones-pdf-titulo">Versiones anteriores del PDF</h2>
      <ol className="documento-versiones" aria-label="Versiones anteriores del PDF">
        {versiones.map((v) => (
          <li key={v.version} className="documento-versiones__item">
            <span className="documento-versiones__titulo">Versión {v.version}</span>
            <span className="documento-historial__meta">
              {v.generadoAt ? (
                <>
                  Emitida el <span className="tabular">{fechaHora(v.generadoAt)}</span>
                  {v.aprobadoPor ? ` · aprobada por ${v.aprobadoPor}` : ''}
                </>
              ) : v.aprobadoPor ? (
                `Aprobada por ${v.aprobadoPor}`
              ) : null}
            </span>
            <span className="documento-historial__meta">
              Reabierta por {v.reemplazadoPor} · <span className="tabular">{fechaHora(v.reemplazadoAt)}</span>
            </span>
            <span className="documento-historial__motivo">{v.motivo}</span>
            <span className="documento-versiones__huella tabular" title={v.sha256}>
              SHA-256 {v.sha256.slice(0, 12)}…
            </span>
            {puedeDescargar ? (
              <Button variant="secondary" onClick={() => onDescargar(v.version)} disabled={ocupado} aria-label={`Descargar versión ${v.version}`}>
                Descargar
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
