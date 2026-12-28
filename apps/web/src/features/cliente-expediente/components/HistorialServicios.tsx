import { useState } from 'react';
import type { HistorialServiciosQuery, OrdenHistorial, TipoServicio } from '@gafer/contracts';
import { FoldPanel } from '../../../shared/ui/molecules/FoldPanel';
import { Button } from '../../../shared/ui/atoms/Button';
import { Filtro } from '../../estadisticas/components/Graficos';
import { opcionesTipoServicio, TODOS } from '../../estadisticas/model/filtros';
import { useHistorialServicios } from '../api/use-expediente';
import { nombreTipoServicio } from '../model/catalogos-servicio';
import { paginaDelHistorial } from '../model/expediente';
import { EstadoCargando, EstadoError } from './EstadoConsulta';
import '../../estadisticas/components/graficos.css';

/** Servicios por página del historial. */
const POR_PAGINA = 20;

const ORDENES: Array<{ valor: OrdenHistorial; texto: string }> = [
  { valor: 'fecha', texto: 'Fecha de servicio' },
  { valor: 'servicio', texto: 'Servicio realizado' },
];

const fechaCorta = (f: string) =>
  new Date(`${f}T00:00:00`).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

interface Props {
  clienteId: string;
  /** Sedes del cliente para el filtro por proyecto. */
  proyectos: Array<{ id: string; nombre: string }>;
  abiertoInicial?: boolean;
}

/**
 * Expediente digital acumulativo (spec §1 y §3): todos los servicios ejecutados del cliente, sin límite de fechas,
 * paginados y ordenados por fecha de servicio o por servicio realizado, con filtros de proyecto y tipo de servicio.
 */
export function HistorialServicios({ clienteId, proyectos, abiertoInicial = false }: Props) {
  const [consulta, setConsulta] = useState<HistorialServiciosQuery>({
    orden: 'fecha',
    limit: POR_PAGINA,
    offset: 0,
  });
  /** La lista y sus filtros se dibujan al abrir el panel; el total ya se conoce para el rótulo. */
  const [abierto, setAbierto] = useState(abiertoInicial);
  const historial = useHistorialServicios(clienteId, consulta);
  const datos = historial.data;
  const pagina = datos ? paginaDelHistorial(datos) : null;

  /** Un filtro u orden nuevo vuelve a la primera página. */
  function filtrar(cambios: Partial<HistorialServiciosQuery>) {
    setConsulta((c) => {
      const siguiente = { ...c, ...cambios, offset: 0 };
      if (!siguiente.proyectoId) delete siguiente.proyectoId;
      if (!siguiente.tipoServicio) delete siguiente.tipoServicio;
      return siguiente;
    });
  }

  return (
    <FoldPanel label={datos ? `Historial de servicios (${datos.total})` : 'Historial de servicios'} defaultOpen={abiertoInicial} onToggle={setAbierto}>
      {abierto ? (
        <>
          <div className="graf-filtros expediente-historial__filtros">
            <Filtro
              id="hist-orden"
              etiqueta="Ordenar por"
              valor={consulta.orden}
              opciones={ORDENES}
              onCambiar={(v) => filtrar({ orden: v as OrdenHistorial })}
            />
            <Filtro
              id="hist-proyecto"
              etiqueta="Proyecto"
              valor={consulta.proyectoId ?? TODOS}
              opciones={[{ valor: TODOS, texto: 'Todos' }, ...proyectos.map((p) => ({ valor: p.id, texto: p.nombre }))]}
              onCambiar={(v) => filtrar({ proyectoId: v || undefined })}
            />
            <Filtro
              id="hist-tipo"
              etiqueta="Tipo de servicio"
              valor={consulta.tipoServicio ?? TODOS}
              opciones={opcionesTipoServicio()}
              onCambiar={(v) =>
                filtrar({
                  tipoServicio: (v || undefined) as TipoServicio | undefined,
                })
              }
            />
          </div>

          {historial.isPending ? (
            <EstadoCargando mensaje="Cargando el historial de servicios…" />
          ) : historial.isError ? (
            <EstadoError mensaje="No se pudo cargar el historial de servicios." onReintentar={() => void historial.refetch()} />
          ) : !datos || datos.total === 0 ? (
            <p className="expediente-vacio">Sin servicios ejecutados con estos filtros.</p>
          ) : (
            <>
              <ul className="expediente-historial" aria-label="Historial de servicios">
                {datos.items.map((h) => (
                  <li key={h.inspeccionId}>
                    <div className="expediente-historial__fila">
                      <span className="expediente-historial__fecha tabular">{fechaCorta(h.fecha)}</span>
                      <span className="expediente-historial__tipo" title={nombreTipoServicio(h.tipoServicio)}>
                        {h.tipoServicio}
                      </span>
                      <span className="expediente-historial__proyecto">{h.proyectoNombre}</span>
                      <span className="expediente-historial__tecnico">{h.tecnicos.length > 0 ? h.tecnicos.join(', ') : '—'}</span>
                      <span className="expediente-historial__doc">
                        {h.documentoCodigo ?? (h.documentoId ? 'Informe sin número' : h.codigoInspeccion)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {pagina ? (
                <div className="expediente-historial__paginas">
                  <span className="tabular">{`Servicios ${pagina.desde} a ${pagina.hasta} de ${datos.total}`}</span>
                  <span className="expediente-historial__botones">
                    <Button
                      variant="secondary"
                      aria-label="Página anterior"
                      disabled={pagina.anterior === null || historial.isFetching}
                      onClick={() =>
                        pagina.anterior !== null &&
                        setConsulta((c) => ({
                          ...c,
                          offset: pagina.anterior as number,
                        }))
                      }
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="secondary"
                      aria-label="Página siguiente"
                      disabled={pagina.siguiente === null || historial.isFetching}
                      onClick={() =>
                        pagina.siguiente !== null &&
                        setConsulta((c) => ({
                          ...c,
                          offset: pagina.siguiente as number,
                        }))
                      }
                    >
                      Siguiente
                    </Button>
                  </span>
                </div>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </FoldPanel>
  );
}
