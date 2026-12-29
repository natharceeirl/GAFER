import { useEffect, useState, type FormEvent } from 'react';
import { CatalogoConOpcionesPersonalizadasIdSchema, CodigoCatalogoMantenimientoSchema, type CatalogoEtiquetas } from '@gafer/contracts';
import { Power, PowerOff, Save } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { toast } from '../../../shared/lib/toast';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarEtiquetasCatalogo, useCatalogosPersonalizados, useEtiquetasCatalogo, useGuardarOpcionPersonalizada } from '../api/use-formulario-configurable';
import { AccionTabla } from '../components/AccionTabla';
import { ErrorLectura } from '../components/ErrorLectura';
import { normalizarCodigoPersonalizado, type OpcionPersonalizada } from '../model/catalogos-etiquetas';

function TarjetaEtiquetas({ catalogo, personalizadas }: { catalogo: CatalogoEtiquetas; personalizadas?: OpcionPersonalizada[] }) {
  const guardar = useActualizarEtiquetasCatalogo();
  const [opciones, setOpciones] = useState(catalogo.opciones);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  useEffect(() => setOpciones(catalogo.opciones), [catalogo.opciones]);

  function enviar() {
    setErrorLocal(null);
    if (opciones.some((o) => o.etiqueta.trim() === '')) {
      setErrorLocal('Ninguna etiqueta puede quedar vacía.');
      return;
    }
    guardar.mutate(
      { id: catalogo.id, opciones: opciones.map((o) => ({ codigo: o.codigo, etiqueta: o.etiqueta.trim() })) },
      { onSuccess: () => toast.exito(`Etiquetas de ${catalogo.titulo} guardadas.`) },
    );
  }

  function cambiar(codigo: string, etiqueta: string) {
    setOpciones((previas) => previas.map((x) => (x.codigo === codigo ? { ...x, etiqueta } : x)));
  }

  const error = errorLocal ?? (guardar.error ? mensajeDeError(guardar.error) : null);
  return (
    <div className="mant-catalogo">
      <h3>{catalogo.titulo}</h3>
      <DataTable
        filas={opciones}
        clave={(o) => o.codigo}
        ariaLabel={`Etiquetas de ${catalogo.titulo}`}
        busqueda={opciones.length > 8 ? { placeholder: 'Buscar código o etiqueta…', textoBusqueda: (o) => `${o.codigo} ${o.etiqueta}` } : undefined}
        columnas={[
          { id: 'codigo', etiqueta: 'Código', ancho: '40%', render: (o) => <span className="mant-tabla__mono">{o.codigo}</span>, valorOrden: (o) => o.codigo },
          {
            id: 'etiqueta',
            etiqueta: 'Etiqueta',
            valorOrden: (o) => o.etiqueta,
            render: (o) => (
              <input
                type="text"
                className="mant-etiquetas__input"
                aria-label={`Etiqueta de ${o.codigo}`}
                value={o.etiqueta}
                maxLength={120}
                onChange={(e) => cambiar(o.codigo, e.target.value)}
                disabled={guardar.isPending}
              />
            ),
          },
        ]}
      />
      <div className="mant-etiquetas__guardar">
        <AccionTabla icono={Save} etiqueta={`Guardar ${catalogo.titulo}`} onClick={enviar} disabled={guardar.isPending} />
      </div>
      {error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {error}
        </p>
      ) : null}
      {personalizadas && <OpcionesPersonalizadas catalogo={catalogo} opciones={personalizadas} />}
    </div>
  );
}

function OpcionesPersonalizadas({ catalogo, opciones }: { catalogo: CatalogoEtiquetas; opciones: OpcionPersonalizada[] }) {
  const [codigo, setCodigo] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [porDesactivar, setPorDesactivar] = useState<string | null>(null);
  const [nueva, setNueva] = useState<string | null>(null);
  const guardar = useGuardarOpcionPersonalizada(catalogo.id);
  const admiteNuevas = CatalogoConOpcionesPersonalizadasIdSchema.safeParse(catalogo.id).success;
  const textoDe = (o: OpcionPersonalizada) => borradores[o.codigo] ?? o.etiqueta;

  function cambiarOpcion(o: OpcionPersonalizada, cambios: { etiqueta: string } | { activo: boolean }, aviso: string) {
    setErrorLocal(null);
    guardar.mutate({ codigo: o.codigo, cambios }, {
      onSuccess: () => {
        toast.exito(aviso);
        setBorradores((previos) => {
          const resto = { ...previos };
          delete resto[o.codigo];
          return resto;
        });
      },
    });
  }

  function agregar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorLocal(null);
    const normalizado = normalizarCodigoPersonalizado(codigo);
    if (!CodigoCatalogoMantenimientoSchema.safeParse(normalizado).success) {
      setErrorLocal('Use de 2 a 40 letras sin tilde, números o guiones bajos en el código.');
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
        toast.exito(`Opción ${normalizado} agregada a ${catalogo.titulo}.`);
        setNueva(normalizado);
        setCodigo('');
        setEtiqueta('');
      },
    });
  }

  const error = errorLocal ?? (guardar.error ? mensajeDeError(guardar.error) : null);
  const opcionPorDesactivar = opciones.find((o) => o.codigo === porDesactivar);
  return (
    <div className="mant-catalogo__personalizadas">
      <h4>Opciones personalizadas</h4>
      {admiteNuevas ? (
        <form className="mant-catalogo__agregar" aria-label={`Agregar opción a ${catalogo.titulo}`} onSubmit={agregar}>
          <label>
            Código
            <input type="text" maxLength={40} required value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={guardar.isPending} />
          </label>
          <label>
            Etiqueta
            <input type="text" maxLength={120} required value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} disabled={guardar.isPending} />
          </label>
          <Button type="submit" variant="secondary" disabled={guardar.isPending}>Agregar opción</Button>
        </form>
      ) : (
        <p className="mant-barra__texto">La app usa una lista fija de tipos de cebo: aquí solo se cambia el texto de cada uno.</p>
      )}
      {error && <p className="mant-aviso mant-aviso--error" role="alert">{error}</p>}
      {opciones.length > 0 && (
        <DataTable
          filas={opciones}
          clave={(o) => o.codigo}
          resaltarId={nueva}
          ariaLabel={`Opciones personalizadas de ${catalogo.titulo}`}
          busqueda={opciones.length > 8 ? { placeholder: 'Buscar código o etiqueta…', textoBusqueda: (o) => `${o.codigo} ${o.etiqueta}` } : undefined}
          columnas={[
            { id: 'codigo', etiqueta: 'Código', render: (o) => <span className="mant-tabla__mono">{o.codigo}</span>, valorOrden: (o) => o.codigo },
            {
              id: 'etiqueta',
              etiqueta: 'Etiqueta',
              valorOrden: (o) => o.etiqueta,
              render: (o) => (
                <input
                  type="text"
                  className="mant-etiquetas__input"
                  aria-label={`Etiqueta de ${o.codigo}`}
                  value={textoDe(o)}
                  maxLength={120}
                  onChange={(e) => setBorradores((previos) => ({ ...previos, [o.codigo]: e.target.value }))}
                  disabled={guardar.isPending}
                />
              ),
            },
            {
              id: 'estado',
              etiqueta: 'Estado',
              valorOrden: (o) => (o.activo ? 'Activa' : 'Inactiva'),
              render: (o) => <span className={`mant-estado mant-estado--${o.activo ? 'ok' : 'off'}`}>{o.activo ? 'Activa' : 'Inactiva'}</span>,
            },
            {
              id: 'acciones',
              etiqueta: 'Acciones',
              render: (o) => {
                const texto = textoDe(o).trim();
                return (
                  <div className="dt-acciones">
                    <AccionTabla
                      icono={Save}
                      etiqueta={`Guardar etiqueta de ${o.codigo}`}
                      disabled={guardar.isPending || !texto || texto === o.etiqueta}
                      onClick={() => cambiarOpcion(o, { etiqueta: texto }, `Etiqueta de ${o.codigo} guardada.`)}
                    />
                    {o.activo ? (
                      <AccionTabla icono={PowerOff} etiqueta={`Desactivar ${o.codigo}`} disabled={guardar.isPending} onClick={() => setPorDesactivar(o.codigo)} />
                    ) : (
                      <AccionTabla
                        icono={Power}
                        etiqueta={`Reactivar ${o.codigo}`}
                        disabled={guardar.isPending}
                        onClick={() => cambiarOpcion(o, { activo: true }, `${o.codigo} reactivada.`)}
                      />
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      )}
      <ConfirmDialog
        abierto={opcionPorDesactivar !== undefined}
        titulo={`Desactivar ${porDesactivar ?? ''}`}
        mensaje="Esta opción dejará de aparecer en formularios nuevos. Los registros existentes la conservarán. Puede reactivarla en cualquier momento."
        etiquetaConfirmar="Desactivar"
        variante="peligro"
        onCancelar={() => setPorDesactivar(null)}
        onConfirmar={() => {
          setPorDesactivar(null);
          if (opcionPorDesactivar) cambiarOpcion(opcionPorDesactivar, { activo: false }, `${opcionPorDesactivar.codigo} desactivada.`);
        }}
      />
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
