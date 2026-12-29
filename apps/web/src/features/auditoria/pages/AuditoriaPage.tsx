import { useId, useState, type FormEvent } from 'react';
import type { EventoAuditoriaListado } from '@gafer/contracts';
import { ChevronDown, Eye } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { guardarArchivo as guardarArchivoNavegador } from '../../documentos/model/descarga';
import { POR_PAGINA, type FiltrosAuditoria } from '../api/auditoria-api';
import { useExportarAuditoria, useRegistroAuditoria } from '../api/use-auditoria';
import { DetalleEventoDrawer } from '../components/DetalleEventoDrawer';
import {
  describirAccion,
  identidadEntidad,
  legible,
  NOMBRE_ACCION,
  NOMBRE_ENTIDAD,
  NOMBRE_MODULO,
  NOMBRE_ROL_AUDITORIA,
  nombreAccion,
  nombreDe,
  nombreEntidad,
} from '../model/etiquetas';
import './auditoria-page.css';
import { RangoFechas } from '../../../shared/ui/molecules/CampoFecha';
import { fechaHoraCorta } from '../../../shared/lib/fecha';
import { toast } from '../../../shared/lib/toast';

/** Filtros que se usan menos: quedan detrás de «Más filtros», con la cuenta de los que tienen valor. */
const FILTROS_EXTRA = ['actorRol', 'actorUsuario', 'accion', 'entidad', 'entidadId'] as const satisfies ReadonlyArray<keyof FiltrosAuditoria>;

/** Opciones por nombre, más los códigos sin nombre que haya en la página (eventos de versiones anteriores). */
function opcionesDe(nombres: Record<string, string>, enPagina: string[], nombrar: (codigo: string) => string): Array<[string, string]> {
  const codigos = new Set([...Object.keys(nombres), ...enPagina]);
  return [...codigos].map((c): [string, string] => [c, nombrar(c)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
}

const rolEvento = (e: EventoAuditoriaListado) => nombreDe(NOMBRE_ROL_AUDITORIA, e.actorRol);
const moduloEvento = (e: EventoAuditoriaListado) => nombreDe(NOMBRE_MODULO, e.modulo);
const entidadEvento = (e: EventoAuditoriaListado) => [nombreEntidad(e.entidad), identidadEntidad(e)].filter(Boolean).join(' · ');

const dos = (n: number) => String(n).padStart(2, '0');

function nombreArchivo(ahora = new Date()): string {
  const fecha = `${ahora.getFullYear()}${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}`;
  return `auditoria-${fecha}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}.csv`;
}

/** Quita los filtros vacíos y los espacios sobrantes. */
function limpiar(filtros: FiltrosAuditoria): FiltrosAuditoria {
  const limpios: FiltrosAuditoria = {};
  for (const [clave, valor] of Object.entries(filtros) as Array<[keyof FiltrosAuditoria, string | undefined]>) {
    const texto = valor?.trim();
    if (texto) limpios[clave] = texto;
  }
  return limpios;
}

interface SeleccionProps {
  etiqueta: string;
  valor: string | undefined;
  todos: string;
  opciones: Array<[string, string]>;
  onCambiar: (valor: string) => void;
}

function Seleccion({ etiqueta, valor = '', todos, opciones, onCambiar }: SeleccionProps) {
  return (
    <label>
      <span>{etiqueta}</span>
      <select value={valor} onChange={(e) => onCambiar(e.target.value)}>
        <option value="">{todos}</option>
        {/* Lo elegido no desaparece de la lista aunque la página nueva ya no lo traiga. */}
        {valor && !opciones.some(([codigo]) => codigo === valor) ? <option value={valor}>{legible(valor)}</option> : null}
        {opciones.map(([codigo, nombre]) => (
          <option key={codigo} value={codigo}>
            {nombre}
          </option>
        ))}
      </select>
    </label>
  );
}

interface Props {
  /** Entrega el CSV al navegador; se puede reemplazar en las pruebas. */
  guardarArchivo?: (archivo: Blob, nombre: string) => void;
}

/**
 * Registro de auditoría completo (GAF-75), exclusivo del Administrador (decisión C6). Solo lectura: nadie puede
 * editar ni borrar un evento (la base de datos lo impide). Filtra, pagina, muestra el detalle y exporta a CSV.
 */
export function AuditoriaPage({ guardarArchivo = guardarArchivoNavegador }: Props) {
  const [borrador, setBorrador] = useState<FiltrosAuditoria>({});
  const [filtros, setFiltros] = useState<FiltrosAuditoria>({});
  const [offset, setOffset] = useState(0);
  const [masFiltros, setMasFiltros] = useState(false);
  const idExtra = useId();
  const [abierto, setAbierto] = useState<EventoAuditoriaListado | null>(null);

  const consulta = useRegistroAuditoria(filtros, offset);
  const exportar = useExportarAuditoria();

  const cambiar = (campo: keyof FiltrosAuditoria, valor: string) => setBorrador((prev) => ({ ...prev, [campo]: valor }));

  function buscar(e: FormEvent) {
    e.preventDefault();
    setFiltros(limpiar(borrador));
    setOffset(0);
    exportar.reset();
  }

  function limpiarFiltros() {
    setBorrador({});
    setFiltros({});
    setOffset(0);
    exportar.reset();
  }

  function exportarCsv() {
    exportar.mutate(filtros, {
      onSuccess: (archivo) => {
        guardarArchivo(archivo, nombreArchivo());
        toast.exito('Registro de auditoría exportado a CSV.');
      },
    });
  }

  const extraActivos = FILTROS_EXTRA.filter((campo) => borrador[campo]?.trim()).length;
  const pagina = consulta.data;
  const total = pagina?.total ?? 0;
  const eventos = pagina?.items ?? [];
  const columnas: ColumnaTabla<EventoAuditoriaListado>[] = [
    {
      id: 'fecha', etiqueta: 'Fecha (Lima)', valorOrden: (e) => Date.parse(e.createdAt),
      render: (e) => <time className="aud-tabla__fecha tabular" dateTime={e.createdAt}>{fechaHoraCorta(e.createdAt)}</time>,
    },
    {
      id: 'usuario', etiqueta: 'Usuario', valorOrden: (e) => e.actorUsuario,
      render: (e) => <span className="aud-tabla__mono">{e.actorUsuario}</span>,
    },
    { id: 'rol', etiqueta: 'Rol', render: rolEvento, valorOrden: rolEvento },
    { id: 'modulo', etiqueta: 'Módulo', render: moduloEvento, valorOrden: moduloEvento },
    {
      id: 'accion', etiqueta: 'Acción', valorOrden: describirAccion,
      render: (e) => (
        <div className="dt-acciones">
          <button
            type="button"
            className="aud-tabla__accion"
            aria-label={`Ver detalle: ${describirAccion(e)}`}
            onClick={() => setAbierto(e)}
          >
            <Eye size={16} aria-hidden="true" />
            {describirAccion(e)}
          </button>
        </div>
      ),
    },
    {
      id: 'entidad', etiqueta: 'Entidad', valorOrden: entidadEvento,
      render: (e) => {
        const identidad = identidadEntidad(e);
        return (
          <span title={e.entidadId}>
            {identidad ? <span className="aud-tabla__tipo">{nombreEntidad(e.entidad)} · </span> : nombreEntidad(e.entidad)}
            {identidad}
          </span>
        );
      },
    },
  ];

  return (
    <div className="aud-page">
      <TicketHeader
        code="SOLO ADMINISTRADOR"
        title="Registro de auditoría"
        meta="Solo lectura · ningún usuario puede modificar ni eliminar un evento"
        action={
          <Button type="button" onClick={exportarCsv} disabled={exportar.isPending}>
            {exportar.isPending ? 'Exportando…' : 'Exportar CSV'}
          </Button>
        }
      />
      <div className="aud-page__cuerpo">
        <form className="aud-filtros" onSubmit={buscar} aria-label="Filtros del registro">
          <RangoFechas
            idPrefijo="aud"
            desde={borrador.desde ?? ''}
            hasta={borrador.hasta ?? ''}
            onCambiar={(rango) => setBorrador((prev) => ({ ...prev, ...rango }))}
          />
          <Seleccion etiqueta="Módulo" valor={borrador.modulo} todos="Todos" opciones={Object.entries(NOMBRE_MODULO)} onCambiar={(v) => cambiar('modulo', v)} />
          <label className="aud-filtros__busqueda">
            <span>Buscar texto</span>
            <input
              type="search"
              value={borrador.texto ?? ''}
              placeholder="Usuario, lote, código u otro valor registrado…"
              onChange={(e) => cambiar('texto', e.target.value)}
            />
          </label>
          <div className="aud-filtros__acciones">
            <Button type="submit" tamano="chico">Buscar</Button>
            <Button type="button" variant="secondary" tamano="chico" aria-expanded={masFiltros} aria-controls={idExtra} onClick={() => setMasFiltros((v) => !v)}>
              {extraActivos ? `Más filtros (${extraActivos})` : 'Más filtros'}
              <ChevronDown size={16} aria-hidden="true" className="aud-filtros__flecha" />
            </Button>
            <Button type="button" variant="secondary" tamano="chico" onClick={limpiarFiltros}>
              Limpiar
            </Button>
          </div>
          <div id={idExtra} className="aud-filtros__extra" role="group" aria-label="Más filtros" hidden={!masFiltros}>
            <Seleccion etiqueta="Rol" valor={borrador.actorRol} todos="Todos" opciones={Object.entries(NOMBRE_ROL_AUDITORIA)} onCambiar={(v) => cambiar('actorRol', v)} />
            <label>
              <span>Usuario</span>
              <input type="text" value={borrador.actorUsuario ?? ''} placeholder="Usuario exacto" onChange={(e) => cambiar('actorUsuario', e.target.value)} />
            </label>
            <Seleccion etiqueta="Acción" valor={borrador.accion} todos="Todas" opciones={opcionesDe(NOMBRE_ACCION, eventos.map((e) => e.accion), nombreAccion)} onCambiar={(v) => cambiar('accion', v)} />
            <Seleccion etiqueta="Entidad" valor={borrador.entidad} todos="Todas" opciones={opcionesDe(NOMBRE_ENTIDAD, eventos.map((e) => e.entidad.toLowerCase()), nombreEntidad)} onCambiar={(v) => cambiar('entidad', v)} />
            <label className="aud-filtros__id">
              <span>ID de la entidad</span>
              <input type="text" value={borrador.entidadId ?? ''} placeholder="Está en el detalle de cada evento" onChange={(e) => cambiar('entidadId', e.target.value)} />
            </label>
          </div>
        </form>

        {exportar.isError ? (
          <p className="aud-aviso" role="alert">
            {mensajeDeError(exportar.error)}
          </p>
        ) : null}

        {consulta.isPending ? (
          <p className="aud-vacio" role="status">
            Cargando eventos…
          </p>
        ) : consulta.isError ? (
          <div className="aud-aviso" role="alert">
            <p>
              {consulta.error instanceof ErrorApi && consulta.error.tipo === 'prohibido'
                ? 'Solo el Administrador puede consultar el registro de auditoría.'
                : mensajeDeError(consulta.error)}
            </p>
            <Button type="button" variant="secondary" onClick={() => consulta.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : (
          <>
            <div className="aud-resumen">
              <span>{total === 1 ? '1 evento' : `${total} eventos`}</span>
              {total > 0 ? (
                <span>
                  Eventos {offset + 1}–{Math.min(offset + POR_PAGINA, total)} de {total}
                </span>
              ) : null}
            </div>
            <DataTable
              ariaLabel="Eventos de auditoría"
              paginacion={false}
              filas={eventos}
              clave={(e) => e.id}
              columnas={columnas}
              ordenInicial={{ columnaId: 'fecha', direccion: 'desc' }}
              mensajeVacio="Ningún evento coincide con los filtros."
            />
            <nav className="aud-paginacion" aria-label="Páginas del registro">
              <Button
                type="button"
                variant="secondary"
                disabled={offset === 0 || consulta.isFetching}
                onClick={() => setOffset((o) => Math.max(0, o - POR_PAGINA))}
              >
                Anterior
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={offset + POR_PAGINA >= total || consulta.isFetching}
                onClick={() => setOffset((o) => o + POR_PAGINA)}
              >
                Siguiente
              </Button>
            </nav>
          </>
        )}
      </div>

      {abierto ? <DetalleEventoDrawer evento={abierto} onCerrar={() => setAbierto(null)} /> : null}
    </div>
  );
}
