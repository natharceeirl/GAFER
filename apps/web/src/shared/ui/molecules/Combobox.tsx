import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { normalizarBusqueda } from './normalizar-busqueda';
import './combobox.css';

interface Opcion {
  valor: string;
  etiqueta: string;
  detalle?: string;
}

interface ComboboxProps {
  opciones: Opcion[];
  valor: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  ariaInvalid?: boolean;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  requerido?: boolean;
  mensajeVacio?: string;
}

export function Combobox({
  opciones,
  valor,
  onChange,
  placeholder = 'Seleccionar…',
  id,
  disabled,
  ariaInvalid,
  ariaLabel,
  ariaDescribedBy,
  requerido,
  mensajeVacio = 'No hay opciones.',
}: ComboboxProps) {
  const idGenerado = useId();
  const idLista = `${idGenerado}-lista`;
  const campo = useRef<HTMLInputElement>(null);
  const elementoActivo = useRef<HTMLLIElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState<string | null>(null);
  const [indiceActivo, setIndiceActivo] = useState(-1);

  const desplegado = abierto && !disabled;
  const seleccion = opciones.find((opcion) => opcion.valor === valor);
  const textoVisible = consulta ?? seleccion?.etiqueta ?? '';
  const textoFiltro = normalizarBusqueda(consulta ?? '');
  const visibles = textoFiltro
    ? opciones.filter(({ etiqueta, detalle }) => normalizarBusqueda(`${etiqueta} ${detalle ?? ''}`).includes(textoFiltro))
    : opciones;
  const opcionActiva = desplegado ? visibles[indiceActivo] : undefined;
  const idActivo = opcionActiva ? `${idLista}-${indiceActivo}` : undefined;

  useEffect(() => {
    if (idActivo) elementoActivo.current?.scrollIntoView?.({ block: 'nearest' });
  }, [idActivo, opcionActiva?.valor]);

  function cerrar() {
    setAbierto(false);
    setConsulta(null);
    setIndiceActivo(-1);
  }

  function elegir(opcion: Opcion) {
    onChange(opcion.valor);
    cerrar();
  }

  function navegar(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.nativeEvent.isComposing) return;

    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      setAbierto(true);
      if (visibles.length) {
        const paso = evento.key === 'ArrowDown' ? 1 : -1;
        const inicio = opcionActiva ? indiceActivo : paso === 1 ? -1 : 0;
        setIndiceActivo((inicio + paso + visibles.length) % visibles.length);
      }
    } else if (evento.key === 'Enter' && opcionActiva) {
      evento.preventDefault();
      elegir(opcionActiva);
    } else if (evento.key === 'Escape' && desplegado) {
      evento.preventDefault();
      evento.stopPropagation();
      cerrar();
    }
  }

  return (
    <div
      className="cb"
      onBlur={(evento) => {
        if (!evento.currentTarget.contains(evento.relatedTarget)) cerrar();
      }}
    >
      <div className="cb__control">
        <Search size={16} aria-hidden="true" />
        <input
          className="cb__input"
          ref={campo}
          id={id ?? idGenerado}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-label={ariaLabel}
          title={ariaLabel ? undefined : 'Seleccionar opción'}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          aria-required={requerido || undefined}
          aria-expanded={desplegado}
          aria-controls={desplegado ? idLista : undefined}
          aria-activedescendant={idActivo}
          disabled={disabled}
          placeholder={placeholder}
          value={textoVisible}
          onClick={() => {
            if (!desplegado) campo.current?.select();
            setAbierto(true);
          }}
          onFocus={(evento) => evento.currentTarget.select()}
          onChange={(evento) => {
            setConsulta(evento.target.value);
            setAbierto(true);
            setIndiceActivo(0);
          }}
          onKeyDown={navegar}
        />
        {textoVisible || valor ? (
          <button
            type="button"
            disabled={disabled}
            aria-label="Limpiar selección"
            onClick={() => {
              if (valor) onChange('');
              setConsulta('');
              setIndiceActivo(-1);
              setAbierto(true);
              campo.current?.focus();
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          disabled={disabled}
          aria-label={desplegado ? 'Cerrar opciones' : 'Mostrar opciones'}
          aria-expanded={desplegado}
          aria-controls={desplegado ? idLista : undefined}
          onClick={() => {
            campo.current?.focus();
            if (desplegado) cerrar();
            else setAbierto(true);
          }}
        >
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </div>
      {desplegado ? (
        <div className="cb__panel">
          <ul className="cb__lista" id={idLista} role="listbox" aria-label={ariaLabel ?? 'Opciones'}>
            {visibles.map((opcion, indice) => (
              <li
                key={opcion.valor}
                id={`${idLista}-${indice}`}
                ref={indice === indiceActivo ? elementoActivo : undefined}
                role="option"
                aria-selected={valor === opcion.valor}
                className={indice === indiceActivo ? 'cb__opcion cb__opcion--activa' : 'cb__opcion'}
                onMouseDown={(evento) => evento.preventDefault()}
                onClick={() => {
                  campo.current?.focus();
                  elegir(opcion);
                }}
              >
                {opcion.etiqueta}
                {opcion.detalle ? <span className="cb__detalle">{opcion.detalle}</span> : null}
              </li>
            ))}
          </ul>
          {visibles.length === 0 ? <p className="cb__vacio" role="status">{mensajeVacio}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
