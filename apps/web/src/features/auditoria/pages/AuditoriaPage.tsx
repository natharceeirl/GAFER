import { useState, type FormEvent } from 'react';
import type { EventoAuditoriaListado } from '@gafer/contracts';
import { Eye } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { guardarArchivo as guardarArchivoNavegador } from '../../documentos/model/descarga';
import { POR_PAGINA, type FiltrosAuditoria } from '../api/auditoria-api';
import { useExportarAuditoria, useRegistroAuditoria } from '../api/use-auditoria';
import { DetalleEventoDrawer } from '../components/DetalleEventoDrawer';
import { fechaHoraLima, NOMBRE_MODULO, NOMBRE_ROL_AUDITORIA, nombreDe } from '../model/etiquetas';
import './auditoria-page.css';
import { RangoFechas } from '../../../shared/ui/molecules/CampoFecha';
import { toast } from '../../../shared/lib/toast';

const CAMPOS_TEXTO: Array<{ id: keyof FiltrosAuditoria; etiqueta: string; placeholder: string }> = [
  { id: 'actorUsuario', etiqueta: 'Usuario', placeholder: 'p. ej. SUP.UNO' },
  { id: 'accion', etiqueta: 'Acción', placeholder: 'p. ej. TRANSICION' },
  { id: 'entidad', etiqueta: 'Entidad', placeholder: 'p. ej. documento' },
  { id: 'entidadId', etiqueta: 'ID de la entidad', placeholder: 'UUID o código' },
];

const rolEvento = (e: EventoAuditoriaListado) => nombreDe(NOMBRE_ROL_AUDITORIA, e.actorRol);
const moduloEvento = (e: EventoAuditoriaListado) => nombreDe(NOMBRE_MODULO, e.modulo);
const entidadEvento = (e: EventoAuditoriaListado) => `${e.entidad} · ${e.entidadId}`;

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

  const pagina = consulta.data;
  const total = pagina?.total ?? 0;
  const columnas: ColumnaTabla<EventoAuditoriaListado>[] = [
    {
      id: 'fecha', etiqueta: 'Fecha (Lima)', valorOrden: (e) => Date.parse(e.createdAt),
      render: (e) => <time className="aud-tabla__mono" dateTime={e.createdAt}>{fechaHoraLima(e.createdAt)}</time>,
    },
    {
      id: 'usuario', etiqueta: 'Usuario', valorOrden: (e) => e.actorUsuario,
      render: (e) => <span className="aud-tabla__mono">{e.actorUsuario}</span>,
    },
    { id: 'rol', etiqueta: 'Rol', render: rolEvento, valorOrden: rolEvento },
    { id: 'modulo', etiqueta: 'Módulo', render: moduloEvento, valorOrden: moduloEvento },
    {
      id: 'accion', etiqueta: 'Acción', valorOrden: (e) => e.accion,
      render: (e) => (
        <div className="dt-acciones">
          <button
            type="button"
            className="aud-tabla__accion"
            aria-label={`Ver detalle de ${e.accion}`}
            onClick={() => setAbierto(e)}
          >
            <Eye size={16} aria-hidden="true" />
            {e.accion}
          </button>
        </div>
      ),
    },
    {
      id: 'entidad', etiqueta: 'Entidad', valorOrden: entidadEvento,
      render: (e) => <span className="aud-tabla__mono">{entidadEvento(e)}</span>,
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
          <label>
            <span>Rol</span>
            <select value={borrador.actorRol ?? ''} onChange={(e) => cambiar('actorRol', e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(NOMBRE_ROL_AUDITORIA).map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Módulo</span>
            <select value={borrador.modulo ?? ''} onChange={(e) => cambiar('modulo', e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(NOMBRE_MODULO).map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          {CAMPOS_TEXTO.map((campo) => (
            <label key={campo.id}>
              <span>{campo.etiqueta}</span>
              <input
                type="text"
                value={borrador[campo.id] ?? ''}
                placeholder={campo.placeholder}
                onChange={(e) => cambiar(campo.id, e.target.value)}
              />
            </label>
          ))}
          <label className="aud-filtros__busqueda">
            <span>Buscar texto</span>
            <input
              type="search"
              value={borrador.texto ?? ''}
              placeholder="En usuario, acción, entidad o valores…"
              onChange={(e) => cambiar('texto', e.target.value)}
            />
          </label>
          <div className="aud-filtros__acciones">
            <Button type="submit">Buscar</Button>
            <Button type="button" variant="secondary" onClick={limpiarFiltros}>
              Limpiar
            </Button>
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
              filas={pagina?.items ?? []}
              clave={(e) => e.id}
              columnas={columnas}
              ordenInicial={{ columnaId: 'fecha', direccion: 'desc' }}
              busqueda={{
                placeholder: 'Buscar en esta página…',
                textoBusqueda: (e) => [fechaHoraLima(e.createdAt), e.actorUsuario, rolEvento(e), e.actorRol, moduloEvento(e), e.modulo, e.accion, e.entidad, e.entidadId].join(' '),
              }}
              mensajeVacio={total === 0 ? 'Ningún evento coincide con los filtros.' : 'Ningún evento de esta página coincide con la búsqueda.'}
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
