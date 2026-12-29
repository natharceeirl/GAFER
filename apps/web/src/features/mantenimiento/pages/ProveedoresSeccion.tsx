import { useState } from 'react';
import type { Proveedor } from '@gafer/contracts';
import { Pencil, Power, PowerOff } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarProveedor, useProveedores } from '../api/use-proveedores';
import { AccionTabla } from '../components/AccionTabla';
import { ErrorLectura } from '../components/ErrorLectura';
import { etiquetaEstadoActivo } from '../model/catalogos-etiquetas';

interface Props {
  onNuevo: () => void;
  onEditar: (proveedor: Proveedor) => void;
  /** Registro recién guardado: va primero y resaltado. */
  resaltarId?: string | null;
}

/** Catálogo de proveedores de insumos: consulta, alta, edición y activación. No se borran: se desactivan. */
export function ProveedoresSeccion({ onNuevo, onEditar, resaltarId = null }: Props) {
  const proveedores = useProveedores();
  const actualizar = useActualizarProveedor();
  const [porDesactivar, setPorDesactivar] = useState<Proveedor | null>(null);

  if (proveedores.isPending) return <EstadoCargando mensaje="Cargando proveedores…" />;
  if (proveedores.isError) return <ErrorLectura error={proveedores.error} recurso="los proveedores" onReintentar={() => void proveedores.refetch()} />;

  function cambiarEstado({ id, estado }: Proveedor) {
    const nuevo = estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
    actualizar.mutate({ id, cambios: { estado: nuevo } }, {
      onSuccess: () => toast.exito(nuevo === 'ACTIVO' ? 'Proveedor activado.' : 'Proveedor desactivado.'),
    });
  }

  return (
    <div className="mant-seccion mant-seccion--tabla">
      <div className="mant-barra">
        <p className="mant-barra__texto">Los proveedores activos se ofrecen al registrar una entrada de inventario y en la ficha del insumo.</p>
        <Button type="button" variant="primary" onClick={onNuevo}>
          Nuevo proveedor
        </Button>
      </div>
      {actualizar.error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {mensajeDeError(actualizar.error)}
        </p>
      ) : null}
      <DataTable
        resaltarId={resaltarId}
        filas={proveedores.data}
        clave={(p) => p.id}
        columnas={[
          { id: 'razon', etiqueta: 'Razón social', render: (p) => p.razonSocial, valorOrden: (p) => p.razonSocial },
          { id: 'ruc', etiqueta: 'RUC', render: (p) => (p.ruc ? <span className="mant-tabla__mono">{p.ruc}</span> : '—'), valorOrden: (p) => p.ruc ?? null },
          { id: 'contacto', etiqueta: 'Contacto', render: (p) => p.contactoNombre ?? '—', valorOrden: (p) => p.contactoNombre ?? null },
          { id: 'telefono', etiqueta: 'Teléfono', render: (p) => p.contactoTelefono ?? '—', valorOrden: (p) => p.contactoTelefono ?? null },
          { id: 'correo', etiqueta: 'Correo', render: (p) => p.contactoCorreo ?? '—', valorOrden: (p) => p.contactoCorreo ?? null },
          {
            id: 'estado',
            etiqueta: 'Estado',
            render: (p) => <span className={`mant-estado mant-estado--${p.estado === 'ACTIVO' ? 'ok' : 'off'}`}>{etiquetaEstadoActivo(p.estado)}</span>,
            valorOrden: (p) => etiquetaEstadoActivo(p.estado),
          },
          {
            id: 'acciones',
            etiqueta: 'Acciones',
            render: (p) => (
              <div className="dt-acciones">
                <AccionTabla icono={Pencil} etiqueta={`Editar proveedor ${p.razonSocial}`} disabled={actualizar.isPending} onClick={() => onEditar(p)} />
                <AccionTabla
                  icono={p.estado === 'ACTIVO' ? PowerOff : Power}
                  etiqueta={`${p.estado === 'ACTIVO' ? 'Desactivar' : 'Activar'} proveedor ${p.razonSocial}`}
                  disabled={actualizar.isPending}
                  onClick={() => (p.estado === 'ACTIVO' ? setPorDesactivar(p) : cambiarEstado(p))}
                />
              </div>
            ),
          },
        ]}
        busqueda={{
          placeholder: 'Buscar por razón social, RUC o contacto…',
          textoBusqueda: (p) => [p.razonSocial, p.ruc, p.contactoNombre, p.contactoTelefono, p.contactoCorreo, etiquetaEstadoActivo(p.estado)].join(' '),
        }}
        ordenInicial={{ columnaId: 'razon', direccion: 'asc' }}
        ariaLabel="Proveedores"
        mensajeVacio={proveedores.data.length ? 'No hay proveedores que coincidan con la búsqueda.' : 'Todavía no hay proveedores registrados.'}
      />
      {porDesactivar && (
        <ConfirmDialog
          abierto
          titulo={`Desactivar proveedor ${porDesactivar.razonSocial}`}
          mensaje="Dejará de ofrecerse al registrar entradas nuevas. Las entradas ya registradas no cambian y puede volver a activarlo desde esta lista."
          etiquetaConfirmar="Desactivar"
          variante="peligro"
          onCancelar={() => setPorDesactivar(null)}
          onConfirmar={() => {
            cambiarEstado(porDesactivar);
            setPorDesactivar(null);
          }}
        />
      )}
    </div>
  );
}
