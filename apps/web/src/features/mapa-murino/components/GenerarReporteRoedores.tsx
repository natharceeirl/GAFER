import { useRef } from 'react';
import { fechaCorta } from '../../../shared/lib/fecha';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi } from '../../../shared/api/errores';
import { useCrearReporteRoedores } from '../../documentos/api/use-documentos';
import { puedeCrearPlanos } from '../model/mapa-mapper';
import { toast } from '../../../shared/lib/toast';
import { AYUDA_REPORTE_ROEDORES } from '../../documentos/model/documento-mapper';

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
  /** GAF-102: si el reporte dibuja el aura (la misma capa que se ve en el mapa). Por defecto, sí. */
  incluirAura?: boolean;
  /** Abre en Documentos el reporte que la visita ya tiene. */
  onAbrirDocumento?: (id: string) => void;
}

/**
 * GAF-63: genera el Reporte de Inspección de Roedores de la sede con la visita que se ve en el mapa o, si no hay una
 * elegida, con su última visita registrada. Lo hacen
 * Administración y Supervisión (las mismas que gestionan los planos); el reporte queda en revisión y su PDF se genera
 * al aprobarlo. Una visita tiene un solo reporte vigente: si ya existe, se ofrece abrirlo (H-008).
 */
export function GenerarReporteRoedores({ proyectoId, rol, visita = null, incluirAura = true, onAbrirDocumento }: Props) {
  const generar = useCrearReporteRoedores();
  /** El botón se deshabilita al volver a dibujar; esto detiene el segundo clic de un doble clic. */
  const enviando = useRef(false);
  if (!puedeCrearPlanos(rol)) return null;

  // Al elegir otra visita en el mapa, el error de la anterior ya no aplica.
  const error = generar.variables?.visitaId === visita?.id ? generar.error : null;
  const existente = error instanceof ErrorApi && error.codigo === 'REPORTE_YA_EXISTE' ? error.documentoId : undefined;

  return (
    <div className="mapa-reporte">
      <Button
        type="button"
        variant="secondary"
        disabled={generar.isPending}
        onClick={() => {
          if (enviando.current) return;
          enviando.current = true;
          generar.mutate(
            { proyectoId, ...(visita ? { visitaId: visita.id } : {}), ...(incluirAura ? {} : { incluirAura: false }) },
            {
              onSuccess: (creado) =>
                toast.exito(
                  creado.codigo
                    ? `Reporte ${creado.codigo} (visita del ${fechaCorta(creado.fechaVisita)}) creado y enviado a revisión. Su PDF se genera al aprobarlo.`
                    : `Reporte de la visita del ${fechaCorta(creado.fechaVisita)} creado y enviado a revisión. Recibirá su número y su PDF al aprobarlo.`,
                ),
              onSettled: () => {
                enviando.current = false;
              },
            },
          );
        }}
      >
        {generar.isPending
          ? 'Generando reporte…'
          : `Generar reporte de roedores${
              [visita ? `visita del ${fechaCorta(visita.fecha)}` : '', incluirAura ? '' : 'sin aura']
                .filter(Boolean)
                .map((s, i, todas) => (i === 0 ? ' (' : '') + s + (i === todas.length - 1 ? ')' : ''))
                .join(', ')
            }`}
      </Button>
      <p className="mapa-reporte__ayuda">{AYUDA_REPORTE_ROEDORES}</p>
      {error ? (
        <div className="mapa-aviso mapa-aviso--error" role="alert">
          <p>{error instanceof ErrorApi ? error.message : 'No se pudo generar el reporte de roedores.'}</p>
          {existente && onAbrirDocumento ? (
            <Button type="button" variant="secondary" onClick={() => onAbrirDocumento(existente)}>
              Abrir el reporte
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
