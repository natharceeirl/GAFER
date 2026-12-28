import { useState } from 'react';
import type { Personal } from '@gafer/contracts';
import { KeyRound, Pencil, Power, PowerOff } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActivarPersonal, useAsignarClavePersonal, useDesactivarPersonal, usePersonal } from '../api/use-personal';
import { AccionTabla } from '../components/AccionTabla';
import { DialogoClave } from '../components/DialogoClave';
import { ErrorLectura } from '../components/ErrorLectura';
import { etiquetaCargo, etiquetaEstadoActivo } from '../model/catalogos-etiquetas';
import { nombreCompleto } from '../model/personal-mapper';

interface Props {
  onNuevo: () => void;
  onEditar: (persona: Personal) => void;
  /** Registro recién guardado: va primero y resaltado. */
  resaltarId?: string | null;
}

/** Personal técnico y de supervisión (§7.6): consulta, alta, edición y activación. Solo el Administrador accede. */
export function PersonalSeccion({ onNuevo, onEditar, resaltarId = null }: Props) {
  const personal = usePersonal();
  const activar = useActivarPersonal();
  const desactivar = useDesactivarPersonal();
  const asignarClave = useAsignarClavePersonal();
  /** Persona cuya clave se está asignando. */
  const [conClave, setConClave] = useState<{ persona: Personal; disparador: HTMLButtonElement } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [personaPorDesactivar, setPersonaPorDesactivar] = useState<Personal | null>(null);

  if (personal.isPending) return <EstadoCargando mensaje="Cargando personal…" />;
  if (personal.isError) return <ErrorLectura error={personal.error} recurso="el personal" onReintentar={() => void personal.refetch()} />;

  const ocupado = activar.isPending || desactivar.isPending || asignarClave.isPending;

  function abrirClave(persona: Personal, disparador: HTMLButtonElement) {
    asignarClave.reset();
    setAviso(null);
    setConClave({ persona, disparador });
  }

  async function guardarClave(persona: Personal, clave: string) {
    try {
      await asignarClave.mutateAsync({ id: persona.id, clave });
      setConClave(null);
      const mensaje = `Clave de ${nombreCompleto(persona)} actualizada. Ya puede iniciar sesión con ella.`;
      setAviso(mensaje);
      toast.exito(mensaje);
    } catch (error) {
      toast.error(mensajeDeError(error));
    }
  }

  function cambiarEstado(persona: Personal) {
    const activo = persona.estado === 'ACTIVO';
    const mutacion = activo ? desactivar : activar;
    mutacion.mutate(persona.id, {
      onSuccess: () => toast.exito(activo ? 'Persona desactivada.' : 'Persona activada.'),
      onError: (error) => toast.error(mensajeDeError(error)),
    });
  }
  const error = activar.error ?? desactivar.error;

  return (
    <div className="mant-seccion mant-seccion--tabla">
      <div className="mant-barra">
        <p className="mant-barra__texto">
          Cada persona inicia sesión con su usuario: registre o edite a la persona y luego asigne o cambie su clave con «Asignar clave».
        </p>
        <Button type="button" variant="primary" onClick={onNuevo}>
          Nueva persona
        </Button>
      </div>
      {error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {mensajeDeError(error)}
        </p>
      ) : null}
      <DataTable
        resaltarId={resaltarId}
        recientes={{ valor: (p) => p.createdAt }}
        filas={personal.data}
        clave={(p) => p.id}
        columnas={[
          { id: 'nombre', etiqueta: 'Nombre', render: nombreCompleto, valorOrden: nombreCompleto },
          { id: 'dni', etiqueta: 'DNI', render: (p) => <span className="mant-tabla__mono">{p.dni}</span>, valorOrden: (p) => p.dni },
          { id: 'cargo', etiqueta: 'Cargo', render: (p) => etiquetaCargo(p.cargo), valorOrden: (p) => etiquetaCargo(p.cargo) },
          { id: 'usuario', etiqueta: 'Usuario', render: (p) => <span className="mant-tabla__mono">{p.usuario ?? '—'}</span>, valorOrden: (p) => p.usuario },
          { id: 'telefono', etiqueta: 'Teléfono', render: (p) => p.telefono, valorOrden: (p) => p.telefono },
          {
            id: 'estado',
            etiqueta: 'Estado',
            render: (p) => (
              <span className={`mant-estado mant-estado--${p.estado === 'ACTIVO' ? 'ok' : 'off'}`}>{etiquetaEstadoActivo(p.estado)}</span>
            ),
            valorOrden: (p) => etiquetaEstadoActivo(p.estado),
          },
          {
            id: 'acciones',
            etiqueta: 'Acciones',
            render: (p) => {
              const nombre = nombreCompleto(p);
              const activo = p.estado === 'ACTIVO';
              return (
                <div className="dt-acciones">
                  <AccionTabla icono={Pencil} etiqueta={`Editar a ${nombre}`} disabled={ocupado} onClick={() => onEditar(p)} />
                  <AccionTabla
                    icono={KeyRound}
                    etiqueta={`Asignar clave a ${nombre}`}
                    titulo={p.usuario ? undefined : 'Primero asígnele un usuario con «Editar».'}
                    disabled={ocupado || !p.usuario}
                    onClick={(evento) => abrirClave(p, evento.currentTarget)}
                  />
                  <AccionTabla
                    icono={activo ? PowerOff : Power}
                    etiqueta={`${activo ? 'Desactivar' : 'Activar'} a ${nombre}`}
                    disabled={ocupado}
                    onClick={() => activo ? setPersonaPorDesactivar(p) : cambiarEstado(p)}
                  />
                </div>
              );
            },
          },
        ]}
        busqueda={{
          placeholder: 'Buscar por nombre, DNI, usuario o cargo…',
          textoBusqueda: (p) => [nombreCompleto(p), p.dni, p.usuario, etiquetaCargo(p.cargo), p.telefono, etiquetaEstadoActivo(p.estado)].join(' '),
        }}
        ariaLabel="Personal"
        mensajeVacio={personal.data.length ? 'No hay personal que coincida con la búsqueda.' : 'Todavía no hay personal registrado.'}
      />
      {aviso ? <p className="mant-aviso" role="status">{aviso}</p> : null}
      {personaPorDesactivar && (
        <ConfirmDialog
          abierto
          titulo={`Desactivar a ${nombreCompleto(personaPorDesactivar)}`}
          mensaje="La persona quedará inactiva. Puede volver a activarla desde esta lista."
          etiquetaConfirmar="Desactivar"
          variante="peligro"
          onCancelar={() => setPersonaPorDesactivar(null)}
          onConfirmar={() => {
            cambiarEstado(personaPorDesactivar);
            setPersonaPorDesactivar(null);
          }}
        />
      )}
      {conClave?.persona.usuario ? (
        <DialogoClave
          nombre={nombreCompleto(conClave.persona)}
          usuario={conClave.persona.usuario}
          disparador={conClave.disparador}
          enviando={asignarClave.isPending}
          error={asignarClave.isError ? mensajeDeError(asignarClave.error) : null}
          onGuardar={(clave) => void guardarClave(conClave.persona, clave)}
          onCancelar={() => setConClave(null)}
        />
      ) : null}
    </div>
  );
}
