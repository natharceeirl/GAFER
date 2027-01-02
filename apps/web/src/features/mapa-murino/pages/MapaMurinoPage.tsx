import { useId, useState } from 'react';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { useSedes } from '../../cliente-expediente/api/use-sedes';
import { useSedeInicial } from '../api/use-mapa';
import { CargandoMapa, ErrorLecturaMapa } from '../components/EstadoConsultaMapa';
import { PlanosProyecto } from '../components/PlanosProyecto';
import './mapa-murino-page.css';
import { confirmarSalida } from '../../../shared/lib/cambios-sin-guardar';

export interface SeleccionMapa {
  clienteId: string;
  /** Sede (proyecto) del cliente; sin ella se abre la primera. */
  proyectoId?: string;
}

interface Props {
  seleccion: SeleccionMapa | null;
  onSeleccionar: (seleccion: SeleccionMapa) => void;
  rol: string;
  onAbrirDocumento?: (id: string) => void;
}

/** Mapa murino por sede (§5): hasta 20 planos por proyecto y, en cada plano, el mapa tal como quedó en cada visita. */
export function MapaMurinoPage({ seleccion, onSeleccionar, rol, onAbrirDocumento }: Props) {
  const clientes = useClientes();
  const lista = clientes.data ?? [];
  // Una elección de la persona o de otra pantalla manda siempre; sin ella se abre la primera sede con estaciones. Si esa
  // lectura falla o no hay ninguna, el primer cliente, como antes.
  const inicial = useSedeInicial(seleccion === null);
  const buscandoInicial = seleccion === null && inicial.isPending;
  const elegida: SeleccionMapa | null = seleccion ?? inicial.data ?? null;
  const cliente = buscandoInicial ? null : lista.find((c) => c.id === elegida?.clienteId) ?? lista[0] ?? null;
  const sedes = useSedes(cliente?.id ?? null);
  const listaSedes = sedes.data ?? [];
  const sede = listaSedes.find((s) => s.id === elegida?.proyectoId) ?? listaSedes[0] ?? null;
  const clienteCampo = useId();
  const sedeCampo = useId();
  /** GAF-102: el aura (tendencia de consumo, §5) es una capa opcional; por defecto se ve. El reporte la sigue. */
  const [aura, setAura] = useState(true);

  const selectores = !clientes.isPending && !clientes.isError && cliente ? (
    <div className="mapa-selectores">
      <div className="mapa-selectores__campo">
        <label htmlFor={clienteCampo}>Cliente</label>
        <Combobox
          id={clienteCampo}
          ariaLabel="Cliente"
          opciones={lista.map((c) => ({ valor: c.id, etiqueta: `${c.codigoCorto} · ${c.razonSocial}` }))}
          valor={cliente.id}
          onChange={(clienteId) => {
            if (clienteId && clienteId !== cliente.id) confirmarSalida(() => onSeleccionar({ clienteId }));
          }}
        />
      </div>
      <div className="mapa-selectores__campo">
        <label htmlFor={sedeCampo}>Sede</label>
        <Combobox
          id={sedeCampo}
          ariaLabel="Sede"
          opciones={listaSedes.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
          valor={sede?.id ?? ''}
          disabled={!sede || sedes.isError}
          onChange={(proyectoId) => {
            if (proyectoId && proyectoId !== sede?.id) confirmarSalida(() => onSeleccionar({ clienteId: cliente.id, proyectoId }));
          }}
        />
      </div>
    </div>
  ) : null;

  function contenido() {
    if (clientes.isPending || (buscandoInicial && !clientes.isError)) return <CargandoMapa mensaje="Cargando clientes…" />;
    if (clientes.isError) return <ErrorLecturaMapa error={clientes.error} recurso="los clientes" onReintentar={() => clientes.refetch()} />;
    if (!cliente) return <p className="mapa-aviso">Todavía no hay clientes registrados.</p>;
    if (sedes.isPending) return <CargandoMapa mensaje="Cargando sedes…" />;
    if (sedes.isError) return <ErrorLecturaMapa error={sedes.error} recurso="las sedes del cliente" onReintentar={() => sedes.refetch()} />;
    if (!sede) return <p className="mapa-aviso">Este cliente todavía no tiene sedes registradas.</p>;

    return (
      <PlanosProyecto
        key={sede.id}
        proyectoId={sede.id}
        rol={rol}
        aura={aura}
        onCambiarAura={setAura}
        onAbrirDocumento={onAbrirDocumento && ((id) => confirmarSalida(() => onAbrirDocumento(id)))}
      />
    );
  }

  return (
    <div className="mapa-page">
      <TicketHeader
        code={cliente && sede ? `${cliente.codigoCorto} · ${sede.nombre}` : 'MAPA MURINO'}
        title={cliente ? `Mapa murino · ${cliente.razonSocial}` : 'Mapa murino'}
        meta="Programa de control de roedores"
        subnav={selectores}
      />
      <div className="mapa-page__body">{contenido()}</div>
    </div>
  );
}
