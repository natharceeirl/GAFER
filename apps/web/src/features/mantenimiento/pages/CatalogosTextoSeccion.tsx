import { useEffect, useId, useRef, useState } from 'react';
import { CATALOGOS_CON_VINCULOS, type CatalogoTexto } from '@gafer/contracts';
import { Link2, Pencil, Trash2 } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActualizarCatalogoTexto, useAgregarItemCatalogo, useCatalogosTexto } from '../api/use-catalogos-texto';
import { AccionTabla } from '../components/AccionTabla';
import { PanelVinculos, resumenVinculo } from '../components/PanelVinculos';
import { ErrorLectura } from '../components/ErrorLectura';
import { quitarItem, reemplazarItem, validarItem } from '../model/catalogo-texto';
import '../../cliente-expediente/components/dialogo-estado-trabajo.css';

type AccionItem = { item: string; posicion: number } & (
  | { tipo: 'editar'; texto: string }
  | { tipo: 'vinculos' | 'quitar' }
);

/** Un catálogo de texto editable (§7.7): agregar, renombrar y quitar textos sin intervención del desarrollador. */
function TarjetaCatalogo({ catalogo, hallazgos }: { catalogo: CatalogoTexto; hallazgos: readonly string[] }) {
  const admiteVinculos = (CATALOGOS_CON_VINCULOS as readonly string[]).includes(catalogo.id);
  const agregar = useAgregarItemCatalogo();
  const reemplazar = useActualizarCatalogoTexto();
  const [nuevo, setNuevo] = useState('');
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
    agregar.mutate({ id: catalogo.id, item: nuevo }, { onSuccess: () => setNuevo('') });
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
    reemplazar.mutate({ id: catalogo.id, items: reemplazarItem(catalogo.items, posicion, accion.texto) }, { onSuccess: () => setAccion(null) });
  }

  function alternarAccion(siguiente: AccionItem) {
    limpiarErrores();
    const mismaAccion = accion?.tipo === siguiente.tipo && accion.posicion === siguiente.posicion && accion.item === siguiente.item;
    setAccion(mismaAccion ? null : siguiente);
  }

  function quitar(posicion: number) {
    limpiarErrores();
    reemplazar.mutate({ id: catalogo.id, items: quitarItem(catalogo.items, posicion) }, { onSettled: () => setAccion(null) });
  }

  return (
    <div className="mant-catalogo">
      <h3>{catalogo.titulo}</h3>
      {admiteVinculos && (
        <p id={idAyudaVinculos} className="mant-barra__texto mant-catalogo__ayuda">
          Usa Vínculos para elegir en qué tipos de servicio aparece cada opción.
          {catalogo.id === 'acciones-correctivas' && ' También puedes indicar a qué hallazgos responde cada acción.'}
        </p>
      )}
      <ul className="mant-catalogo__lista">
        {catalogo.items.map((item, i) => {
          const abierta = accion?.posicion === i && accion.item === item ? accion : null;
          const resumen = admiteVinculos ? resumenVinculo(catalogo.vinculos?.[item]) : null;
          return (
            <li key={`${item}-${i}`}>
              <span>
                {item}
                {resumen && <small className="mant-tabla__detalle">{resumen}</small>}
              </span>
              <span className="mant-acciones">
                {admiteVinculos && (
                  <AccionTabla
                    icono={Link2}
                    etiqueta={`Vínculos de ${item}`}
                    aria-describedby={idAyudaVinculos}
                    aria-expanded={abierta?.tipo === 'vinculos'}
                    onClick={() => alternarAccion({ tipo: 'vinculos', item, posicion: i })}
                    disabled={ocupado}
                  />
                )}
                <AccionTabla icono={Pencil} etiqueta={`Editar ${item}`} aria-expanded={abierta?.tipo === 'editar'} onClick={() => alternarAccion({ tipo: 'editar', item, posicion: i, texto: item })} disabled={ocupado} />
                <AccionTabla icono={Trash2} etiqueta={`Quitar ${item}`} aria-expanded={abierta?.tipo === 'quitar'} onClick={() => alternarAccion({ tipo: 'quitar', item, posicion: i })} disabled={ocupado} />
              </span>
              {abierta && (
                <div ref={panelRef} className="mant-catalogo__panel">
                  {abierta.tipo === 'editar' && (
                    <div className="mant-catalogo__edicion">
                      <input
                        ref={edicionRef}
                        type="text"
                        aria-label={`Texto de ${item}`}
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
                      item={item}
                      hallazgos={catalogo.id === 'acciones-correctivas' ? hallazgos : null}
                      onCerrar={() => setAccion((actual) => actual === abierta ? null : actual)}
                    />
                  )}
                  {abierta.tipo === 'quitar' && (
                    <div className="dialogo-estado" role="dialog" aria-labelledby={`${idConfirmacion}-titulo`}>
                      <p id={`${idConfirmacion}-titulo`} className="dialogo-estado__titulo">
                        ¿Quitar «{item}» de {catalogo.titulo}?
                      </p>
                      <p className="mant-barra__texto">
                        Deja de ofrecerse en los formularios desde ahora; los cambios no alteran lo ya registrado en visitas y documentos.
                      </p>
                      <div className="dialogo-estado__acciones">
                        <Button type="button" onClick={() => quitar(i)} disabled={ocupado}>Sí, quitar</Button>
                        <Button type="button" variant="secondary" onClick={() => setAccion(null)} disabled={ocupado}>Volver</Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mant-catalogo__agregar">
        <input
          type="text"
          aria-label={`Nuevo texto en ${catalogo.titulo}`}
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          placeholder="Agregar texto al catálogo…"
          onKeyDown={(e) => e.key === 'Enter' && agregarTexto()}
          disabled={ocupado}
        />
        <Button type="button" variant="secondary" onClick={agregarTexto} disabled={ocupado}>
          Agregar
        </Button>
      </div>
    </div>
  );
}

/** Catálogos de texto que el rol puede editar; el API deja fuera los solo de Administrador para el Supervisor. */
export function CatalogosTextoSeccion() {
  const catalogos = useCatalogosTexto();
  const [seleccion, setSeleccion] = useState<CatalogoTexto['id']>();
  const idPanel = useId();

  if (catalogos.isPending) return <EstadoCargando mensaje="Cargando catálogos…" />;
  if (catalogos.isError) return <ErrorLectura error={catalogos.error} recurso="los catálogos de texto" onReintentar={() => void catalogos.refetch()} />;

  const activo = catalogos.data.find((catalogo) => catalogo.id === seleccion) ?? catalogos.data[0];
  const hallazgos = catalogos.data.find((catalogo) => catalogo.id === 'hallazgos')?.items ?? [];

  return (
    <div className="mant-seccion">
      <p className="mant-barra__texto">
        Los cambios se aplican a los formularios desde ese momento y no alteran lo ya registrado en visitas y documentos.
      </p>
      {activo && (
        <div className="mant-catalogos-nav" role="group" aria-label="Catálogos de texto">
          {catalogos.data.map((catalogo) => (
            <Button
              key={catalogo.id}
              type="button"
              variant={catalogo.id === activo.id ? 'primary' : 'secondary'}
              aria-pressed={catalogo.id === activo.id}
              aria-controls={`${idPanel}-${catalogo.id}`}
              onClick={() => setSeleccion(catalogo.id)}
            >
              {catalogo.titulo}
            </Button>
          ))}
        </div>
      )}
      {catalogos.data.map((catalogo) => (
        <div key={catalogo.id} id={`${idPanel}-${catalogo.id}`} hidden={catalogo.id !== activo?.id}>
          <TarjetaCatalogo catalogo={catalogo} hallazgos={hallazgos} />
        </div>
      ))}
    </div>
  );
}
