import { useState } from 'react';
import type { Equipo, EstadoOperativoEquipo } from '@gafer/contracts';
import { Pencil } from 'lucide-react';
import { fechaCorta } from '../../../shared/lib/fecha';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useCambiarEstadoEquipo, useEquipos } from '../api/use-equipos';
import { AccionTabla } from '../components/AccionTabla';
import { ErrorLectura } from '../components/ErrorLectura';
import { ESTADOS_OPERATIVOS, etiquetaEstadoOperativo, etiquetaTipoEquipo } from '../model/catalogos-etiquetas';

interface Props {
  onNuevo: () => void;
  onEditar: (equipo: Equipo) => void;
  /** Registro recién guardado: va primero y resaltado. */
  resaltarId?: string | null;
}

const CLASE_ESTADO: Record<EstadoOperativoEquipo, string> = {
  OPERATIVO: 'ok',
  MANTENIMIENTO: 'warn',
  FUERA_SERVICIO: 'off',
};

/** Catálogo de equipos (§7.5): consulta, alta, edición y cambio del estado operativo. */
export function EquiposSeccion({ onNuevo, onEditar, resaltarId = null }: Props) {
  const equipos = useEquipos();
  const cambiarEstado = useCambiarEstadoEquipo();
  const [equipoPorDesactivar, setEquipoPorDesactivar] = useState<Equipo | null>(null);

  if (equipos.isPending) return <EstadoCargando mensaje="Cargando equipos…" />;
  if (equipos.isError) return <ErrorLectura error={equipos.error} recurso="los equipos" onReintentar={() => void equipos.refetch()} />;

  function guardarEstado(equipo: Equipo, estadoOperativo: EstadoOperativoEquipo) {
    cambiarEstado.mutate({ id: equipo.id, estadoOperativo }, {
      onSuccess: () => toast.exito('Estado operativo actualizado.'),
      onError: (error) => toast.error(mensajeDeError(error)),
    });
  }

  return (
    <div className="mant-seccion mant-seccion--tabla">
      <div className="mant-barra">
        <p className="mant-barra__texto">Un equipo fuera de servicio no se puede asignar a un servicio contratado.</p>
        <Button type="button" variant="primary" onClick={onNuevo}>
          Nuevo equipo
        </Button>
      </div>
      {cambiarEstado.error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {mensajeDeError(cambiarEstado.error)}
        </p>
      ) : null}
      <DataTable
        resaltarId={resaltarId}
        filas={equipos.data}
        clave={(e) => e.id}
        columnas={[
          { id: 'nombre', etiqueta: 'Equipo', render: (e) => e.nombre, valorOrden: (e) => e.nombre },
          { id: 'codigo', etiqueta: 'Código', render: (e) => <span className="mant-tabla__mono">{e.codigoInterno}</span>, valorOrden: (e) => e.codigoInterno },
          { id: 'tipo', etiqueta: 'Tipo', render: (e) => etiquetaTipoEquipo(e.tipo), valorOrden: (e) => etiquetaTipoEquipo(e.tipo) },
          { id: 'marca', etiqueta: 'Marca y modelo', render: (e) => e.marcaModelo ?? '—', valorOrden: (e) => e.marcaModelo },
          { id: 'proximo', etiqueta: 'Próx. mantenimiento', render: (e) => e.proximoMantenimiento ? fechaCorta(e.proximoMantenimiento) : '—', valorOrden: (e) => e.proximoMantenimiento },
          {
            id: 'estado',
            etiqueta: 'Estado',
            render: (e) => (
              <select
                className={`mant-estado-select mant-estado--${CLASE_ESTADO[e.estadoOperativo] ?? 'off'}`}
                aria-label={`Estado operativo de ${e.nombre}`}
                value={e.estadoOperativo}
                disabled={cambiarEstado.isPending}
                onChange={(ev) => {
                  const estado = ev.target.value as EstadoOperativoEquipo;
                  if (estado === 'FUERA_SERVICIO') setEquipoPorDesactivar(e);
                  else guardarEstado(e, estado);
                }}
              >
                {ESTADOS_OPERATIVOS.map((s) => (
                  <option key={s.codigo} value={s.codigo}>
                    {s.etiqueta}
                  </option>
                ))}
              </select>
            ),
            valorOrden: (e) => etiquetaEstadoOperativo(e.estadoOperativo),
          },
          {
            id: 'acciones',
            etiqueta: 'Acciones',
            render: (e) => (
              <div className="dt-acciones">
                <AccionTabla icono={Pencil} etiqueta={`Editar equipo ${e.nombre}`} disabled={cambiarEstado.isPending} onClick={() => onEditar(e)} />
              </div>
            ),
          },
        ]}
        busqueda={{
          placeholder: 'Buscar por equipo, código, tipo o marca…',
          textoBusqueda: (e) => [e.nombre, e.codigoInterno, etiquetaTipoEquipo(e.tipo), e.marcaModelo, etiquetaEstadoOperativo(e.estadoOperativo)].join(' '),
        }}
        ordenInicial={{ columnaId: 'codigo', direccion: 'desc' }}
        ariaLabel="Equipos"
        mensajeVacio={equipos.data.length ? 'No hay equipos que coincidan con la búsqueda.' : 'Todavía no hay equipos registrados.'}
      />
      {equipoPorDesactivar && (
        <ConfirmDialog
          abierto
          titulo={`Poner fuera de servicio a ${equipoPorDesactivar.nombre}`}
          mensaje="El equipo no se podrá asignar a un servicio contratado mientras esté fuera de servicio."
          etiquetaConfirmar="Poner fuera de servicio"
          variante="peligro"
          onCancelar={() => setEquipoPorDesactivar(null)}
          onConfirmar={() => {
            guardarEstado(equipoPorDesactivar, 'FUERA_SERVICIO');
            setEquipoPorDesactivar(null);
          }}
        />
      )}
    </div>
  );
}
