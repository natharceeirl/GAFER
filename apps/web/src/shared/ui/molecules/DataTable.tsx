import { useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search, X } from 'lucide-react';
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
}

const comparadorTexto = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function DataTable<T>({
  filas,
  clave,
  columnas,
  busqueda,
  ordenInicial,
  accionesToolbar,
  mensajeVacio = 'No hay resultados.',
  ariaLabel,
}: DataTableProps<T>) {
  const [consulta, setConsulta] = useState('');
  const [orden, setOrden] = useState(ordenInicial);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const consultaNormalizada = normalizarBusqueda(consulta);
  const filasFiltradas = busqueda && consultaNormalizada
    ? filas.filter((fila) => normalizarBusqueda(busqueda.textoBusqueda(fila)).includes(consultaNormalizada))
    : filas;
  const valorOrden = columnas.find((columna) => columna.id === orden?.columnaId)?.valorOrden;
  const filasVisibles = orden && valorOrden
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

  function ordenarPor(columnaId: string) {
    setOrden((anterior) => ({
      columnaId,
      direccion: anterior?.columnaId === columnaId && anterior.direccion === 'asc' ? 'desc' : 'asc',
    }));
  }

  return (
    <div className="dt">
      {busqueda || accionesToolbar != null ? (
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
                onChange={(evento) => setConsulta(evento.target.value)}
              />
              {consulta ? (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() => {
                    setConsulta('');
                    campoBusqueda.current?.focus();
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
          {accionesToolbar != null ? <div className="dt__toolbar-acciones">{accionesToolbar}</div> : null}
        </div>
      ) : null}
      <div className="dt-scroll" tabIndex={0} role="region" aria-label={ariaLabel ? `Desplazamiento de ${ariaLabel}` : 'Desplazamiento de la tabla'}>
        <table className="dt__tabla" aria-label={ariaLabel}>
          <thead>
            <tr>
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
            {filasVisibles.map((fila) => (
              <tr key={clave(fila)}>
                {columnas.map((columna) => (
                  <td key={columna.id} data-alineacion={columna.alineacion}>
                    {columna.render(fila)}
                  </td>
                ))}
              </tr>
            ))}
            {filasVisibles.length === 0 ? (
              <tr>
                <td className="dt__vacio" colSpan={Math.max(1, columnas.length)}>
                  {mensajeVacio}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
