import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight, Clock, Search, X } from 'lucide-react';
import { Button } from '../atoms/Button';
import { normalizarBusqueda } from './normalizar-busqueda';
import './data-table.css';

export interface ColumnaTabla<T> {
  id: string;
  etiqueta: string;
  render: (fila: T) => ReactNode;
  valorOrden?: (fila: T) => string | number | null | undefined;
  alineacion?: 'izq' | 'der' | 'centro';
  ancho?: string;
}

interface OrdenTabla {
  columnaId: string;
  direccion: 'asc' | 'desc';
}

interface DataTableProps<T> {
  filas: T[];
  clave: (fila: T) => string;
  columnas: ColumnaTabla<T>[];
  busqueda?: { placeholder?: string; textoBusqueda: (fila: T) => string };
  ordenInicial?: OrdenTabla;
  accionesToolbar?: ReactNode;
  mensajeVacio?: string;
  ariaLabel?: string;
  paginacion?: false | { tamanoInicial?: number; opciones?: number[] };
  /** Clave de la fila recién creada o editada: se muestra primera y resaltada (0.4). */
  resaltarId?: string | null;
  /** Orden «Más recientes» por fecha de alta (ISO); `inicial` lo deja aplicado al abrir. */
  recientes?: { valor: (fila: T) => string | null | undefined; inicial?: boolean };
  /** Detalle desplegable por fila, para datos secundarios que no merecen columna propia. */
  detalle?: (fila: T) => ReactNode;
  /** Nombre de la fila en el botón del detalle («Ver detalle de …»); por defecto, su clave. */
  etiquetaFila?: (fila: T) => string;
}

/** Id interno del orden «Más recientes»: no es una columna visible. */
const ORDEN_RECIENTES = '__recientes';

const comparadorTexto = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
/** Diez filas caben en una pantalla de oficina sin desplazarse; quien quiera más lo elige en «Filas por página». */
const TAMANO_PREDETERMINADO = 10;
const OPCIONES_PREDETERMINADAS = [10, 15, 25, 50];

function esTamanoValido(tamano: number) {
  return Number.isInteger(tamano) && tamano > 0;
}

export function DataTable<T>({
  filas,
  clave,
  columnas,
  busqueda,
  ordenInicial,
  accionesToolbar,
  mensajeVacio = 'No hay resultados.',
  ariaLabel,
  paginacion,
  resaltarId = null,
  recientes,
  detalle,
  etiquetaFila,
}: DataTableProps<T>) {
  const { tamanoInicial = TAMANO_PREDETERMINADO, opciones = OPCIONES_PREDETERMINADAS } = paginacion || {};
  const [consulta, setConsulta] = useState('');
  const [orden, setOrden] = useState<OrdenTabla | undefined>(
    recientes?.inicial ? { columnaId: ORDEN_RECIENTES, direccion: 'desc' } : ordenInicial,
  );
  const [abiertas, setAbiertas] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState(() => esTamanoValido(tamanoInicial) ? tamanoInicial : TAMANO_PREDETERMINADO);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const [desborda, setDesborda] = useState(false);
  // Solo una tabla más ancha que su marco lleva barra propia (horizontal). Si cabe, el marco no es un contenedor de
  // desplazamiento: el único scroll es el de la página y el encabezado queda fijo a la vista.
  useLayoutEffect(() => {
    const el = marco.current;
    const tabla = el?.querySelector('table');
    if (!el || !tabla || typeof ResizeObserver === 'undefined') return undefined;
    const medir = () => setDesborda(tabla.offsetWidth > el.clientWidth + 1);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    observador.observe(tabla);
    return () => observador.disconnect();
  }, []);
  const consultaNormalizada = normalizarBusqueda(consulta);
  const filasFiltradas = busqueda && consultaNormalizada
    ? filas.filter((fila) => normalizarBusqueda(busqueda.textoBusqueda(fila)).includes(consultaNormalizada))
    : filas;
  const valorOrden = orden?.columnaId === ORDEN_RECIENTES
    ? recientes?.valor
    : columnas.find((columna) => columna.id === orden?.columnaId)?.valorOrden;
  const filasOrdenadas = orden && valorOrden
    ? filasFiltradas
        .map((fila) => ({ fila, valor: valorOrden(fila) }))
        .sort(({ valor: a }, { valor: b }) => {
          if (a == null) return b == null ? 0 : 1;
          if (b == null) return -1;
          const diferencia = typeof a === 'number' && typeof b === 'number' ? a - b : comparadorTexto.compare(String(a), String(b));
          return orden.direccion === 'asc' ? diferencia : -diferencia;
        })
        .map(({ fila }) => fila)
    : filasFiltradas;
  // La fila recién guardada va primera: así se ve sin buscarla aunque el orden la deje en otra página.
  const nueva = resaltarId ? filasOrdenadas.find((fila) => clave(fila) === resaltarId) : undefined;
  const filasVisibles = nueva ? [nueva, ...filasOrdenadas.filter((fila) => fila !== nueva)] : filasOrdenadas;
  const [resaltadaAnterior, setResaltadaAnterior] = useState(resaltarId);
  if (resaltarId !== resaltadaAnterior) {
    setResaltadaAnterior(resaltarId);
    if (resaltarId) setPagina(1);
  }

  const totalFilas = filasVisibles.length;
  const [totalAnterior, setTotalAnterior] = useState(totalFilas);
  if (totalFilas !== totalAnterior) {
    setTotalAnterior(totalFilas);
    if (totalFilas < totalAnterior) setPagina(1);
  }

  const mostrarPaginacion = paginacion !== false && totalFilas > 10;
  const paginas = Math.ceil(totalFilas / tamano);
  const inicio = (pagina - 1) * tamano;
  const fin = Math.min(inicio + tamano, totalFilas);
  const filasPagina = mostrarPaginacion ? filasVisibles.slice(inicio, fin) : filasVisibles;
  const tamanosDisponibles = [...new Set([...opciones.filter(esTamanoValido), tamano])];

  function cambiarConsulta(valor: string) {
    setConsulta(valor);
    setPagina(1);
  }

  function alternarRecientes() {
    setOrden((anterior) => (anterior?.columnaId === ORDEN_RECIENTES ? ordenInicial : { columnaId: ORDEN_RECIENTES, direccion: 'desc' }));
    setPagina(1);
  }

  function alternarDetalle(id: string) {
    setAbiertas((previas) => (previas.includes(id) ? previas.filter((x) => x !== id) : [...previas, id]));
  }

  function ordenarPor(columnaId: string) {
    setOrden((anterior) => ({
      columnaId,
      direccion: anterior?.columnaId === columnaId && anterior.direccion === 'asc' ? 'desc' : 'asc',
    }));
    setPagina(1);
  }

  return (
    <div className="dt">
      {busqueda || recientes || accionesToolbar != null ? (
        <div className="dt__toolbar">
          {busqueda ? (
            <div className="dt__busqueda">
              <Search size={16} aria-hidden="true" />
              <input
                ref={campoBusqueda}
                type="search"
                aria-label="Buscar en la tabla"
                placeholder={busqueda.placeholder ?? 'Buscar…'}
                value={consulta}
                onChange={(evento) => cambiarConsulta(evento.target.value)}
              />
              {consulta ? (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() => {
                    cambiarConsulta('');
                    campoBusqueda.current?.focus();
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
          {recientes || accionesToolbar != null ? (
            <div className="dt__toolbar-acciones">
              {recientes ? (
                <button type="button" className="dt__recientes" aria-pressed={orden?.columnaId === ORDEN_RECIENTES} onClick={alternarRecientes}>
                  <Clock size={15} aria-hidden="true" />
                  Más recientes
                </button>
              ) : null}
              {accionesToolbar}
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        ref={marco}
        className={desborda ? 'dt-scroll dt-scroll--horizontal' : 'dt-scroll'}
        // La región solo recibe el foco cuando hay algo que desplazar con el teclado.
        {...(desborda
          ? { tabIndex: 0, role: 'region', 'aria-label': ariaLabel ? `Desplazamiento de ${ariaLabel}` : 'Desplazamiento de la tabla' }
          : {})}
      >
        <table className="dt__tabla" aria-label={ariaLabel}>
          <thead>
            <tr>
              {detalle ? (
                <th scope="col" className="dt__col-detalle">
                  <span className="dt__solo-lector">Detalle</span>
                </th>
              ) : null}
              {columnas.map((columna) => {
                const direccion = columna.id === orden?.columnaId ? orden.direccion : undefined;
                const ariaSort = direccion === 'asc' ? 'ascending' : direccion === 'desc' ? 'descending' : 'none';
                const Icono = direccion === 'asc' ? ArrowUp : direccion === 'desc' ? ArrowDown : ArrowUpDown;
                return (
                  <th
                    key={columna.id}
                    scope="col"
                    data-alineacion={columna.alineacion}
                    style={columna.ancho ? { width: columna.ancho } : undefined}
                    aria-sort={columna.valorOrden ? ariaSort : undefined}
                  >
                    {columna.valorOrden ? (
                      <button type="button" className="dt__orden" onClick={() => ordenarPor(columna.id)}>
                        {columna.etiqueta}
                        <Icono size={15} aria-hidden="true" />
                      </button>
                    ) : columna.etiqueta}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filasPagina.map((fila) => {
              const id = clave(fila);
              const esNueva = fila === nueva;
              const abierta = detalle ? abiertas.includes(id) : false;
              const idDetalle = `dt-detalle-${id}`;
              return (
                <Fragment key={id}>
                  <tr
                    className={esNueva ? 'dt__fila--nueva' : undefined}
                    aria-description={esNueva ? 'Recién guardado' : undefined}
                  >
                    {detalle ? (
                      <td className="dt__col-detalle">
                        <button
                          type="button"
                          className="dt__detalle-boton"
                          aria-expanded={abierta}
                          aria-controls={abierta ? idDetalle : undefined}
                          aria-label={`Ver detalle de ${etiquetaFila ? etiquetaFila(fila) : id}`}
                          onClick={() => alternarDetalle(id)}
                        >
                          <ChevronDown size={16} aria-hidden="true" />
                        </button>
                      </td>
                    ) : null}
                    {columnas.map((columna) => (
                      <td key={columna.id} data-alineacion={columna.alineacion}>
                        {columna.render(fila)}
                      </td>
                    ))}
                  </tr>
                  {detalle && abierta ? (
                    <tr id={idDetalle} className={esNueva ? 'dt__detalle dt__fila--nueva' : 'dt__detalle'}>
                      <td colSpan={columnas.length + 1}>{detalle(fila)}</td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
            {filasVisibles.length === 0 ? (
              <tr>
                <td className="dt__vacio" colSpan={Math.max(1, columnas.length + (detalle ? 1 : 0))}>
                  {mensajeVacio}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {mostrarPaginacion ? (
        <nav className="dt__paginacion" aria-label={ariaLabel ? `Paginación de ${ariaLabel}` : 'Paginación de la tabla'}>
          <span role="status">Mostrando {inicio + 1}–{fin} de {totalFilas}</span>
          <div className="dt__paginacion-controles">
            <label className="dt__paginacion-tamano">
              Filas por página
              <select
                aria-label="Filas por página"
                value={tamano}
                onChange={(evento) => {
                  setTamano(Number(evento.target.value));
                  setPagina(1);
                }}
              >
                {tamanosDisponibles.map((opcion) => <option key={opcion} value={opcion}>{opcion}</option>)}
              </select>
            </label>
            <div className="dt__paginacion-navegacion">
              <span>Página {pagina} de {paginas}</span>
              <Button variant="secondary" type="button" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>
                <ChevronLeft size={16} aria-hidden="true" />
                Anterior
              </Button>
              <Button variant="secondary" type="button" disabled={pagina === paginas} onClick={() => setPagina(pagina + 1)}>
                Siguiente
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
