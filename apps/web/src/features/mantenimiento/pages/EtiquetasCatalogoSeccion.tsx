import { useEffect, useState, type FormEvent } from 'react';
import type { CatalogoEtiquetas, CatalogoEtiquetasId } from '@gafer/contracts';
import { Power, PowerOff, Save } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarEtiquetasCatalogo, useCatalogosPersonalizados, useEtiquetasCatalogo, useGuardarOpcionPersonalizada } from '../api/use-formulario-configurable';
import { AccionTabla } from '../components/AccionTabla';
import { ErrorLectura } from '../components/ErrorLectura';
import { normalizarCodigoPersonalizado, type OpcionPersonalizada } from '../model/catalogos-etiquetas';

function TarjetaEtiquetas({ catalogo, personalizadas }: { catalogo: CatalogoEtiquetas; personalizadas?: OpcionPersonalizada[] }) {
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
      <ul className="mant-catalogo__lista mant-etiquetas__lista">
        {opciones.map((o, i) => (
          <li key={o.codigo}>
            <span className="mant-tabla__mono">{o.codigo}</span>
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
      <div className="mant-etiquetas__guardar">
        <AccionTabla icono={Save} etiqueta={`Guardar ${catalogo.titulo}`} onClick={enviar} disabled={guardar.isPending} />
      </div>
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
      {personalizadas && <OpcionesPersonalizadas catalogo={catalogo} opciones={personalizadas} />}
    </div>
  );
}

function OpcionPersonalizadaFila({ id, opcion }: { id: CatalogoEtiquetasId; opcion: OpcionPersonalizada }) {
  const [etiqueta, setEtiqueta] = useState(opcion.etiqueta);
  const [confirmarDesactivacion, setConfirmarDesactivacion] = useState(false);
  const guardar = useGuardarOpcionPersonalizada(id);
  useEffect(() => setEtiqueta(opcion.etiqueta), [opcion.etiqueta]);

  return (
    <li>
      <span className="mant-tabla__mono">{opcion.codigo}</span>
      <input
        type="text"
        aria-label={`Etiqueta de ${opcion.codigo}`}
        value={etiqueta}
        maxLength={120}
        onChange={(e) => setEtiqueta(e.target.value)}
        disabled={guardar.isPending}
      />
      <div className="mant-etiquetas__acciones">
        <span className={`mant-estado mant-estado--${opcion.activo ? 'ok' : 'off'}`}>
          {opcion.activo ? 'Activa' : 'Inactiva'}
        </span>
        <AccionTabla
          icono={Save}
          etiqueta={`Guardar etiqueta de ${opcion.codigo}`}
          disabled={guardar.isPending || !etiqueta.trim() || etiqueta.trim() === opcion.etiqueta}
          onClick={() => guardar.mutate({ codigo: opcion.codigo, cambios: { etiqueta: etiqueta.trim() } })}
        />
        {opcion.activo ? (
          <AccionTabla
            icono={PowerOff}
            etiqueta={`Desactivar ${opcion.codigo}`}
            disabled={guardar.isPending}
            onClick={() => setConfirmarDesactivacion(true)}
          />
        ) : (
          <AccionTabla
            icono={Power}
            etiqueta={`Reactivar ${opcion.codigo}`}
            disabled={guardar.isPending}
            onClick={() => guardar.mutate({ codigo: opcion.codigo, cambios: { activo: true } })}
          />
        )}
      </div>
      <ConfirmDialog
        abierto={confirmarDesactivacion}
        titulo={`Desactivar ${opcion.codigo}`}
        mensaje="Esta opción dejará de aparecer en formularios nuevos. Los registros existentes la conservarán. Puede reactivarla en cualquier momento."
        etiquetaConfirmar="Desactivar"
        variante="peligro"
        onCancelar={() => setConfirmarDesactivacion(false)}
        onConfirmar={() => {
          setConfirmarDesactivacion(false);
          guardar.mutate({ codigo: opcion.codigo, cambios: { activo: false } });
        }}
      />
      {guardar.error && <p className="mant-aviso mant-aviso--error" role="alert">{mensajeDeError(guardar.error)}</p>}
    </li>
  );
}

function OpcionesPersonalizadas({ catalogo, opciones }: { catalogo: CatalogoEtiquetas; opciones: OpcionPersonalizada[] }) {
  const [codigo, setCodigo] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const guardar = useGuardarOpcionPersonalizada(catalogo.id);

  function agregar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorLocal(null);
    const normalizado = normalizarCodigoPersonalizado(codigo);
    if (!/^[A-Z0-9_]{1,60}$/.test(normalizado)) {
      setErrorLocal('Use hasta 60 letras sin tilde, números o guiones bajos en el código.');
      return;
    }
    if (!etiqueta.trim()) {
      setErrorLocal('Ingrese una etiqueta.');
      return;
    }
    if ([...catalogo.opciones, ...opciones].some((opcion) => opcion.codigo === normalizado)) {
      setErrorLocal('Ya existe una opción con ese código en este catálogo.');
      return;
    }
    guardar.mutate({ codigo: normalizado, etiqueta: etiqueta.trim() }, {
      onSuccess: () => {
        setCodigo('');
        setEtiqueta('');
      },
    });
  }

  const error = errorLocal ?? (guardar.error ? mensajeDeError(guardar.error) : null);
  return (
    <div className="mant-catalogo__personalizadas">
      <h4>Opciones personalizadas</h4>
      {opciones.length > 0 && (
        <ul className="mant-catalogo__lista mant-etiquetas__lista mant-etiquetas__lista--personalizadas">
          {opciones.map((opcion) => <OpcionPersonalizadaFila key={opcion.codigo} id={catalogo.id} opcion={opcion} />)}
        </ul>
      )}
      <form className="mant-catalogo__agregar" aria-label={`Agregar opción a ${catalogo.titulo}`} onSubmit={agregar}>
        <label>
          Código
          <input type="text" maxLength={60} required value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={guardar.isPending} />
        </label>
        <label>
          Etiqueta
          <input type="text" maxLength={120} required value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} disabled={guardar.isPending} />
        </label>
        <Button type="submit" variant="secondary" disabled={guardar.isPending}>Agregar opción</Button>
      </form>
      {error && <p className="mant-aviso mant-aviso--error" role="alert">{error}</p>}
    </div>
  );
}

/** §13 — etiquetas de códigos fijos y opciones personalizadas de cada catálogo. */
export function EtiquetasCatalogoSeccion() {
  const etiquetas = useEtiquetasCatalogo();
  const personalizadas = useCatalogosPersonalizados();
  if (etiquetas.isPending) return <EstadoCargando mensaje="Cargando etiquetas…" />;
  if (etiquetas.isError) return <ErrorLectura error={etiquetas.error} recurso="las etiquetas" onReintentar={() => void etiquetas.refetch()} />;
  return (
    <div className="mant-seccion">
      <p className="mant-barra__texto">
        Cambie el texto que se muestra en la web, la app y los documentos nuevos. Las etiquetas nuevas no cambian los documentos ya cerrados.
      </p>
      <p className="mant-barra__texto">Las opciones personalizadas activas aparecen en los formularios compatibles.</p>
      {personalizadas.isPending && <EstadoCargando mensaje="Cargando opciones personalizadas…" />}
      {personalizadas.isError && (
        <ErrorLectura error={personalizadas.error} recurso="las opciones personalizadas" onReintentar={() => void personalizadas.refetch()} />
      )}
      <div className="mant-etiquetas">
        {etiquetas.data.map((c) => (
          <TarjetaEtiquetas key={c.id} catalogo={c} personalizadas={personalizadas.data && (personalizadas.data[c.id] ?? [])} />
        ))}
      </div>
    </div>
  );
}
