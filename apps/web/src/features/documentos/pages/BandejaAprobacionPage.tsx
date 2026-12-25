import { useMemo, useState } from 'react';
import type { EstadoDocumento } from '@gafer/contracts';
import { codigoDocumentoVisible } from '@gafer/contracts';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { fechaCorta, fechaLocal } from '../../../shared/lib/fecha';
import { EstadoBadge } from '../components/EstadoBadge';
import { EstadoPdf } from '../components/EstadoPdf';
import { useDocumentosLista } from '../api/use-documentos';
import { CargandoDocumentos, ErrorLecturaDocumentos } from '../components/EstadoConsultaDocumentos';
import { ETIQUETA_TIPO, type TipoDocumentoApi } from '../model/documento-mapper';
import {
  clientesDeDocumentos,
  contarPorEstado,
  filtrarDocumentos,
  FILTROS_VACIOS,
  hayFiltrosActivos,
  type FiltrosBandeja,
} from '../model/filtros-bandeja';
import './bandeja-aprobacion-page.css';

type FiltroEstado = 'TODOS' | EstadoDocumento;

const CHIPS: Array<{ id: FiltroEstado; etiqueta: string; tono: string }> = [
  { id: 'TODOS', etiqueta: 'Todos', tono: 'todos' },
  { id: 'ENVIADO_A_REVISION', etiqueta: 'En revisión', tono: 'amarillo' },
  { id: 'OBSERVADO', etiqueta: 'Observados', tono: 'naranja' },
  { id: 'APROBADO', etiqueta: 'Aprobados', tono: 'verde' },
  { id: 'ENVIADO', etiqueta: 'Enviados', tono: 'verde' },
  { id: 'ANULADO', etiqueta: 'Anulados', tono: 'todos' },
];

const TIPOS: TipoDocumentoApi[] = ['INFORME', 'REPORTE', 'CERTIFICADO'];

interface BandejaAprobacionPageProps {
  onAbrirDocumento?: (id: string) => void;
  /** Filtro con el que se abre la bandeja (p. ej. «En revisión» desde el panel de control). */
  filtroInicial?: FiltroEstado;
}

/**
 * Lista de Documentos: chips por estado con su conteo, barra de filtros (tipo, cliente, fechas y texto) y una tabla
 * cuyas filas abren el detalle. El API entrega la lista completa, así que se filtra en el navegador.
 */
export function BandejaAprobacionPage({ onAbrirDocumento, filtroInicial = 'TODOS' }: BandejaAprobacionPageProps) {
  const consulta = useDocumentosLista();
  const [filtros, setFiltros] = useState<FiltrosBandeja>({ ...FILTROS_VACIOS, estado: filtroInicial });
  const hoy = fechaLocal();

  const todos = useMemo(() => consulta.data ?? [], [consulta.data]);
  const clientes = useMemo(() => clientesDeDocumentos(todos), [todos]);
  // Los conteos siguen a la barra de filtros, pero no al estado: cada chip dice cuántos verías al elegirlo.
  const sinEstado = useMemo(() => filtrarDocumentos(todos, { ...filtros, estado: 'TODOS' }), [todos, filtros]);
  const conteo = useMemo(() => contarPorEstado(sinEstado), [sinEstado]);
  const documentos = useMemo(() => filtrarDocumentos(sinEstado, filtros), [sinEstado, filtros]);
  const cargado = consulta.isSuccess;

  function cambiar<K extends keyof FiltrosBandeja>(clave: K, valor: FiltrosBandeja[K]) {
    setFiltros((f) => ({ ...f, [clave]: valor }));
  }

  return (
    <div className="bandeja-page">
      <TicketHeader
        code={cargado ? `${contarPorEstado(todos).ENVIADO_A_REVISION} en revisión` : 'Documentos'}
        title="Documentos"
        meta="Informes, reportes y certificados, del más reciente al más antiguo"
      />

      <div className="bandeja-page__body">
        <div className="bandeja-chips" role="group" aria-label="Filtrar por estado">
          {CHIPS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filtros.estado === c.id}
              className={`bandeja-chip bandeja-chip--${c.tono}`}
              onClick={() => cambiar('estado', c.id)}
            >
              <span className="bandeja-chip__marca" aria-hidden="true" />
              {c.etiqueta}
              {cargado ? <span className="bandeja-chip__conteo tabular"> {conteo[c.id]}</span> : null}
            </button>
          ))}
        </div>

        <div className="bandeja-filtros">
          <label className="bandeja-filtro">
            <span>Tipo</span>
            <select value={filtros.tipo} onChange={(e) => cambiar('tipo', e.target.value as FiltrosBandeja['tipo'])}>
              <option value="TODOS">Todos</option>
              {TIPOS.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="bandeja-filtro bandeja-filtro--cliente">
            <span>Cliente</span>
            <select value={filtros.clienteId} onChange={(e) => cambiar('clienteId', e.target.value)}>
              <option value="">Todos</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="bandeja-filtro">
            <span>Desde</span>
            <input type="date" value={filtros.desde} max={filtros.hasta || undefined} onChange={(e) => cambiar('desde', e.target.value)} />
          </label>
          <label className="bandeja-filtro">
            <span>Hasta</span>
            <input type="date" value={filtros.hasta} min={filtros.desde || undefined} onChange={(e) => cambiar('hasta', e.target.value)} />
          </label>
          <label className="bandeja-filtro bandeja-filtro--texto">
            <span>Buscar</span>
            <input
              type="search"
              value={filtros.texto}
              placeholder="Código, cliente o sede"
              onChange={(e) => cambiar('texto', e.target.value)}
            />
          </label>
          {hayFiltrosActivos(filtros) ? (
            <button type="button" className="bandeja-limpiar" onClick={() => setFiltros((f) => ({ ...FILTROS_VACIOS, estado: f.estado }))}>
              Limpiar filtros
            </button>
          ) : null}
        </div>

        {consulta.isPending ? (
          <CargandoDocumentos mensaje="Cargando documentos…" />
        ) : consulta.isError ? (
          <ErrorLecturaDocumentos error={consulta.error} recurso="los documentos" onReintentar={() => void consulta.refetch()} />
        ) : todos.length === 0 ? (
          <p className="bandeja-vacio">Todavía no hay documentos registrados. Aparecen aquí cuando el técnico cierra una inspección en la app.</p>
        ) : documentos.length === 0 ? (
          <p className="bandeja-vacio">Ningún documento coincide con los filtros.</p>
        ) : (
          <>
            <p className="bandeja-resumen" aria-live="polite">
              <span className="tabular">{documentos.length}</span> {documentos.length === 1 ? 'documento' : 'documentos'}
            </p>
            <div className="bandeja-tabla-marco">
              <table className="bandeja-tabla">
                <thead>
                  <tr>
                    <th scope="col">Código</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Cliente · sede</th>
                    <th scope="col">Fecha</th>
                    <th scope="col">Estado</th>
                    <th scope="col">PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {documentos.map((d) => (
                    <tr key={d.id} className="bandeja-tabla__fila" onClick={() => onAbrirDocumento?.(d.id)}>
                      <td className="bandeja-tabla__codigo">
                        {/* La fila entera abre el detalle; el botón da el mismo acceso con el teclado (su clic sube a la fila). */}
                        <button
                          type="button"
                          className="bandeja-tabla__abrir"
                          aria-label={`Abrir ${d.codigo ?? 'documento sin número'}`}
                        >
                          {codigoDocumentoVisible(d.codigo)}
                        </button>
                      </td>
                      <td className="bandeja-tabla__tipo">{ETIQUETA_TIPO[d.tipo]}</td>
                      <td className="bandeja-tabla__cliente">
                        <span className="bandeja-tabla__recorte" title={`${d.cliente} · ${d.proyecto}`}>
                          {d.cliente} <span className="bandeja-tabla__sede">· {d.proyecto}</span>
                        </span>
                      </td>
                      <td className="bandeja-tabla__fecha tabular">
                        <time dateTime={d.fecha}>{fechaCorta(d.fecha, hoy)}</time>
                      </td>
                      <td className="bandeja-tabla__estado">
                        <EstadoBadge estado={d.estado} />
                      </td>
                      <td className="bandeja-tabla__pdf">
                        <EstadoPdf estado={d.pdfEstado} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
