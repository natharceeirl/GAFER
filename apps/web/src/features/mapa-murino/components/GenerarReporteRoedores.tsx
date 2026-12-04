import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi } from '../../../shared/api/errores';
import { useCrearReporteRoedores } from '../../documentos/api/use-documentos';
import { puedeCrearPlanos } from '../model/mapa-mapper';

/** Visita que se está viendo en el mapa. */
export interface VisitaElegida {
  id: string;
  fecha: string;
}

interface Props {
  proyectoId: string;
  rol: string;
  /** Visita elegida en el mapa; sin ella, el servidor toma la última visita con estaciones registradas. */
  visita?: VisitaElegida | null;
}

const fechaCorta = (f: string) => f.split('-').reverse().join('/');

/**
 * GAF-63: genera el Reporte de Inspección de Roedores de la sede con la visita que se ve en el mapa o, si no hay una
 * elegida, con su última visita registrada. Lo hacen
 * Administración y Supervisión (las mismas que gestionan los planos); el reporte queda en revisión y su PDF se genera
 * al aprobarlo.
 */
export function GenerarReporteRoedores({ proyectoId, rol, visita = null }: Props) {
  const generar = useCrearReporteRoedores();
  if (!puedeCrearPlanos(rol)) return null;

  return (
    <div className="mapa-reporte">
      <Button
        type="button"
        variant="secondary"
        disabled={generar.isPending}
        onClick={() => generar.mutate(visita ? { proyectoId, visitaId: visita.id } : { proyectoId })}
      >
        {generar.isPending
          ? 'Generando reporte…'
          : visita
            ? `Generar reporte de roedores (visita del ${fechaCorta(visita.fecha)})`
            : 'Generar reporte de roedores'}
      </Button>
      {generar.isSuccess ? (
        <p className="mapa-aviso" role="status">
          Reporte {generar.data.codigo} (visita del {fechaCorta(generar.data.fechaVisita)}) creado y enviado a revisión. Su PDF se genera al
          aprobarlo.
        </p>
      ) : null}
      {generar.isError ? (
        <p className="mapa-aviso mapa-aviso--error" role="alert">
          {generar.error instanceof ErrorApi ? generar.error.message : 'No se pudo generar el reporte de roedores.'}
        </p>
      ) : null}
    </div>
  );
}
