import { useEffect, useRef, useState } from 'react';
import type { Alerta, ColorAura } from '@gafer/contracts';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { Badge } from '../../../shared/ui/atoms/Badge';
import { Button } from '../../../shared/ui/atoms/Button';
import { fechaCorta, fechaLocal } from '../../../shared/lib/fecha';
import { NOMBRE_ROL, type Rol } from '../../auth/model/roles';
import { ETIQUETA_TIPO } from '../../documentos/model/documento-mapper';
import { EstadoBadge } from '../../documentos/components/EstadoBadge';
import { useDocumentosLista } from '../../documentos/api/use-documentos';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useVisitasDelDia } from '../../programacion/api/use-programacion';
import { nombreTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { useAlertas } from '../api/use-estadisticas';
import type { EnlaceAlerta } from '../model/estadisticas';
import { estadoVisitaHoy, type EstadoVisitaHoy } from '../model/servicios-hoy';
import { EstadisticasPanel } from '../components/EstadisticasPanel';
import { EstadisticasDrt } from '../components/EstadisticasDrt';
import { ResumenClientes } from '../components/ResumenClientes';
import { ControlActividades } from '../components/ControlActividades';
import { AlertasResumen } from '../components/AlertasResumen';
import './dashboard-page.css';

type Pestana = 'hoy' | 'estadisticas' | 'drt' | 'clientes' | 'actividades';

const PESTANAS: Array<{ id: Pestana; etiqueta: string }> = [
  { id: 'hoy', etiqueta: 'Hoy' },
  { id: 'estadisticas', etiqueta: 'Estadísticas' },
  { id: 'drt', etiqueta: 'DRT' },
  { id: 'clientes', etiqueta: 'Resumen de clientes' },
  { id: 'actividades', etiqueta: 'Control de actividades' },
];

/** ATRASADO (naranja, como el «Pendiente» vencido de los servicios contratados): pendiente cuya hora ya pasó. */
const ESTADO_VISITA: Record<EstadoVisitaHoy, { etiqueta: string; color: ColorAura }> = {
  PENDIENTE: { etiqueta: 'Pendiente', color: 'SIN_COLOR' },
  ATRASADO: { etiqueta: 'Atrasado', color: 'NARANJA' },
  EN_CURSO: { etiqueta: 'En curso', color: 'AMARILLO' },
  EN_REVISION: { etiqueta: 'En revisión', color: 'VERDE' },
};

const SEVERIDAD: Record<Alerta['severidad'], string> = { ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };

interface DashboardPageProps {
  /** El dashboard es exclusivo de Administrador y Supervisor — spec §10.1. */
  rol: Rol;
  onAbrirDocumento: (id: string) => void;
  /** Abre la ficha del cliente (alertas de certificados y de clientes sin servicio). */
  onAbrirCliente: (clienteId: string) => void;
  /** Abre el Mapa Murino en la sede de la estación (alertas de aura roja). */
  onAbrirMapa: (clienteId: string, proyectoId: string) => void;
  /** Abre el Inventario (alertas de stock bajo y de consumos sin descontar, GAF-79). */
  onAbrirInventario?: () => void;
  /** Spec §7.5: alerta de mantenimiento de equipo → catálogo de equipos (solo Administrador). */
  onAbrirEquipos?: () => void;
  /** Acción principal del encabezado: Documentos filtrado en los que esperan revisión. */
  onVerDocumentosPendientes?: () => void;
}

/** Reloj del panel: se renueva cada minuto para que una visita pase a «Atrasado» sin recargar. */
function useAhora(intervaloMs = 60_000): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), intervaloMs);
    return () => window.clearInterval(id);
  }, [intervaloMs]);
  return ahora;
}

function exportarAlertas(alertas: Alerta[], hoy: string) {
  const escapar = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const filas = [['Severidad', 'Categoría', 'Alerta', 'Fecha'], ...alertas.map((a) => [SEVERIDAD[a.severidad], a.categoria, a.mensaje, a.fecha])];
  const csv = filas.map((f) => f.map(escapar).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([String.fromCharCode(0xfeff) + csv], { type: 'text/csv;charset=utf-8' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `alertas-gafer-${hoy}.csv`;
  enlace.click();
  URL.revokeObjectURL(url);
}

/**
 * Dashboard (§11): la pestaña "Hoy" es la vista por defecto (alertas del servidor, servicios del día y documentos
 * pendientes); el resto cubre las estadísticas de §10.1, el resumen de clientes y el control de actividades.
 */
export function DashboardPage({ rol, onAbrirDocumento, onAbrirCliente, onAbrirMapa, onAbrirInventario, onAbrirEquipos, onVerDocumentosPendientes }: DashboardPageProps) {
  const hoy = fechaLocal();
  const ahora = useAhora();
  const visitasHoy = useVisitasDelDia(hoy);
  const consultaAlertas = useAlertas();
  const enRevision = useDocumentosLista({ estado: 'ENVIADO_A_REVISION' });
  const observados = useDocumentosLista({ estado: 'OBSERVADO' });
  const [pestana, setPestana] = useState<Pestana>('hoy');
  const barraPestanas = useRef<HTMLDivElement>(null);
  /** En el teléfono las pestañas se desplazan en una fila: la activa siempre queda a la vista. */
  useEffect(() => {
    const activa = barraPestanas.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    activa?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const stage = document.querySelector('.app-shell__stage');
    stage?.scrollTo?.({ top: 0 });
    // En el teléfono el shell deja el desplazamiento a la página.
    if (stage && getComputedStyle(stage).overflowY === 'visible') {
      document.scrollingElement?.scrollTo?.({ top: 0 });
    }
  }, [pestana]);

  const alertas = consultaAlertas.data?.alertas ?? [];
  /** Primero lo que espera revisión, luego lo devuelto al técnico; cada grupo del más reciente al más antiguo. */
  const pendientes = [...(enRevision.data ?? []), ...(observados.data ?? [])];
  const pendientesCargando = enRevision.isPending || observados.isPending;
  const pendientesError = enRevision.isError || observados.isError;

  /** El API ya entrega las visitas de hoy ordenadas por hora y con los nombres para mostrarlas (GAF-72). */
  const agenda = visitasHoy.data ?? [];
  const cerrados = agenda.filter((v) => v.estadoCampo === 'EN_REVISION').length;

  function abrir(enlace: EnlaceAlerta) {
    if (enlace.tipo === 'documento' || enlace.tipo === 'certificado') onAbrirDocumento(enlace.documentoId);
    else if (enlace.tipo === 'mapa') onAbrirMapa(enlace.clienteId, enlace.proyectoId);
    else if (enlace.tipo === 'inventario') onAbrirInventario?.();
    else if (enlace.tipo === 'equipos') onAbrirEquipos?.();
    else onAbrirCliente(enlace.clienteId);
  }

  return (
    <div className="dashboard-page">
      <TicketHeader
        code={fechaCorta(fechaLocal()).toUpperCase()}
        title="Panel de control"
        meta={`Turno actual · ${NOMBRE_ROL[rol]}`}
        action={
          <span className="dashboard-page__acciones">
            {onVerDocumentosPendientes ? <Button onClick={onVerDocumentosPendientes}>Ver documentos pendientes</Button> : null}
            <Button variant="secondary" onClick={() => exportarAlertas(alertas, hoy)} disabled={alertas.length === 0}>
              Exportar alertas
            </Button>
          </span>
        }
        subnav={
          <div className="dash-pestanas" ref={barraPestanas} role="tablist" aria-label="Secciones del panel de control">
            {PESTANAS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                id={`dash-tab-${p.id}`}
                aria-selected={pestana === p.id}
                aria-controls={`dash-panel-${p.id}`}
                className={pestana === p.id ? 'dash-pestana dash-pestana--activa' : 'dash-pestana'}
                onClick={() => setPestana(p.id)}
              >
                {p.etiqueta}
                {p.id === 'hoy' && alertas.length > 0 ? <span className="dash-pestana__conteo tabular">{alertas.length}</span> : null}
              </button>
            ))}
          </div>
        }
      />

      <div className="dashboard-page__body">
        <div role="tabpanel" id={`dash-panel-${pestana}`} aria-labelledby={`dash-tab-${pestana}`} className="dash-panel">
          {pestana === 'hoy' ? (
            <>
              <section className="dashboard-section" aria-labelledby="alertas-heading">
                <h2 id="alertas-heading" className="dashboard-section__title">
                  Alertas activas <span className="tabular">({alertas.length})</span>
                </h2>
                {consultaAlertas.isPending ? (
                  <EstadoCargando mensaje="Cargando las alertas…" />
                ) : consultaAlertas.isError ? (
                  <EstadoError mensaje="No se pudieron cargar las alertas." onReintentar={() => void consultaAlertas.refetch()} />
                ) : alertas.length === 0 ? (
                  <p className="dashboard-empty">Sin alertas activas: cartera al día.</p>
                ) : (
                  <AlertasResumen alertas={alertas} hoy={hoy} onAbrir={abrir} sinAcceso={onAbrirEquipos ? [] : ['equipos']} />
                )}
              </section>

              <section className="dashboard-section" aria-labelledby="servicios-heading">
                <h2 id="servicios-heading" className="dashboard-section__title">
                  Servicios de hoy{' '}
                  <span className="tabular">
                    ({cerrados}/{agenda.length} completados)
                  </span>
                </h2>
                {visitasHoy.isPending ? (
                  <EstadoCargando mensaje="Cargando los servicios de hoy…" />
                ) : visitasHoy.isError ? (
                  <EstadoError mensaje="No se pudieron cargar los servicios de hoy." onReintentar={() => void visitasHoy.refetch()} />
                ) : agenda.length === 0 ? (
                  <p className="dashboard-empty">No hay visitas programadas para hoy.</p>
                ) : (
                  <ul className="dashboard-servicios">
                    {agenda.map((s) => {
                      const estado = ESTADO_VISITA[estadoVisitaHoy(s, ahora)];
                      const tipo = nombreTipoServicio(s.servicioTipo);
                      const tecnico = s.tecnicoTitularNombre ?? 'Sin titular';
                      return (
                        <li key={s.id}>
                          <div className={`dashboard-servicio ${s.estadoCampo === 'EN_REVISION' ? 'dashboard-servicio--completado' : ''}`}>
                            <span className="dashboard-servicio__hora tabular">{s.hora}</span>
                            <span className="dashboard-servicio__cliente">
                              {s.clienteCodigoCorto} <span className="dashboard-servicio__proyecto">· {s.sedeNombre}</span>
                            </span>
                            <span className="dashboard-servicio__tipo" title={tipo}>
                              {tipo}
                            </span>
                            <span className="dashboard-servicio__tecnico" title={tecnico}>
                              {tecnico}
                            </span>
                            <span className="dashboard-servicio__estado">
                              <Badge color={estado.color}>{estado.etiqueta}</Badge>
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section className="dashboard-section" aria-labelledby="pendientes-heading">
                <h2 id="pendientes-heading" className="dashboard-section__title">
                  Documentos pendientes <span className="tabular">({pendientes.length})</span>
                </h2>
                {pendientesCargando ? (
                  <EstadoCargando mensaje="Cargando los documentos pendientes…" />
                ) : pendientesError ? (
                  <EstadoError
                    mensaje="No se pudieron cargar los documentos pendientes."
                    onReintentar={() => {
                      if (enRevision.isError) void enRevision.refetch();
                      if (observados.isError) void observados.refetch();
                    }}
                  />
                ) : pendientes.length === 0 ? (
                  <p className="dashboard-empty">Ningún documento en revisión ni observado.</p>
                ) : (
                  <ul className="dashboard-servicios">
                    {pendientes.map((d) => (
                      <li key={d.id}>
                        <button type="button" className="dashboard-pendiente" onClick={() => onAbrirDocumento(d.id)}>
                          {/* El número se asigna al aprobar: mientras tanto, el tipo distingue las filas. */}
                          <span className={d.codigo ? 'dashboard-pendiente__codigo' : 'dashboard-pendiente__codigo dashboard-pendiente__codigo--tipo'}>
                            {d.codigo ?? ETIQUETA_TIPO[d.tipo]}
                          </span>
                          <span className="dashboard-servicio__cliente">
                            {d.cliente} <span className="dashboard-servicio__proyecto">· {d.proyecto}</span>
                          </span>
                          <span className="dashboard-pendiente__fecha tabular">{fechaCorta(d.fecha, hoy)}</span>
                          <span className="dashboard-servicio__estado">
                            <EstadoBadge estado={d.estado} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}

          {pestana === 'estadisticas' ? <EstadisticasPanel hoy={hoy} /> : null}
          {pestana === 'drt' ? <EstadisticasDrt hoy={hoy} /> : null}
          {pestana === 'clientes' ? <ResumenClientes hoy={hoy} onAbrirCliente={onAbrirCliente} /> : null}
          {pestana === 'actividades' ? <ControlActividades hoy={hoy} /> : null}
        </div>
      </div>
    </div>
  );
}
