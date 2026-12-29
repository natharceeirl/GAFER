import { useEffect, useState, type FormEvent } from 'react';
import {
  CatalogoConOpcionesPersonalizadasIdSchema,
  CodigoCatalogoMantenimientoSchema,
  type CatalogoEtiquetas,
  type CatalogoEtiquetasId,
} from '@gafer/contracts';
import { Plus, Power, PowerOff } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { ListaLateral } from '../../../shared/ui/molecules/ListaLateral';
import { toast } from '../../../shared/lib/toast';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarEtiquetasCatalogo, useCatalogosPersonalizados, useEtiquetasCatalogo, useGuardarOpcionPersonalizada } from '../api/use-formulario-configurable';
import { AccionTabla } from '../components/AccionTabla';
import { ErrorLectura } from '../components/ErrorLectura';
import { normalizarCodigoPersonalizado, type OpcionPersonalizada } from '../model/catalogos-etiquetas';
import { useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

/** Fila de la tabla: un código fijo del sistema (sin `activo`) o una opción agregada por el Administrador. */
interface Fila {
  codigo: string;
  etiqueta: string;
  activo?: boolean;
}

interface TarjetaProps {
  catalogo: CatalogoEtiquetas;
  /** Sin valor mientras no se hayan podido leer. */
  personalizadas?: OpcionPersonalizada[];
  /** Avisa si hay algo escrito sin guardar, para no perderlo al cambiar de lista. */
  onPendiente: (pendiente: boolean) => void;
}

function TarjetaEtiquetas({ catalogo, personalizadas, onPendiente }: TarjetaProps) {
  const guardarFijas = useActualizarEtiquetasCatalogo();
  const guardarOpcion = useGuardarOpcionPersonalizada(catalogo.id);
  /** Solo lo que se escribió: al guardarse, la lectura del servidor lo iguala y deja de contar como cambio. */
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [codigo, setCodigo] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [errorAlta, setErrorAlta] = useState<string | null>(null);
  const [porDesactivar, setPorDesactivar] = useState<string | null>(null);
  const [nueva, setNueva] = useState<string | null>(null);

  const admiteNuevas = CatalogoConOpcionesPersonalizadasIdSchema.safeParse(catalogo.id).success;
  const propias = personalizadas ?? [];
  const filas: Fila[] = [...catalogo.opciones, ...propias];
  const textoDe = (f: Fila) => borradores[f.codigo] ?? f.etiqueta;
  const cambio = (f: Fila) => textoDe(f).trim() !== f.etiqueta;
  const hayCambios = filas.some(cambio);
  const pendiente = hayCambios || codigo.trim() !== '' || etiqueta.trim() !== '';
  const ocupado = guardarFijas.isPending || guardarOpcion.isPending;

  useEffect(() => {
    onPendiente(pendiente);
    return () => onPendiente(false);
  }, [pendiente, onPendiente]);

  async function guardarCambios() {
    setErrorLocal(null);
    if (filas.some((f) => textoDe(f).trim() === '')) {
      setErrorLocal('Ninguna etiqueta puede quedar vacía.');
      return;
    }
    try {
      if (catalogo.opciones.some(cambio)) {
        await guardarFijas.mutateAsync({ id: catalogo.id, opciones: catalogo.opciones.map((o) => ({ codigo: o.codigo, etiqueta: textoDe(o).trim() })) });
      }
      for (const opcion of propias.filter(cambio)) {
        await guardarOpcion.mutateAsync({ codigo: opcion.codigo, cambios: { etiqueta: textoDe(opcion).trim() } });
      }
      setBorradores({});
      toast.exito(`Etiquetas de ${catalogo.titulo} guardadas.`);
    } catch (error) {
      // Lo que alcanzó a guardarse ya no figura como cambio; el resto sigue escrito para reintentar.
      setErrorLocal(mensajeDeError(error));
    }
  }

  function cambiarEstado(opcion: Fila, activo: boolean) {
    setErrorLocal(null);
    guardarOpcion.mutate({ codigo: opcion.codigo, cambios: { activo } }, {
      onSuccess: () => toast.exito(`${opcion.codigo} ${activo ? 'reactivada' : 'desactivada'}.`),
      onError: (error) => setErrorLocal(mensajeDeError(error)),
    });
  }

  function agregar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorAlta(null);
    const normalizado = normalizarCodigoPersonalizado(codigo);
    if (!CodigoCatalogoMantenimientoSchema.safeParse(normalizado).success) {
      setErrorAlta('Use de 2 a 40 letras sin tilde, números o guiones bajos en el código.');
      return;
    }
    if (!etiqueta.trim()) {
      setErrorAlta('Ingrese una etiqueta.');
      return;
    }
    if (filas.some((fila) => fila.codigo === normalizado)) {
      setErrorAlta('Ya existe una opción con ese código en este catálogo.');
      return;
    }
    guardarOpcion.mutate({ codigo: normalizado, etiqueta: etiqueta.trim() }, {
      onSuccess: () => {
        toast.exito(`Opción ${normalizado} agregada a ${catalogo.titulo}.`);
        setNueva(normalizado);
        setCodigo('');
        setEtiqueta('');
      },
      onError: (error) => setErrorAlta(mensajeDeError(error)),
    });
  }

  const opcionPorDesactivar = propias.find((o) => o.codigo === porDesactivar);
  const estadoDe = (f: Fila) => (f.activo === undefined ? 'Fija' : f.activo ? 'Activa' : 'Inactiva');
  return (
    <div className="mant-catalogo">
      <h3>{catalogo.titulo}</h3>
      {errorLocal ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {errorLocal}
        </p>
      ) : null}
      <DataTable
        filas={filas}
        clave={(f) => f.codigo}
        resaltarId={nueva}
        ariaLabel={`Etiquetas de ${catalogo.titulo}`}
        // Se busca y ordena por lo guardado: una fila no se mueve ni desaparece mientras se escribe en ella.
        busqueda={filas.length > 8 ? { placeholder: 'Buscar código o etiqueta…', textoBusqueda: (f) => `${f.codigo} ${f.etiqueta}` } : undefined}
        accionesToolbar={
          <>
            {hayCambios ? <span className="mant-etiquetas__pendiente" role="status">Hay cambios sin guardar</span> : null}
            <Button type="button" tamano="chico" onClick={() => void guardarCambios()} disabled={!hayCambios || ocupado}>
              {guardarFijas.isPending ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </>
        }
        columnas={[
          { id: 'codigo', etiqueta: 'Código', ancho: '30%', render: (f) => <span className="mant-tabla__mono">{f.codigo}</span>, valorOrden: (f) => f.codigo },
          {
            id: 'etiqueta',
            etiqueta: 'Etiqueta',
            valorOrden: (f) => f.etiqueta,
            render: (f) => (
              <input
                type="text"
                className="mant-etiquetas__input"
                aria-label={`Etiqueta de ${f.codigo}`}
                value={textoDe(f)}
                maxLength={120}
                onChange={(e) => setBorradores((previos) => ({ ...previos, [f.codigo]: e.target.value }))}
                disabled={ocupado}
              />
            ),
          },
          ...(propias.length > 0
            ? [
                {
                  id: 'estado',
                  etiqueta: 'Estado',
                  ancho: '7rem',
                  valorOrden: estadoDe,
                  render: (f: Fila) => <span className={['mant-estado', f.activo === undefined ? '' : `mant-estado--${f.activo ? 'ok' : 'off'}`].filter(Boolean).join(' ')}>{estadoDe(f)}</span>,
                },
                {
                  id: 'acciones',
                  etiqueta: 'Acciones',
                  ancho: '6rem',
                  render: (f: Fila) =>
                    f.activo === undefined ? null : (
                      <div className="dt-acciones">
                        {f.activo ? (
                          <AccionTabla icono={PowerOff} etiqueta={`Desactivar ${f.codigo}`} disabled={ocupado} onClick={() => setPorDesactivar(f.codigo)} />
                        ) : (
                          <AccionTabla icono={Power} etiqueta={`Reactivar ${f.codigo}`} disabled={ocupado} onClick={() => cambiarEstado(f, true)} />
                        )}
                      </div>
                    ),
                },
              ]
            : []),
        ]}
      />
      {personalizadas ? (
        <div className="mant-catalogo__personalizadas">
          <h4>Opciones personalizadas</h4>
          {admiteNuevas ? (
            <form className="mant-catalogo__agregar" aria-label={`Agregar opción a ${catalogo.titulo}`} onSubmit={agregar}>
              <label>
                Código
                <input type="text" maxLength={40} required value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={ocupado} />
              </label>
              <label>
                Etiqueta
                <input type="text" maxLength={120} required value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} disabled={ocupado} />
              </label>
              <Button type="submit" variant="secondary" tamano="chico" disabled={ocupado}>
                <Plus size={16} aria-hidden="true" />
                Agregar opción
              </Button>
            </form>
          ) : (
            <p className="mant-barra__texto">La app usa una lista fija de tipos de cebo: aquí solo se cambia el texto de cada uno.</p>
          )}
          {errorAlta ? <p className="mant-aviso mant-aviso--error" role="alert">{errorAlta}</p> : null}
        </div>
      ) : null}
      <ConfirmDialog
        abierto={opcionPorDesactivar !== undefined}
        titulo={`Desactivar ${porDesactivar ?? ''}`}
        mensaje="Esta opción dejará de aparecer en formularios nuevos. Los registros existentes la conservarán. Puede reactivarla en cualquier momento."
        etiquetaConfirmar="Desactivar"
        variante="peligro"
        onCancelar={() => setPorDesactivar(null)}
        onConfirmar={() => {
          setPorDesactivar(null);
          if (opcionPorDesactivar) cambiarEstado(opcionPorDesactivar, false);
        }}
      />
    </div>
  );
}

/** §13 — etiquetas de códigos fijos y opciones personalizadas, un catálogo a la vez. */
export function EtiquetasCatalogoSeccion() {
  const etiquetas = useEtiquetasCatalogo();
  const personalizadas = useCatalogosPersonalizados();
  const [seleccion, setSeleccion] = useState<CatalogoEtiquetasId>();
  const [pendiente, setPendiente] = useState(false);
  useAvisarCambios(pendiente);
  /** Lista a la que se quiere pasar con cambios sin guardar: espera la confirmación. */
  const [destino, setDestino] = useState<CatalogoEtiquetasId | null>(null);

  if (etiquetas.isPending) return <EstadoCargando mensaje="Cargando etiquetas…" />;
  if (etiquetas.isError) return <ErrorLectura error={etiquetas.error} recurso="las etiquetas" onReintentar={() => void etiquetas.refetch()} />;

  const activo = etiquetas.data.find((c) => c.id === seleccion) ?? etiquetas.data[0];
  return (
    <div className="mant-seccion">
      <p className="mant-barra__texto">Texto que se muestra en la web, la app y los documentos nuevos. Las etiquetas nuevas no cambian los documentos ya cerrados.</p>
      {personalizadas.isPending && <EstadoCargando mensaje="Cargando opciones personalizadas…" />}
      {personalizadas.isError && (
        <ErrorLectura error={personalizadas.error} recurso="las opciones personalizadas" onReintentar={() => void personalizadas.refetch()} />
      )}
      {activo && (
        <ListaLateral
          etiqueta="Etiquetas de códigos"
          etiquetaSelector="Lista"
          opciones={etiquetas.data.map(({ id, titulo, opciones }) => ({ id, titulo, cantidad: opciones.length + (personalizadas.data?.[id]?.length ?? 0) }))}
          activa={activo.id}
          onElegir={(id) => {
            if (id === activo.id) return;
            if (pendiente) setDestino(id);
            else setSeleccion(id);
          }}
        >
          <TarjetaEtiquetas
            key={activo.id}
            catalogo={activo}
            personalizadas={personalizadas.data && (personalizadas.data[activo.id] ?? [])}
            onPendiente={setPendiente}
          />
        </ListaLateral>
      )}
      <ConfirmDialog
        abierto={destino !== null}
        titulo="Hay cambios sin guardar"
        mensaje={`Si pasa a otra lista se perderá lo que escribió en ${activo?.titulo ?? 'esta lista'}.`}
        etiquetaConfirmar="Descartar cambios"
        etiquetaCancelar="Seguir editando"
        variante="peligro"
        onCancelar={() => setDestino(null)}
        onConfirmar={() => {
          if (destino) setSeleccion(destino);
          setDestino(null);
        }}
      />
    </div>
  );
}
