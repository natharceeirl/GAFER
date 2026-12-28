import { useCallback, useState } from 'react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { useSedes } from '../../cliente-expediente/api/use-sedes';
import { CargandoMapa, ErrorLecturaMapa } from '../components/EstadoConsultaMapa';
import { PlanosProyecto } from '../components/PlanosProyecto';
import { GenerarReporteRoedores, type VisitaElegida } from '../components/GenerarReporteRoedores';
import './mapa-murino-page.css';

export interface SeleccionMapa {
  clienteId: string;
  /** Sede (proyecto) del cliente; sin ella se abre la primera. */
  proyectoId?: string;
  /** Spec §4: visita que se muestra al abrir (p. ej. la de un reporte de roedores a corregir); sin ella, la última. */
  visitaId?: string;
}

interface Props {
  seleccion: SeleccionMapa | null;
  onSeleccionar: (seleccion: SeleccionMapa) => void;
  rol: string;
}

/** Mapa murino por sede (§5): hasta 20 planos por proyecto y, en cada plano, el mapa tal como quedó en cada visita. */
export function MapaMurinoPage({ seleccion, onSeleccionar, rol }: Props) {
  const clientes = useClientes();
  const lista = clientes.data ?? [];
  const cliente = lista.find((c) => c.id === seleccion?.clienteId) ?? lista[0] ?? null;
  const sedes = useSedes(cliente?.id ?? null);
  const listaSedes = sedes.data ?? [];
  const sede = listaSedes.find((s) => s.id === seleccion?.proyectoId) ?? listaSedes[0] ?? null;
  const sedeId = sede?.id ?? null;
  /** Visita que se ve en el mapa, con su sede: el reporte de roedores se genera con ella (GAF-63). */
  const [visitaVista, setVisitaVista] = useState<(VisitaElegida & { proyectoId: string }) | null>(null);
  /** GAF-102: el aura (tendencia de consumo, §5) es una capa opcional; por defecto se ve. El reporte la sigue. */
  const [aura, setAura] = useState(true);
  const alVerVisita = useCallback(
    (visita: VisitaElegida | null) => setVisitaVista(visita && sedeId ? { ...visita, proyectoId: sedeId } : null),
    [sedeId],
  );

  function contenido() {
    if (clientes.isPending) return <CargandoMapa mensaje="Cargando clientes…" />;
    if (clientes.isError) return <ErrorLecturaMapa error={clientes.error} recurso="los clientes" onReintentar={() => clientes.refetch()} />;
    if (!cliente) return <p className="mapa-aviso">Todavía no hay clientes registrados.</p>;

    return (
      <>
        <div className="mapa-selectores">
          <label className="mapa-selector">
            <span>Cliente</span>
            <select value={cliente.id} onChange={(e) => onSeleccionar({ clienteId: e.target.value })}>
              {lista.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.codigoCorto} · {c.razonSocial}
                </option>
              ))}
            </select>
          </label>
          {sede ? (
            <label className="mapa-selector">
              <span>Sede</span>
              <select value={sede.id} onChange={(e) => onSeleccionar({ clienteId: cliente.id, proyectoId: e.target.value })}>
                {listaSedes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        {sedes.isPending ? (
          <CargandoMapa mensaje="Cargando sedes…" />
        ) : sedes.isError ? (
          <ErrorLecturaMapa error={sedes.error} recurso="las sedes del cliente" onReintentar={() => sedes.refetch()} />
        ) : !sede ? (
          <p className="mapa-aviso">Este cliente todavía no tiene sedes registradas.</p>
        ) : (
          <>
            <GenerarReporteRoedores
              key={`reporte-${sede.id}`}
              proyectoId={sede.id}
              rol={rol}
              visita={visitaVista?.proyectoId === sede.id ? { id: visitaVista.id, fecha: visitaVista.fecha } : null}
              incluirAura={aura}
            />
            <PlanosProyecto
              key={sede.id}
              proyectoId={sede.id}
              rol={rol}
              onVisitaVista={alVerVisita}
              aura={aura}
              onCambiarAura={setAura}
              visitaInicialId={seleccion?.proyectoId === sede.id ? seleccion.visitaId : undefined}
            />
          </>
        )}
      </>
    );
  }

  return (
    <div className="mapa-page">
      <TicketHeader
        code={cliente && sede ? `${cliente.codigoCorto} · ${sede.nombre}` : 'MAPA MURINO'}
        title={cliente ? `Mapa murino · ${cliente.razonSocial}` : 'Mapa murino'}
        meta="Programa de control de roedores"
      />
      <div className="mapa-page__body">{contenido()}</div>
    </div>
  );
}
