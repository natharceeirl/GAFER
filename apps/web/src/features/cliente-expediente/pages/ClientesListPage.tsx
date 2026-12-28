import { useState } from 'react';
import { Eye, Pencil, Power, PowerOff } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { Badge } from '../../../shared/ui/atoms/Badge';
import { Button } from '../../../shared/ui/atoms/Button';
import { EstadoCargando, EstadoError } from '../components/EstadoConsulta';
import type { ClienteListado } from '../model/cliente-mapper';
import { ETIQUETA_ESTADO } from '../model/catalogos-servicio';
import './clientes-list-page.css';

function diasHasta(fecha: string | null): number | null {
  if (!fecha) return null;
  return Math.round((new Date(`${fecha}T00:00:00`).getTime() - Date.now()) / 86_400_000);
}

function formatearFecha(fecha: string | null): string {
  if (!fecha) return '—';
  return new Date(`${fecha}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

interface Props {
  clientes: ClienteListado[];
  cargando: boolean;
  /** Mensaje del error de la consulta; `null` si no falló. */
  error: string | null;
  onReintentar: () => void;
  onAbrirCliente: (cliente: ClienteListado) => void;
  onEditarCliente?: (cliente: ClienteListado) => void;
  onCambiarEstadoCliente?: (cliente: ClienteListado, activar: boolean) => void;
  cambiandoEstado?: boolean;
  /** Spec §12: solo el Administrador crea clientes (§7.1 lo contradice; se sigue la tabla de roles). */
  puedeCrearCliente: boolean;
  onNuevoCliente: () => void;
  /** Cliente recién registrado: va primero y resaltado. */
  resaltarId?: string | null;
}

export function ClientesListPage({
  clientes, cargando, error, onReintentar, onAbrirCliente, onEditarCliente, onCambiarEstadoCliente,
  cambiandoEstado = false, puedeCrearCliente, onNuevoCliente, resaltarId = null,
}: Props) {
  const [clienteADesactivar, setClienteADesactivar] = useState<ClienteListado | null>(null);

  const columnas: ColumnaTabla<ClienteListado>[] = [
    {
      id: 'razonSocial',
      etiqueta: 'Cliente',
      valorOrden: (c) => c.razonSocial,
      render: (c) => (
        <div className="clientes-tabla__cliente">
          <strong>{c.razonSocial}</strong>
          <span className="clientes-tabla__codigo tabular">{c.codigoCorto} · RUC {c.ruc}</span>
        </div>
      ),
    },
    { id: 'giro', etiqueta: 'Giro', valorOrden: (c) => c.giro, render: (c) => c.giro },
    {
      id: 'ultimoServicio',
      etiqueta: 'Último servicio',
      valorOrden: (c) => c.ultimoServicio,
      render: (c) => <span className="tabular">{formatearFecha(c.ultimoServicio)}</span>,
    },
    {
      id: 'proximoVencimiento',
      etiqueta: 'Vencimiento',
      valorOrden: (c) => c.proximoVencimiento,
      render: (c) => {
        const dias = diasHasta(c.proximoVencimiento);
        const variante = dias !== null && dias < 15 ? 'urgente' : dias !== null && dias < 45 ? 'atencion' : 'normal';
        return <span className={`clientes-tabla__venc--${variante} tabular`}>{formatearFecha(c.proximoVencimiento)}</span>;
      },
    },
    {
      id: 'estado',
      etiqueta: 'Estado',
      valorOrden: (c) => ETIQUETA_ESTADO[c.estado],
      render: (c) => <Badge color={c.estado === 'ACTIVO' ? 'VERDE' : 'SIN_COLOR'}>{ETIQUETA_ESTADO[c.estado]}</Badge>,
    },
    {
      id: 'acciones',
      etiqueta: 'Acciones',
      ancho: '1%',
      render: (c) => {
        const activo = c.estado === 'ACTIVO';
        const accion = activo ? 'Desactivar cliente' : 'Reactivar cliente';
        const IconoEstado = activo ? PowerOff : Power;
        return (
          <div className="dt-acciones">
            <button
              type="button"
              aria-label={`Ver expediente de ${c.razonSocial}`}
              title="Ver expediente"
              onClick={() => onAbrirCliente(c)}
            >
              <Eye size={18} aria-hidden="true" />
            </button>
            {onEditarCliente ? (
              <button
                type="button"
                aria-label={`Editar ficha de ${c.codigoCorto}`}
                title="Editar ficha"
                onClick={() => onEditarCliente(c)}
              >
                <Pencil size={18} aria-hidden="true" />
              </button>
            ) : null}
            {onCambiarEstadoCliente ? (
              <button
                type="button"
                aria-label={`${accion} ${c.razonSocial}`}
                title={accion}
                disabled={cambiandoEstado}
                onClick={() => activo ? setClienteADesactivar(c) : onCambiarEstadoCliente(c, true)}
              >
                <IconoEstado size={18} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="clientes-page">
      <TicketHeader
        code={`${clientes.length} ${clientes.length === 1 ? 'CLIENTE' : 'CLIENTES'}`}
        title="Cartera de clientes"
        meta="Administrador · Supervisor"
        action={puedeCrearCliente ? <Button onClick={onNuevoCliente}>Nuevo cliente</Button> : undefined}
      />

      <div className="clientes-page__body">
        {cargando ? <EstadoCargando mensaje="Cargando clientes…" /> : null}
        {error ? <EstadoError mensaje={error} onReintentar={onReintentar} /> : null}

        {!cargando && !error ? (
          <DataTable
            filas={clientes}
            clave={(c) => c.id}
            columnas={columnas}
            busqueda={{
              placeholder: 'Buscar por razón social, código o RUC…',
              textoBusqueda: (c) => [c.razonSocial, c.codigoCorto, c.ruc, c.giro].join(' '),
            }}
            ordenInicial={{ columnaId: 'razonSocial', direccion: 'asc' }}
            recientes={{ valor: (c) => c.creadoEn }}
            resaltarId={resaltarId}
            mensajeVacio={clientes.length === 0 ? 'Aún no hay clientes registrados.' : 'Ningún cliente coincide con la búsqueda.'}
            ariaLabel="Cartera de clientes"
          />
        ) : null}
      </div>
      {clienteADesactivar && onCambiarEstadoCliente ? (
        <ConfirmDialog
          abierto
          variante="peligro"
          titulo="Desactivar cliente"
          mensaje={`¿Desactivar a «${clienteADesactivar.razonSocial}»? Es una baja lógica: el historial de visitas, reportes y certificados se conserva y podrá reactivarlo cuando lo necesite.`}
          etiquetaConfirmar="Desactivar"
          onCancelar={() => setClienteADesactivar(null)}
          onConfirmar={() => {
            setClienteADesactivar(null);
            onCambiarEstadoCliente(clienteADesactivar, false);
          }}
        />
      ) : null}
    </div>
  );
}
