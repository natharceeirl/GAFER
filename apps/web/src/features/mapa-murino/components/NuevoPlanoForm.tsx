import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import { SelectorArchivo } from '../../../shared/ui/molecules/SelectorArchivo';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { useCrearPlano, useSubirImagenPlano } from '../api/use-mapa';
import type { PlanoVista } from '../model/mapa-mapper';
import type { Punto } from '../model/aura';
import { errorDeImagenPlano } from '../model/imagen-plano';
import { TerrenoCanvas } from './TerrenoCanvas';
import { useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  proyectoId: string;
  onCreado: (plano: PlanoVista) => void;
  onCancelar: () => void;
}

/** Los 400 traen un mensaje por campo; el resto (409 por límite o nombre repetido) un único mensaje del servidor. */
function mensajesDe(error: unknown): string[] {
  return error instanceof ErrorApi ? error.mensajes : [mensajeDeError(error)];
}

export function NuevoPlanoForm({ proyectoId, onCreado, onCancelar }: Props) {
  const crear = useCrearPlano();
  const subirImagen = useSubirImagenPlano();
  const [nombre, setNombre] = useState('');
  const [puntos, setPuntos] = useState<Punto[]>([]);
  const [cerrado, setCerrado] = useState(false);
  const [faltaNombre, setFaltaNombre] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [miniatura, setMiniatura] = useState<string | null>(null);
  const [errorImagen, setErrorImagen] = useState<string | null>(null);
  const [plano, setPlano] = useState<PlanoVista | null>(null);
  // Con el plano ya creado, lo único por guardar es la imagen.
  useAvisarCambios(archivo !== null || (plano === null && (nombre.trim() !== '' || puntos.length > 0)));
  const campoImagen = useRef<HTMLInputElement>(null);
  const ayudaImagenId = useId();
  const errorImagenId = useId();
  const campoImagenId = useId();
  const enviando = crear.isPending || subirImagen.isPending;

  useEffect(() => {
    if (!archivo) {
      setMiniatura(null);
      return;
    }
    const url = URL.createObjectURL(archivo);
    setMiniatura(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);

  function elegirImagen(elegida: File) {
    const error = errorDeImagenPlano(elegida);
    setErrorImagen(error);
    setArchivo(error ? null : elegida);
  }

  function quitarImagen() {
    campoImagen.current?.focus();
    setArchivo(null);
    setErrorImagen(null);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || errorImagen) return;
    if (nombre.trim() === '') {
      setFaltaNombre(true);
      return;
    }
    setFaltaNombre(false);
    let completo: PlanoVista;
    try {
      const creado = plano ?? (await crear.mutateAsync({
        proyectoId,
        datos: { nombre, puntos: archivo ? [] : puntos, cerrado: archivo ? false : cerrado },
      }));
      setPlano(creado);
      const imagen = archivo ? await subirImagen.mutateAsync({ proyectoId, planoId: creado.id, archivo }) : creado.imagen;
      completo = { ...creado, imagen };
    } catch {
      // Las mutaciones conservan el error y el formulario permite reintentar sobre el mismo plano.
      return;
    }
    onCreado(completo);
  }

  const errores = faltaNombre ? ['Escriba el nombre del plano.'] : crear.isError ? mensajesDe(crear.error) : [];

  return (
    <form className="mapa-nuevo-plano" onSubmit={enviar} noValidate>
      <label className="mapa-selector">
        <span>Nombre del plano</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} placeholder="Planta baja" disabled={enviando || plano !== null} />
      </label>

      <div className="mapa-nuevo-plano__imagen">
        <label className="mapa-selector" htmlFor={campoImagenId}>Imagen del plano</label>
        <SelectorArchivo
          id={campoImagenId}
          inputRef={campoImagen}
          accept="image/png,image/jpeg"
          aria-describedby={errorImagen ? `${ayudaImagenId} ${errorImagenId}` : ayudaImagenId}
          aria-invalid={errorImagen ? true : undefined}
          disabled={enviando}
          tieneArchivo={archivo !== null}
          nombreActual={archivo?.name ?? null}
          textoElegir="Elegir imagen"
          textoReemplazar="Reemplazar imagen"
          textoVacio="Sin imagen: puede dibujar el contorno"
          onElegir={elegirImagen}
          acciones={
            archivo || errorImagen ? (
              <Button type="button" variant="secondary" disabled={enviando} onClick={quitarImagen}>Quitar imagen</Button>
            ) : null
          }
          vistaPrevia={archivo && miniatura ? <img className="sa__miniatura" src={miniatura} alt="Vista previa de la imagen del plano" /> : null}
        />
        <p id={ayudaImagenId} className="mapa-nuevo-plano__ayuda">Opcional · PNG o JPEG de hasta 10 MB</p>
        {errorImagen ? <p id={errorImagenId} className="mapa-aviso mapa-aviso--error" role="alert">{errorImagen}</p> : null}
      </div>

      {!archivo && !plano ? (
        <details className="mapa-nuevo-plano__contorno">
          <summary>O dibujar contorno manual (sin imagen)</summary>
          <p className="mapa-terreno__ayuda">
            Marque el contorno del local punto por punto y vuelva a hacer clic en el primer punto para cerrarlo. El contorno solo se puede dibujar
            al crear el plano: después no se agrega ni se modifica. Si lo deja vacío, el plano se crea sin contorno.
          </p>
          <TerrenoCanvas
            puntos={puntos}
            cerrado={cerrado}
            estaciones={[]}
            seleccionadaId={null}
            soloLectura={enviando}
            onAgregarPunto={(punto) => setPuntos((prev) => [...prev, punto])}
            onCerrarTerreno={() => setCerrado(true)}
            onDeshacerPunto={() => setPuntos((prev) => prev.slice(0, -1))}
            onReabrirTerreno={() => setCerrado(false)}
            onLimpiarPlano={() => {
              setPuntos([]);
              setCerrado(false);
            }}
            onColocar={() => {}}
            onSeleccionar={() => {}}
          />
        </details>
      ) : null}

      {errores.length > 0 ? (
        <div className="mapa-aviso mapa-aviso--error" role="alert">
          {errores.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      ) : null}

      {plano && subirImagen.isError ? (
        <div className="mapa-aviso mapa-aviso--error" role="alert">
          <p>El plano «{plano.nombre}» se creó, pero no se pudo subir la imagen. Puede reintentar con este archivo o elegir otro.</p>
        </div>
      ) : null}

      <div className="mapa-base__acciones">
        <Button type="submit" disabled={enviando || errorImagen !== null || (plano !== null && !archivo)}>
          {crear.isPending ? 'Creando…' : subirImagen.isPending ? 'Subiendo imagen…' : plano ? 'Reintentar subida' : 'Crear plano'}
        </Button>
        <Button type="button" variant="secondary" onClick={() => (plano ? onCreado(plano) : onCancelar())} disabled={enviando}>
          {plano ? 'Ver plano sin imagen' : 'Cancelar'}
        </Button>
      </div>
    </form>
  );
}
