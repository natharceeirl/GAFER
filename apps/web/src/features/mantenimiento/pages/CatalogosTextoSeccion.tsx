import { useEffect, useId, useRef, useState } from 'react';
import { CATALOGOS_CON_VINCULOS, type CatalogoTexto } from '@gafer/contracts';
import { Link2, Pencil, Plus, Trash2 } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { ListaLateral } from '../../../shared/ui/molecules/ListaLateral';
import { toast } from '../../../shared/lib/toast';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarCatalogoTexto, useAgregarItemCatalogo, useCatalogosTexto } from '../api/use-catalogos-texto';
import { AccionTabla } from '../components/AccionTabla';
import { ChipsVinculo, PanelVinculos, textosVinculo } from '../components/PanelVinculos';
import { ErrorLectura } from '../components/ErrorLectura';
import { quitarItem, reemplazarItem, validarItem } from '../model/catalogo-texto';
import '../../cliente-expediente/components/dialogo-estado-trabajo.css';
import { confirmarSalida, useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

type AccionItem = { item: string; posicion: number } & (
  | { tipo: 'editar'; texto: string }
  | { tipo: 'vinculos' | 'quitar' }
);

/** Ayuda del ícono de vínculos: solo la llevan los catálogos que cambian según el servicio. */
const AYUDA_SERVICIOS = 'Use «Servicios donde aparece» para elegir en qué servicios se ofrece cada texto';

/** Catálogos con más opciones que esto muestran el buscador. */
const LARGO_PARA_BUSCAR = 8;

interface FilaCatalogo {
  item: string;
  posicion: number;
}

/** Un catálogo de texto editable (§7.7): agregar, renombrar y quitar textos sin intervención del desarrollador. */
function TarjetaCatalogo({ catalogo, hallazgos }: { catalogo: CatalogoTexto; hallazgos: readonly string[] }) {
  const admiteVinculos = (CATALOGOS_CON_VINCULOS as readonly string[]).includes(catalogo.id);
  const conHallazgos = catalogo.id === 'acciones-correctivas';
  const agregar = useAgregarItemCatalogo();
  const reemplazar = useActualizarCatalogoTexto();
  const [nuevo, setNuevo] = useState('');
  const [agregado, setAgregado] = useState<string | null>(null);
  const [accion, setAccion] = useState<AccionItem | null>(null);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const edicionRef = useRef<HTMLInputElement>(null);
  const idConfirmacion = useId();
  const idAyudaVinculos = useId();

  const tipoActivo = accion?.tipo;
  const itemActivo = accion?.item;
  const posicionActiva = accion?.posicion;
  useEffect(() => {
    edicionRef.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [tipoActivo, itemActivo, posicionActiva]);

  const ocupado = agregar.isPending || reemplazar.isPending;
  const error = errorLocal ?? (agregar.error ? mensajeDeError(agregar.error) : reemplazar.error ? mensajeDeError(reemplazar.error) : null);
  const filas: FilaCatalogo[] = catalogo.items.map((item, posicion) => ({ item, posicion }));
  const abierta = accion && catalogo.items[accion.posicion] === accion.item ? accion : null;

  useAvisarCambios(nuevo.trim() !== '');
  useAvisarCambios(abierta?.tipo === 'editar' && abierta.texto !== abierta.item, idConfirmacion);

  function limpiarErrores() {
    setErrorLocal(null);
    agregar.reset();
    reemplazar.reset();
  }

  function agregarTexto() {
    limpiarErrores();
    const problema = validarItem(nuevo, catalogo.items);
    if (problema) {
      setErrorLocal(problema);
      return;
    }
    const texto = nuevo.trim();
    agregar.mutate({ id: catalogo.id, item: nuevo }, {
      onSuccess: () => {
        setNuevo('');
        setAgregado(texto);
        toast.exito(`«${texto}» agregado a ${catalogo.titulo}.`);
      },
    });
  }

  function guardarEdicion() {
    if (accion?.tipo !== 'editar') return;
    const { posicion } = accion;
    if (catalogo.items[posicion] !== accion.item) return;
    limpiarErrores();
    if (accion.texto.trim() === accion.item) {
      setAccion(null);
      return;
    }
    const problema = validarItem(accion.texto, catalogo.items.filter((_, i) => i !== posicion));
    if (problema) {
      setErrorLocal(problema);
      return;
    }
    const texto = accion.texto.trim();
    reemplazar.mutate({ id: catalogo.id, items: reemplazarItem(catalogo.items, posicion, accion.texto) }, {
      onSuccess: () => {
        setAccion(null);
        setAgregado(texto);
        toast.exito(`Texto actualizado: «${texto}».`);
      },
    });
  }

  function alternarAccion(siguiente: AccionItem) {
    confirmarSalida(() => {
      limpiarErrores();
      const mismaAccion = accion?.tipo === siguiente.tipo && accion.posicion === siguiente.posicion && accion.item === siguiente.item;
      setAccion(mismaAccion ? null : siguiente);
    }, { ambito: idConfirmacion, mensaje: `Si continúa se perderá lo que cambió en «${accion?.item ?? ''}».` });
  }

  function quitar(posicion: number) {
    limpiarErrores();
    const texto = catalogo.items[posicion];
    reemplazar.mutate({ id: catalogo.id, items: quitarItem(catalogo.items, posicion) }, {
      onSuccess: () => toast.exito(`«${texto}» se quitó de ${catalogo.titulo}.`),
      onSettled: () => setAccion(null),
    });
  }

  return (
    <div className="mant-catalogo">
      <h3>{catalogo.titulo}</h3>
      {error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {error}
        </p>
      ) : null}
      {admiteVinculos && (
        <p id={idAyudaVinculos} className="mant-barra__texto mant-catalogo__ayuda">
          {AYUDA_SERVICIOS}{conHallazgos ? ' y a qué hallazgos responde.' : '.'}
        </p>
      )}
      {abierta && (
        <div ref={panelRef} className="mant-catalogo__panel">
          {abierta.tipo === 'editar' && (
            <div className="mant-catalogo__edicion">
              <input
                ref={edicionRef}
                type="text"
                aria-label={`Texto de ${abierta.item}`}
                value={abierta.texto}
                onChange={(e) => setAccion({ ...abierta, texto: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && guardarEdicion()}
                disabled={ocupado}
              />
              <span className="mant-acciones">
                <button type="button" className="mant-enlace" onClick={guardarEdicion} disabled={ocupado}>Guardar</button>
                <button type="button" className="mant-enlace" onClick={() => setAccion(null)} disabled={ocupado}>Cancelar</button>
              </span>
            </div>
          )}
          {abierta.tipo === 'vinculos' && (
            <PanelVinculos
              catalogo={catalogo}
              item={abierta.item}
              ambito={idConfirmacion}
              hallazgos={conHallazgos ? hallazgos : null}
              onCerrar={() => setAccion((actual) => (actual === abierta ? null : actual))}
            />
          )}
          {abierta.tipo === 'quitar' && (
            <div className="dialogo-estado" role="dialog" aria-labelledby={`${idConfirmacion}-titulo`}>
              <p id={`${idConfirmacion}-titulo`} className="dialogo-estado__titulo">
                ¿Quitar «{abierta.item}» de {catalogo.titulo}?
              </p>
              <p className="mant-barra__texto">
                Deja de ofrecerse en los formularios desde ahora; los cambios no alteran lo ya registrado en visitas y documentos.
              </p>
              <div className="dialogo-estado__acciones">
                <Button type="button" onClick={() => quitar(abierta.posicion)} disabled={ocupado}>Sí, quitar</Button>
                <Button type="button" variant="secondary" onClick={() => setAccion(null)} disabled={ocupado}>Volver</Button>
              </div>
            </div>
          )}
        </div>
      )}
      <DataTable
        filas={filas}
        clave={(f) => f.item}
        ariaLabel={catalogo.titulo}
        resaltarId={agregado}
        busqueda={catalogo.items.length > LARGO_PARA_BUSCAR ? { placeholder: `Buscar en ${catalogo.titulo.toLowerCase()}…`, textoBusqueda: (f) => [f.item, ...textosVinculo(catalogo.vinculos?.[f.item])].join(' ') } : undefined}
        accionesToolbar={
          <div className="mant-catalogo__agregar">
            <input
              type="text"
              aria-label={`Nuevo texto en ${catalogo.titulo}`}
              value={nuevo}
              onChange={(e) => setNuevo(e.target.value)}
              placeholder="Escriba un texto nuevo…"
              onKeyDown={(e) => e.key === 'Enter' && agregarTexto()}
              disabled={ocupado}
            />
            <Button type="button" tamano="chico" onClick={agregarTexto} disabled={ocupado}>
              <Plus size={16} aria-hidden="true" />
              Agregar
            </Button>
          </div>
        }
        mensajeVacio={catalogo.items.length ? 'Ningún texto coincide con la búsqueda.' : 'El catálogo todavía no tiene textos.'}
        columnas={[
          {
            id: 'texto',
            etiqueta: admiteVinculos ? 'Texto y servicios donde aparece' : 'Texto',
            valorOrden: (f) => f.item,
            render: ({ item }) =>
              admiteVinculos ? (
                <div className="mant-vinculado">
                  <span>{item}</span>
                  <ChipsVinculo vinculo={catalogo.vinculos?.[item]} conHallazgos={conHallazgos} />
                </div>
              ) : item,
          },
          {
            id: 'acciones',
            etiqueta: 'Acciones',
            ancho: admiteVinculos ? '9rem' : '6.5rem',
            render: ({ item, posicion }) => {
              const activa = abierta?.posicion === posicion ? abierta : null;
              return (
                <div className="dt-acciones">
                  {admiteVinculos && (
                    <AccionTabla
                      icono={Link2}
                      etiqueta={`Servicios donde aparece ${item}`}
                      aria-describedby={idAyudaVinculos}
                      aria-expanded={activa?.tipo === 'vinculos'}
                      onClick={() => alternarAccion({ tipo: 'vinculos', item, posicion })}
                      disabled={ocupado}
                    />
                  )}
                  <AccionTabla icono={Pencil} etiqueta={`Editar ${item}`} aria-expanded={activa?.tipo === 'editar'} onClick={() => alternarAccion({ tipo: 'editar', item, posicion, texto: item })} disabled={ocupado} />
                  <AccionTabla icono={Trash2} etiqueta={`Quitar ${item}`} aria-expanded={activa?.tipo === 'quitar'} onClick={() => alternarAccion({ tipo: 'quitar', item, posicion })} disabled={ocupado} />
                </div>
              );
            },
          },
        ]}
      />
    </div>
  );
}

/** Catálogos de texto que el rol puede editar; el API deja fuera los solo de Administrador para el Supervisor. */
export function CatalogosTextoSeccion() {
  const catalogos = useCatalogosTexto();
  const [seleccion, setSeleccion] = useState<CatalogoTexto['id']>();

  if (catalogos.isPending) return <EstadoCargando mensaje="Cargando catálogos…" />;
  if (catalogos.isError) return <ErrorLectura error={catalogos.error} recurso="los catálogos de texto" onReintentar={() => void catalogos.refetch()} />;

  const activo = catalogos.data.find((catalogo) => catalogo.id === seleccion) ?? catalogos.data[0];
  const hallazgos = catalogos.data.find((catalogo) => catalogo.id === 'hallazgos')?.items ?? [];

  return (
    <div className="mant-seccion">
      <p className="mant-barra__texto">Los cambios valen desde ahora y no alteran lo ya registrado.</p>
      {activo && (
        <ListaLateral
          etiqueta="Catálogos de texto"
          etiquetaSelector="Catálogo"
          opciones={catalogos.data.map(({ id, titulo, items }) => ({ id, titulo, cantidad: items.length }))}
          activa={activo.id}
          onElegir={setSeleccion}
        >
          {/* Todos siguen montados para conservar lo escrito al pasar de uno a otro. */}
          {catalogos.data.map((catalogo) => (
            <div key={catalogo.id} hidden={catalogo.id !== activo.id}>
              <TarjetaCatalogo catalogo={catalogo} hallazgos={hallazgos} />
            </div>
          ))}
        </ListaLateral>
      )}
    </div>
  );
}
