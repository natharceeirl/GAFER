import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  BloqueFormularioSchema,
  NOMBRES_BLOQUE_FORMULARIO,
  NOMBRES_TIPO_CAMPO,
  NOMBRES_TIPO_SERVICIO,
  TipoCampoPersonalizadoSchema,
  TipoServicioSchema,
  type BloqueFormulario,
  type CampoPersonalizado,
  type TipoCampoPersonalizado,
  type TipoServicio,
} from '@gafer/contracts';
import { X } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque, Campo } from '../../../shared/ui/molecules/FormFields';
import { useActualizarCampoPersonalizado, useCrearCampoPersonalizado } from '../api/use-formulario-configurable';
import { AccionTabla } from './AccionTabla';
import { MENSAJE_CERRAR_VENTANA, confirmarSalida, useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  campo: CampoPersonalizado | null;
  campos: CampoPersonalizado[];
  disparador: HTMLButtonElement;
  onCerrar: () => void;
}

interface Borrador {
  etiqueta: string;
  tipoServicio: TipoServicio | '';
  bloque: BloqueFormulario;
  tipo: TipoCampoPersonalizado;
  requerido: boolean;
  opciones: string;
}

export function CampoFormularioModal({ campo, campos, disparador, onCerrar }: Props) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const entradaNombre = useRef<HTMLInputElement>(null);
  const [borrador, setBorrador] = useState<Borrador>(() => ({
    etiqueta: campo?.etiqueta ?? '',
    tipoServicio: campo?.tipoServicio ?? '',
    bloque: campo?.bloque ?? 'DIAGNOSTICO',
    tipo: campo?.tipo ?? 'TEXTO',
    requerido: campo?.requerido ?? false,
    opciones: campo?.opciones.join('\n') ?? '',
  }));
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const crear = useCrearCampoPersonalizado();
  const actualizar = useActualizarCampoPersonalizado();
  const guardando = crear.isPending || actualizar.isPending;

  useEffect(() => {
    const modal = dialogo.current;
    if (!modal) return;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.open = true;
    entradaNombre.current?.focus({ preventScroll: true });

    return () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.open = false;
      if (disparador.isConnected) disparador.focus({ preventScroll: true });
    };
  }, [disparador]);

  function cambiar<K extends keyof Borrador>(clave: K, valor: Borrador[K]) {
    setBorrador((anterior) => ({ ...anterior, [clave]: valor }));
  }

  useCambiosSinGuardar(borrador, id);

  function cerrar() {
    if (!guardando) confirmarSalida(onCerrar, { ambito: id, mensaje: MENSAJE_CERRAR_VENTANA });
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    setErrorLocal(null);
    const etiqueta = borrador.etiqueta.trim();
    const opciones = borrador.tipo === 'LISTA' ? borrador.opciones.split('\n').map((opcion) => opcion.trim()).filter(Boolean) : [];
    if (!etiqueta) return setErrorLocal('Ingrese el nombre del campo.');
    if (borrador.tipo === 'LISTA' && opciones.length === 0) return setErrorLocal('Una lista necesita al menos una opción.');

    const datos = {
      tipoServicio: borrador.tipoServicio || null,
      bloque: borrador.bloque,
      etiqueta,
      tipo: borrador.tipo,
      requerido: borrador.requerido,
      opciones,
    };
    const feedback = {
      onSuccess: () => {
        onCerrar();
        toast.exito(campo ? 'Campo actualizado.' : 'Campo agregado.');
      },
      onError: (error: unknown) => toast.error(mensajeDeError(error)),
    };

    if (campo) {
      actualizar.mutate({ id: campo.id, cambios: datos }, feedback);
    } else {
      const orden = campos.filter((existente) => existente.bloque === datos.bloque).length;
      crear.mutate({ ...datos, orden }, feedback);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className="mant-campo-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-titulo`}
      aria-busy={guardando}
      onCancel={(evento) => {
        evento.preventDefault();
        cerrar();
      }}
      onKeyDown={(evento) => {
        if (evento.key !== 'Escape' || evento.defaultPrevented) return;
        evento.preventDefault();
        cerrar();
      }}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) cerrar();
      }}
    >
      <form className="mant-campo-modal__form" onSubmit={enviar} noValidate>
        <div className="mant-campo-modal__cabecera">
          <h2 id={`${id}-titulo`}>{campo ? 'Editar campo' : 'Nuevo campo'}</h2>
          <AccionTabla icono={X} etiqueta="Cerrar" disabled={guardando} onClick={cerrar} />
        </div>
        <Bloque titulo="Definición del campo" error={errorLocal ?? undefined}>
          <Campo id={`${id}-etiqueta`} label="Nombre del campo" ancho="completo">
            <input
              id={`${id}-etiqueta`}
              ref={entradaNombre}
              type="text"
              value={borrador.etiqueta}
              maxLength={120}
              disabled={guardando}
              onChange={(evento) => cambiar('etiqueta', evento.target.value)}
            />
          </Campo>
          <Campo id={`${id}-bloque`} label="Bloque">
            <select id={`${id}-bloque`} value={borrador.bloque} disabled={guardando} onChange={(evento) => cambiar('bloque', evento.target.value as BloqueFormulario)}>
              {BloqueFormularioSchema.options.map((bloque) => (
                <option key={bloque} value={bloque}>{NOMBRES_BLOQUE_FORMULARIO[bloque]}</option>
              ))}
            </select>
          </Campo>
          <Campo id={`${id}-servicio`} label="Tipo de servicio">
            <select
              id={`${id}-servicio`}
              value={borrador.tipoServicio}
              disabled={guardando}
              onChange={(evento) => cambiar('tipoServicio', evento.target.value as TipoServicio | '')}
            >
              <option value="">Todos los servicios</option>
              {TipoServicioSchema.options.map((tipo) => (
                <option key={tipo} value={tipo}>{NOMBRES_TIPO_SERVICIO[tipo]}</option>
              ))}
            </select>
          </Campo>
          <Campo id={`${id}-tipo`} label="Tipo de dato">
            <select id={`${id}-tipo`} value={borrador.tipo} disabled={guardando} onChange={(evento) => cambiar('tipo', evento.target.value as TipoCampoPersonalizado)}>
              {TipoCampoPersonalizadoSchema.options.map((tipo) => (
                <option key={tipo} value={tipo}>{NOMBRES_TIPO_CAMPO[tipo]}</option>
              ))}
            </select>
          </Campo>
          <label className="mant-campo-modal__obligatorio">
            <input type="checkbox" checked={borrador.requerido} disabled={guardando} onChange={(evento) => cambiar('requerido', evento.target.checked)} />
            Obligatorio
          </label>
          {borrador.tipo === 'LISTA' && (
            <Campo id={`${id}-opciones`} label="Opciones (una por línea)" ancho="completo">
              <textarea
                id={`${id}-opciones`}
                rows={4}
                value={borrador.opciones}
                disabled={guardando}
                onChange={(evento) => cambiar('opciones', evento.target.value)}
              />
            </Campo>
          )}
        </Bloque>
        <div className="mant-campo-modal__acciones">
          <Button type="button" variant="secondary" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={guardando}>
            {guardando ? 'Guardando…' : campo ? 'Guardar cambios' : 'Agregar campo'}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
