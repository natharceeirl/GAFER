import { useState } from 'react';
import { NOMBRES_BLOQUE_FORMULARIO, NOMBRES_TIPO_CAMPO, NOMBRES_TIPO_SERVICIO, type CampoPersonalizado } from '@gafer/contracts';
import { Pencil, Power, PowerOff } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarCampoPersonalizado, useCamposPersonalizados } from '../api/use-formulario-configurable';
import { AccionTabla } from '../components/AccionTabla';
import { CampoFormularioModal } from '../components/CampoFormularioModal';
import { ErrorLectura } from '../components/ErrorLectura';

function nombreServicio(campo: CampoPersonalizado) {
  return campo.tipoServicio ? NOMBRES_TIPO_SERVICIO[campo.tipoServicio] : 'Todos los servicios';
}

function detalleTipo(campo: CampoPersonalizado) {
  const tipo = NOMBRES_TIPO_CAMPO[campo.tipo];
  return campo.tipo === 'LISTA' ? `${tipo}: ${campo.opciones.join(', ')}` : tipo;
}

export function CamposFormularioSeccion() {
  const campos = useCamposPersonalizados();
  const actualizar = useActualizarCampoPersonalizado();
  const [editor, setEditor] = useState<{ campo: CampoPersonalizado | null; disparador: HTMLButtonElement } | null>(null);
  const [campoPorDesactivar, setCampoPorDesactivar] = useState<CampoPersonalizado | null>(null);

  if (campos.isPending) return <EstadoCargando mensaje="Cargando campos…" />;
  if (campos.isError) return <ErrorLectura error={campos.error} recurso="los campos del formulario" onReintentar={() => void campos.refetch()} />;

  function guardarEstado(campo: CampoPersonalizado, activo: boolean) {
    actualizar.mutate({ id: campo.id, cambios: { activo } }, {
      onSuccess: () => {
        setCampoPorDesactivar(null);
        toast.exito(activo ? 'Campo activado.' : 'Campo desactivado.');
      },
      onError: (error) => toast.error(mensajeDeError(error)),
    });
  }

  return (
    <div className="mant-seccion mant-seccion--tabla">
      <p className="mant-barra__texto">
        Campos adicionales que el técnico llena en el bloque elegido del formulario de campo. Los cambios valen para las visitas nuevas; lo ya
        registrado no cambia.
      </p>
      <DataTable
        filas={campos.data}
        clave={(campo) => campo.id}
        columnas={[
          { id: 'etiqueta', etiqueta: 'Campo', render: (campo) => campo.etiqueta, valorOrden: (campo) => campo.etiqueta },
          {
            id: 'bloque', etiqueta: 'Bloque',
            render: (campo) => NOMBRES_BLOQUE_FORMULARIO[campo.bloque],
            valorOrden: (campo) => NOMBRES_BLOQUE_FORMULARIO[campo.bloque],
          },
          { id: 'servicio', etiqueta: 'Servicio', render: nombreServicio, valorOrden: nombreServicio },
          { id: 'tipo', etiqueta: 'Tipo', render: detalleTipo, valorOrden: detalleTipo },
          {
            id: 'requerido', etiqueta: 'Obligatorio',
            render: (campo) => campo.requerido ? 'Sí' : 'No',
            valorOrden: (campo) => Number(campo.requerido),
          },
          {
            id: 'estado', etiqueta: 'Estado',
            render: (campo) => (
              <span className={`mant-estado mant-estado--${campo.activo ? 'ok' : 'off'}`}>
                {campo.activo ? 'Activo' : 'Inactivo'}
              </span>
            ),
            valorOrden: (campo) => campo.activo ? 'Activo' : 'Inactivo',
          },
          {
            id: 'acciones', etiqueta: 'Acciones',
            render: (campo) => (
              <div className="dt-acciones">
                <AccionTabla
                  icono={Pencil}
                  etiqueta={`Editar ${campo.etiqueta}`}
                  disabled={actualizar.isPending}
                  onClick={(evento) => setEditor({ campo, disparador: evento.currentTarget })}
                />
                {campo.activo ? (
                  <AccionTabla
                    icono={PowerOff}
                    etiqueta={`Desactivar ${campo.etiqueta}`}
                    disabled={actualizar.isPending}
                    onClick={() => setCampoPorDesactivar(campo)}
                  />
                ) : (
                  <AccionTabla
                    icono={Power}
                    etiqueta={`Activar ${campo.etiqueta}`}
                    disabled={actualizar.isPending}
                    onClick={() => guardarEstado(campo, true)}
                  />
                )}
              </div>
            ),
          },
        ]}
        busqueda={{
          placeholder: 'Buscar por campo, bloque, servicio o tipo…',
          textoBusqueda: (campo) => [campo.etiqueta, NOMBRES_BLOQUE_FORMULARIO[campo.bloque], nombreServicio(campo), detalleTipo(campo)].join(' '),
        }}
        accionesToolbar={(
          <Button type="button" disabled={actualizar.isPending} onClick={(evento) => setEditor({ campo: null, disparador: evento.currentTarget })}>
            Nuevo campo
          </Button>
        )}
        ariaLabel="Campos del formulario"
        mensajeVacio={campos.data.length ? 'No hay campos que coincidan con la búsqueda.' : 'Aún no hay campos agregados al formulario.'}
      />
      {editor && (
        <CampoFormularioModal {...editor} campos={campos.data} onCerrar={() => setEditor(null)} />
      )}
      {campoPorDesactivar && (
        <ConfirmDialog
          abierto
          titulo={`Desactivar ${campoPorDesactivar.etiqueta}`}
          mensaje="Las visitas nuevas no pedirán este campo. Las inspecciones existentes conservarán sus valores guardados. Puede reactivarlo en cualquier momento."
          etiquetaConfirmar="Desactivar"
          variante="peligro"
          cargando={actualizar.isPending}
          onCancelar={() => setCampoPorDesactivar(null)}
          onConfirmar={() => guardarEstado(campoPorDesactivar, false)}
        />
      )}
    </div>
  );
}
