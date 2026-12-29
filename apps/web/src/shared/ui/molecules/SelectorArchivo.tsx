import { useRef, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { FileUp, RefreshCw } from 'lucide-react';
import './selector-archivo.css';

type PropsInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'accept' | 'children'>;

interface SelectorArchivoProps extends PropsInput {
  id: string;
  accept: string;
  /** Hay un archivo guardado o elegido: el botón pasa a «Reemplazar». */
  tieneArchivo: boolean;
  /** Nombre del archivo actual; si se omite y hay archivo, se lee «Archivo guardado». */
  nombreActual?: string | null;
  onElegir: (archivo: File) => void;
  textoElegir?: string;
  textoReemplazar?: string;
  /** Texto cuando no hay archivo (por defecto «Sin archivo cargado»). */
  textoVacio?: string;
  /** Visor del PDF o miniatura de la imagen actual. */
  vistaPrevia?: ReactNode;
  /** Estado adicional junto al nombre (por ejemplo, «Guardado» o «Pendiente»). */
  estado?: ReactNode;
  /** Acciones junto al botón (por ejemplo, «Quitar» o «Ver PDF»). */
  acciones?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Selector de archivo común de la web. Reemplaza el control nativo, que dice «Ningún archivo seleccionado» aunque ya
 * haya un archivo guardado: muestra el botón «Elegir archivo» o «Reemplazar», el nombre del archivo y su vista previa.
 * El control nativo sigue en la página (oculto a la vista) para el teclado, los lectores de pantalla y las etiquetas.
 */
export function SelectorArchivo({
  id,
  accept,
  tieneArchivo,
  nombreActual,
  onElegir,
  textoElegir = 'Elegir archivo',
  textoReemplazar = 'Reemplazar',
  textoVacio = 'Sin archivo cargado',
  vistaPrevia,
  estado,
  acciones,
  inputRef,
  disabled,
  ...resto
}: SelectorArchivoProps) {
  const campo = useRef<HTMLInputElement | null>(null);
  const Icono = tieneArchivo ? RefreshCw : FileUp;
  const nombre = nombreActual ?? (tieneArchivo ? 'Archivo guardado' : textoVacio);

  function asignarReferencia(elemento: HTMLInputElement | null) {
    campo.current = elemento;
    if (typeof inputRef === 'function') inputRef(elemento);
    else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = elemento;
  }

  return (
    <div className="sa">
      <div className="sa__fila">
        <input
          {...resto}
          ref={asignarReferencia}
          id={id}
          type="file"
          accept={accept}
          className="sa__input"
          disabled={disabled}
          onChange={(evento) => {
            const archivo = evento.target.files?.[0];
            evento.target.value = '';
            if (archivo) onElegir(archivo);
          }}
        />
        <button type="button" className="sa__boton" tabIndex={-1} aria-hidden="true" disabled={disabled} onClick={() => campo.current?.click()}>
          <Icono size={16} aria-hidden="true" />
          {tieneArchivo ? textoReemplazar : textoElegir}
        </button>
        <span className={tieneArchivo ? 'sa__nombre' : 'sa__nombre sa__nombre--vacio'}>{nombre}</span>
        {estado}
        {acciones ? <span className="sa__acciones">{acciones}</span> : null}
      </div>
      {vistaPrevia ? <div className="sa__vista">{vistaPrevia}</div> : null}
    </div>
  );
}
