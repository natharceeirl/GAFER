import { useEffect, useState } from 'react';
import type { CatalogoEtiquetas } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarEtiquetasCatalogo, useEtiquetasCatalogo } from '../api/use-formulario-configurable';
import { ErrorLectura } from '../components/ErrorLectura';

/** Un catálogo de códigos fijos: se edita el texto de cada código, no el código. */
function TarjetaEtiquetas({ catalogo }: { catalogo: CatalogoEtiquetas }) {
  const guardar = useActualizarEtiquetasCatalogo();
  const [opciones, setOpciones] = useState(catalogo.opciones);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  useEffect(() => setOpciones(catalogo.opciones), [catalogo.opciones]);

  function enviar() {
    setGuardado(false);
    setErrorLocal(null);
    if (opciones.some((o) => o.etiqueta.trim() === '')) {
      setErrorLocal('Ninguna etiqueta puede quedar vacía.');
      return;
    }
    guardar.mutate(
      { id: catalogo.id, opciones: opciones.map((o) => ({ codigo: o.codigo, etiqueta: o.etiqueta.trim() })) },
      { onSuccess: () => setGuardado(true) },
    );
  }

  const error = errorLocal ?? (guardar.error ? mensajeDeError(guardar.error) : null);
  return (
    <div className="mant-catalogo">
      <h3>{catalogo.titulo}</h3>
      <ul className="mant-catalogo__lista">
        {opciones.map((o, i) => (
          <li key={o.codigo}>
            <input
              type="text"
              aria-label={`Etiqueta de ${o.codigo}`}
              value={o.etiqueta}
              maxLength={120}
              onChange={(e) => setOpciones(opciones.map((x, j) => (j === i ? { ...x, etiqueta: e.target.value } : x)))}
              disabled={guardar.isPending}
            />
          </li>
        ))}
      </ul>
      {error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {error}
        </p>
      ) : null}
      {guardado ? (
        <p className="mant-aviso mant-aviso--ok" role="status">
          Etiquetas guardadas.
        </p>
      ) : null}
      <Button type="button" variant="secondary" aria-label={`Guardar ${catalogo.titulo}`} onClick={enviar} disabled={guardar.isPending}>
        Guardar
      </Button>
    </div>
  );
}

/**
 * §13 — texto de presentaciones de insumo, tipos de equipo y tipos de cebo. Los códigos los usan la base, las reglas
 * del servicio y la app instalada, por eso no se agregan ni se quitan aquí.
 */
export function EtiquetasCatalogoSeccion() {
  const etiquetas = useEtiquetasCatalogo();
  if (etiquetas.isPending) return <EstadoCargando mensaje="Cargando etiquetas…" />;
  if (etiquetas.isError) return <ErrorLectura error={etiquetas.error} recurso="las etiquetas" onReintentar={() => void etiquetas.refetch()} />;
  return (
    <div className="mant-seccion">
      <p className="mant-barra__texto">
        Cambie el texto que se muestra en la web, la app y los documentos nuevos. Las etiquetas nuevas no cambian los documentos ya cerrados.
      </p>
      <div className="mant-catalogos-grid">
        {etiquetas.data.map((c) => (
          <TarjetaEtiquetas key={c.id} catalogo={c} />
        ))}
      </div>
    </div>
  );
}
