import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Pencil, Power, PowerOff } from 'lucide-react';
import type { DocumentoCarpeta, EstadoTrabajo } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { camposAdicionalesDe, contactosAdicionalesDe } from '../model/campos-adicionales';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { FoldPanel } from '../../../shared/ui/molecules/FoldPanel';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { Button } from '../../../shared/ui/atoms/Button';
import { Badge } from '../../../shared/ui/atoms/Badge';
import type { ClienteFila } from '../model/cliente-fila';
import type { ProyectoExpediente } from '../model/proyecto-mapper';
import {
  ETIQUETA_ESTADO,
  colorEstadoTrabajo,
  etiquetaEstadoTrabajo,
  etiquetaFrecuencia,
  etiquetaTipoServicio,
} from '../model/catalogos-servicio';
import { accionesDeEstadoTrabajo, estadoDeSede, type AccionEstadoTrabajo } from '../model/estado-trabajo';
import { DialogoEstadoTrabajo } from '../components/DialogoEstadoTrabajo';
import { EstadoCargando, EstadoError } from '../components/EstadoConsulta';
import { useRecomendacionesCliente } from '../api/use-recomendaciones';
import { alertaVencimiento, carpetaPorRuta, correlativos, type EstacionRoja } from '../model/expediente';
import { HistorialServicios } from '../components/HistorialServicios';
import { RecomendacionesCumplimiento } from '../components/RecomendacionesCumplimiento';
import type { DocumentoFila } from '../../documentos/model/documento-mapper';
import type { EstadoVisitasHoy, SedeTecnico } from '../model/vista-tecnico';
import { VistaTecnicoApp } from '../components/VistaTecnicoApp';
import './cliente-expediente-page.css';
import { DataTable } from '../../../shared/ui/molecules/DataTable';

interface Props {
  cliente: ClienteFila;
  proyectos: ProyectoExpediente[];
  /** Documentos del cliente (`GET /documentos?clienteId=`): numeración correlativa. */
  documentos: Consulta<DocumentoFila[]>;
  /** Carpeta de PDF (`GET /estadisticas/clientes/:id/carpeta`): CLIENTE / PROYECTO / SERVICIO / AÑO (§3). */
  carpeta: Consulta<DocumentoCarpeta[]>;
  hoy: string;
  /** Solo se pasa si el cliente tiene Desratización contratada (§5); las estaciones salen de las alertas del panel. */
  programaRoedores: Consulta<EstacionRoja[]> | null;
  /** Descarga el PDF de un documento de la carpeta. */
  onDescargarPdf: (documentoId: string, nombre: string) => void;
  /** Documento cuya descarga está en curso. */
  descargandoPdf?: string | null;
  /** Error de la última descarga. */
  errorDescarga?: string | null;
  /** Maqueta de lo que ve el técnico en la app Android (C10). */
  vistaApp: { sedes: SedeTecnico[]; tecnico: string; estadoVisitasHoy: EstadoVisitasHoy };
  /** Las sedes y sus servicios se están leyendo del API. */
  cargandoProyectos?: boolean;
  /** Motivo por el que no se pudieron leer las sedes. */
  errorProyectos?: string | null;
  onReintentarProyectos?: () => void;
  /** Un cambio de estado está en curso: se deshabilitan los botones de activar y desactivar. */
  cambiandoEstado?: boolean;
  /** Error del último cambio de estado, para mostrarlo sobre las sedes. */
  errorEstado?: string | null;
  puedeDarDeAlta: boolean;
  aviso: string | null;
  onVolver: () => void;
  onEditarFicha: () => void;
  onNuevoProyecto: () => void;
  onEditarProyecto: (proyectoId: string) => void;
  onCambiarEstadoProyecto: (proyectoId: string, activar: boolean) => void;
  onNuevoServicio: (proyectoId: string) => void;
  onEditarServicio: (proyectoId: string, servicioId: string) => void;
  onCambiarEstadoServicio: (servicioId: string, activar: boolean) => void;
  /** GAF-99: cambia el estado de trabajo; resuelve `true` si el servidor lo aceptó. */
  onCambiarEstadoTrabajo: (servicioId: string, estado: EstadoTrabajo, motivo?: string) => Promise<boolean>;
  /** Error del último cambio de estado de trabajo: el del motivo va al campo del diálogo, el resto como mensaje. */
  errorEstadoTrabajo?: { motivo?: string; general: string | null } | null;
  onAbrirMapaMurino: () => void;
}

/** Resultado de una consulta al API, listo para mostrar. */
export interface Consulta<T> {
  datos: T;
  cargando: boolean;
  /** Mensaje del error; null si no falló. */
  error: string | null;
  onReintentar: () => void;
}

/** Contenido de un panel según el estado de su consulta. */
function SegunConsulta<T>({ consulta, mensaje, children }: { consulta: Consulta<T>; mensaje: string; children: (datos: T) => ReactNode }) {
  if (consulta.cargando) return <EstadoCargando mensaje={mensaje} />;
  if (consulta.error) return <EstadoError mensaje={consulta.error} onReintentar={consulta.onReintentar} />;
  return <>{children(consulta.datos)}</>;
}

/** Servicio y acción que esperan confirmación con motivo. */
interface Confirmacion {
  servicioId: string;
  accion: AccionEstadoTrabajo;
  titulo: string;
}

const TEXTO_CONFIRMAR: Record<AccionEstadoTrabajo['id'], string> = {
  ejecutar: 'Confirmar ejecución',
  concluir: 'Confirmar conclusión',
  cancelar: 'Confirmar cancelación',
  reabrir: 'Confirmar reapertura',
};

const PESTANAS = [
  { id: 'resumen', etiqueta: 'Resumen y sedes' },
  { id: 'historial', etiqueta: 'Historial y documentos' },
  { id: 'recomendaciones', etiqueta: 'Recomendaciones' },
] as const;

type Pestana = (typeof PESTANAS)[number]['id'];

const fechaLarga = (f: string) => new Date(`${f}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });
const fechaCorta = (f: string) => new Date(`${f}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });

function etiquetaMedidas(total: number | null, aTratar: number | null): string {
  if (total != null && aTratar != null) return `${aTratar} de ${total} m²`;
  if (total != null) return `${total} m² de área total`;
  if (aTratar != null) return `${aTratar} m² de área a tratar`;
  return 'Medidas sin especificar';
}

/** Estado de la sede calculado a partir de sus servicios activos (GAF-99); sin servicios activos no se muestra. */
function EstadoSede({ sedeId, servicios }: { sedeId: string; servicios: ProyectoExpediente['servicios'] }) {
  const estado = estadoDeSede(servicios);
  if (!estado) return null;
  return (
    <span className="expediente-proyecto__estado">
      <span id={`estado-sede-${sedeId}`} className="expediente-proyecto__estado-etiqueta">
        Estado de la sede
      </span>
      <span aria-labelledby={`estado-sede-${sedeId}`}>
        <Badge color={colorEstadoTrabajo(estado)}>{etiquetaEstadoTrabajo(estado)}</Badge>
      </span>
    </span>
  );
}

/** Expediente digital del cliente — spec §2 y §3: ficha, sedes, historial, numeración y carpeta de PDF. */
export function ClienteExpedientePage({
  cliente,
  proyectos,
  documentos,
  carpeta,
  hoy,
  programaRoedores,
  onDescargarPdf,
  descargandoPdf = null,
  errorDescarga = null,
  vistaApp,
  cargandoProyectos = false,
  errorProyectos = null,
  onReintentarProyectos = () => {},
  cambiandoEstado = false,
  errorEstado = null,
  puedeDarDeAlta,
  aviso,
  onVolver,
  onEditarFicha,
  onNuevoProyecto,
  onEditarProyecto,
  onCambiarEstadoProyecto,
  onNuevoServicio,
  onEditarServicio,
  onCambiarEstadoServicio,
  onCambiarEstadoTrabajo,
  errorEstadoTrabajo = null,
  onAbrirMapaMurino,
}: Props) {
  const proyectosActivos = proyectos.filter((p) => p.estado === 'ACTIVO');
  const proyectosInactivos = proyectos.filter((p) => p.estado === 'INACTIVO');
  const carpetas = carpetaPorRuta(carpeta.datos);
  const ultimos = correlativos(documentos.datos.filter((d) => d.tipo !== 'REPORTE' || d.estado !== 'ANULADO'));
  const sinCorrelativo = documentos.cargando ? 'Cargando…' : documentos.error ? 'No disponible' : 'Sin emitir';
  const alerta = cliente.estado === 'ACTIVO' ? alertaVencimiento(cliente.proximoVencimiento, hoy, cliente.anticipacionAlertaDias) : null;
  const { contacto } = cliente;
  const { telefonosAdicionales = [], correosAdicionales = [] } = contactosAdicionalesDe(cliente.camposExtra);
  const pestanasId = useId();
  const [pestana, setPestana] = useState<Pestana>('resumen');
  const recomendaciones = useRecomendacionesCliente(cliente.id);
  const itemsRecomendaciones = recomendaciones.data?.items ?? [];
  const pendientes = itemsRecomendaciones.filter((item) => !item.cumplida).length;
  const [verApp, setVerApp] = useState(false);
  const [confirmando, setConfirmando] = useState<Confirmacion | null>(null);
  const [bajaPendiente, setBajaPendiente] = useState<{
    titulo: string;
    mensaje: string;
    desactivar: () => void;
  } | null>(null);
  /** Con el diálogo abierto, sus errores se muestran dentro de él. */
  const errorTrabajoGeneral = confirmando ? null : (errorEstadoTrabajo?.general ?? null);

  function cambiarPestana(destino: Pestana, origen: HTMLElement) {
    if (destino === pestana) return;
    setPestana(destino);
    const stage = origen.closest('.app-shell__stage');
    if (!stage) return;
    stage.scrollTop = 0;
    if (getComputedStyle(stage).overflowY === 'visible') {
      origen.closest('.expediente-page')?.scrollIntoView?.({ block: 'start' });
    }
  }

  function navegarPestanas(evento: KeyboardEvent<HTMLDivElement>) {
    const indice = PESTANAS.findIndex(({ id }) => id === pestana);
    const total = PESTANAS.length;
    let destino: number;
    switch (evento.key) {
      case 'Home': destino = 0; break;
      case 'End': destino = total - 1; break;
      case 'ArrowLeft': destino = (indice + total - 1) % total; break;
      case 'ArrowRight': destino = (indice + 1) % total; break;
      default: return;
    }
    evento.preventDefault();
    evento.currentTarget.querySelectorAll('button')[destino]?.focus({ preventScroll: true });
    cambiarPestana(PESTANAS[destino].id, evento.currentTarget);
  }

  async function aplicarAccion(servicioId: string, accion: AccionEstadoTrabajo, titulo: string) {
    if (accion.pideMotivo) {
      setConfirmando({ servicioId, accion, titulo });
      return;
    }
    setConfirmando(null);
    await onCambiarEstadoTrabajo(servicioId, accion.destino);
  }

  async function confirmar(motivo: string) {
    if (!confirmando) return;
    if (await onCambiarEstadoTrabajo(confirmando.servicioId, confirmando.accion.destino, motivo)) setConfirmando(null);
  }

  return (
    <div className="expediente-page">
      <TicketHeader
        code={`${cliente.codigoCorto} · RUC ${cliente.ruc}`}
        title={cliente.razonSocial}
        meta={`${cliente.giro} · expediente digital`}
        action={
          <div className="expediente-page__acciones-cabecera">
            <button type="button" className="expediente-page__volver" onClick={onVolver}>
              ← Volver a la cartera
            </button>
            <span className="expediente-page__vista-app">
              <Button type="button" variant="secondary" aria-describedby="expediente-vista-app-ayuda" onClick={() => setVerApp(true)}>
                Previsualizar la app del técnico
              </Button>
              <small id="expediente-vista-app-ayuda" className="expediente-page__vista-app-ayuda">
                Muestra cómo verá el técnico esta cartera en su teléfono; sirve para revisar antes de salir a campo y no cambia datos.
              </small>
            </span>
          </div>
        }
        subnav={
          <div className="expediente-pestanas" role="tablist" aria-label="Expediente del cliente" onKeyDown={navegarPestanas}>
            {PESTANAS.map(({ id, etiqueta }) => {
              const mostrarPendientes = id === 'recomendaciones' && pendientes > 0;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  className="expediente-pestana"
                  id={`${pestanasId}-tab-${id}`}
                  aria-controls={`${pestanasId}-panel-${id}`}
                  aria-selected={pestana === id}
                  aria-describedby={mostrarPendientes ? `${pestanasId}-pendientes` : undefined}
                  tabIndex={pestana === id ? 0 : -1}
                  onClick={(evento) => cambiarPestana(id, evento.currentTarget)}
                >
                  {etiqueta}
                  {mostrarPendientes && (
                    <>
                      <span className="expediente-pestana__cantidad" aria-hidden="true">{pendientes}</span>
                      <span id={`${pestanasId}-pendientes`} hidden>{pendientes} {pendientes === 1 ? 'pendiente' : 'pendientes'}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        }
      />

      <div
        className="expediente-page__body"
        role="tabpanel"
        id={`${pestanasId}-panel-resumen`}
        aria-labelledby={`${pestanasId}-tab-resumen`}
        hidden={pestana !== 'resumen'}
        tabIndex={0}
      >
        {aviso ? (
          <p className="expediente-aviso" role="status">
            {aviso}
          </p>
        ) : null}

        {alerta && cliente.proximoVencimiento ? (
          <p className={`expediente-alerta${alerta.vencido ? ' expediente-alerta--vencido' : ''}`} role="alert">
            {alerta.vencido
              ? `El certificado venció el ${fechaLarga(cliente.proximoVencimiento)}.`
              : `El certificado vence el ${fechaLarga(cliente.proximoVencimiento)} (en ${alerta.dias} ${alerta.dias === 1 ? 'día' : 'días'}).`}
          </p>
        ) : null}

        <section className="expediente-ficha" aria-labelledby="ficha-titulo">
          <header className="expediente-ficha__cabecera">
            <h2 id="ficha-titulo" className="expediente-ficha__titulo">
              Ficha del cliente
            </h2>
            <Badge color={cliente.estado === 'ACTIVO' ? 'VERDE' : 'SIN_COLOR'}>{cliente.estado === 'ACTIVO' ? 'Activo' : 'Inactivo'}</Badge>
            {puedeDarDeAlta ? (
              <button type="button" className="expediente-proyecto__agregar" onClick={onEditarFicha}>
                Editar ficha
              </button>
            ) : null}
          </header>
          <dl className="expediente-ficha__datos">
            <div className="expediente-ficha__dato expediente-ficha__dato--completo">
              <dt>Razón social</dt>
              <dd>{cliente.razonSocial}</dd>
            </div>
            <div className="expediente-ficha__dato">
              <dt>RUC</dt>
              <dd className="expediente-ficha__mono">{cliente.ruc}</dd>
            </div>
            <div className="expediente-ficha__dato">
              <dt>Código corto</dt>
              <dd className="expediente-ficha__mono">{cliente.codigoCorto}</dd>
            </div>
            <div className="expediente-ficha__dato">
              <dt>Giro del negocio</dt>
              <dd>{cliente.giro}</dd>
            </div>
            <div className="expediente-ficha__dato">
              <dt>Aviso de vencimiento</dt>
              <dd>{cliente.anticipacionAlertaDias} días antes</dd>
            </div>
            <div className="expediente-ficha__dato expediente-ficha__dato--completo">
              <dt>Dirección fiscal</dt>
              <dd>{cliente.direccionFiscal || '—'}</dd>
            </div>
            {camposAdicionalesDe(cliente.camposExtra).editables.map((campo) => (
              <div key={campo.clave} className="expediente-ficha__dato">
                <dt>{campo.clave}</dt>
                <dd>{campo.valor}</dd>
              </div>
            ))}
            <div className="expediente-ficha__dato expediente-ficha__dato--completo">
              <dt>Contacto principal</dt>
              <dd>
                {contacto.nombre ? (
                  <>
                    <strong>{contacto.nombre}</strong>
                    {contacto.cargo ? ` · ${contacto.cargo}` : ''}
                  </>
                ) : (
                  '—'
                )}
                {(contacto.nombre || telefonosAdicionales.length > 0 || correosAdicionales.length > 0) && (
                  <span className="expediente-ficha__contacto">
                    {contacto.telefono ? <a href={`tel:${contacto.telefono.replace(/\s/g, '')}`}>{contacto.telefono}</a> : null}
                    {contacto.correo ? <a href={`mailto:${contacto.correo}`}>{contacto.correo}</a> : null}
                    {telefonosAdicionales.map((telefono, i) => (
                      <a key={`telefono-${i}`} href={`tel:${telefono.replace(/\s/g, '')}`}>{telefono}</a>
                    ))}
                    {correosAdicionales.map((correo, i) => (
                      <a key={`correo-${i}`} href={`mailto:${correo}`}>{correo}</a>
                    ))}
                  </span>
                )}
              </dd>
            </div>
          </dl>
          <div className="expediente-ficha__numeracion" aria-label="Numeración correlativa">
            <div>
              <span className="expediente-ficha__etiqueta">Último informe</span>
              <span className="expediente-ficha__mono">{ultimos.INFORME ?? sinCorrelativo}</span>
            </div>
            <div>
              <span className="expediente-ficha__etiqueta">Último reporte</span>
              <span className="expediente-ficha__mono">{ultimos.REPORTE ?? sinCorrelativo}</span>
            </div>
            <div>
              <span className="expediente-ficha__etiqueta">Último servicio</span>
              <span className="expediente-ficha__mono">{cliente.ultimoServicio ? fechaCorta(cliente.ultimoServicio) : '—'}</span>
            </div>
          </div>
        </section>

        {puedeDarDeAlta ? (
          <div className="expediente-acciones">
            <Button variant="secondary" onClick={onNuevoProyecto}>
              Nueva sede
            </Button>
          </div>
        ) : null}

        {errorEstado || errorTrabajoGeneral ? (
          <p className="expediente-alerta expediente-alerta--vencido" role="alert">
            {errorEstado ?? errorTrabajoGeneral}
          </p>
        ) : null}

        {cargandoProyectos ? (
          <EstadoCargando mensaje="Cargando las sedes…" />
        ) : errorProyectos ? (
          <EstadoError mensaje={errorProyectos} onReintentar={onReintentarProyectos} />
        ) : (
          <>
            <FoldPanel label={`Proyectos activos (${proyectosActivos.length})`} defaultOpen>
              {proyectosActivos.length === 0 ? (
                <p className="expediente-vacio">
                  {puedeDarDeAlta
                    ? 'Este cliente todavía no tiene sedes. Registre la primera con «Nueva sede».'
                    : 'Este cliente todavía no tiene sedes activas.'}
                </p>
              ) : (
                <ul className="expediente-proyectos">
                  {proyectosActivos.map((p) => (
                    <li key={p.id} className="expediente-proyecto">
                      <div className="expediente-proyecto__cabecera">
                        <span className="expediente-proyecto__nombre">{p.nombre}</span>
                        <span className="expediente-proyecto__direccion">
                          {p.dniPersona ? `DNI ${p.dniPersona} · ` : ''}
                          {p.direccion}
                          {p.distrito ? `, ${p.distrito}` : ''}
                          {p.montoPresupuestado != null ? ` · ${p.moneda ? `${p.moneda} ` : ''}${p.montoPresupuestado.toFixed(2)}` : ''}
                        </span>
                        <EstadoSede sedeId={p.id} servicios={p.servicios} />
                        {puedeDarDeAlta ? (
                          <span className="expediente-proyecto__acciones">
                            <button
                              type="button"
                              className="expediente-proyecto__agregar expediente-proyecto__icono"
                              aria-label={`Editar sede ${p.nombre}`}
                              title="Editar sede"
                              onClick={() => onEditarProyecto(p.id)}
                            >
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="expediente-proyecto__agregar expediente-proyecto__icono"
                              aria-label={`Desactivar sede ${p.nombre}`}
                              title="Desactivar sede"
                              disabled={cambiandoEstado}
                              onClick={() => setBajaPendiente({
                                titulo: 'Desactivar sede',
                                mensaje: `¿Desactivar la sede «${p.nombre}»? Podrá reactivarla cuando lo necesite.`,
                                desactivar: () => onCambiarEstadoProyecto(p.id, false),
                              })}
                            >
                              <PowerOff size={16} aria-hidden="true" />
                            </button>
                            <button type="button" className="expediente-proyecto__agregar" aria-label={`+ Servicio en ${p.nombre}`} onClick={() => onNuevoServicio(p.id)}>
                              + Servicio
                            </button>
                          </span>
                        ) : null}
                      </div>
                      {p.servicios.length === 0 ? (
                        <p className="expediente-proyecto__sin-servicios">Sin servicios contratados todavía.</p>
                      ) : (
                        <ul className="expediente-proyecto__servicios">
                          {p.servicios.map((s) => (
                            <li key={s.id} className={s.estado === 'INACTIVO' ? 'expediente-servicio expediente-servicio--inactivo' : 'expediente-servicio'}>
                              <Badge color={colorEstadoTrabajo(s.estadoVisible)}>{etiquetaEstadoTrabajo(s.estadoVisible)}</Badge>
                              <span>
                                {etiquetaTipoServicio(s.tipoServicio)}{' '}
                                <span className="expediente-proyecto__frecuencia">
                                  · {etiquetaFrecuencia(s.frecuencia)} · {etiquetaMedidas(s.areaTotalM2, s.areaTratarM2)}
                                  {s.requiereCertificado && s.vigenciaDias !== null ? ` · certificado de ${s.vigenciaDias} días` : ' · sin certificado'}
                                  {` · ${s.insumosAutorizados.length} ${s.insumosAutorizados.length === 1 ? 'insumo' : 'insumos'} · ${s.equiposAutorizados.length} ${s.equiposAutorizados.length === 1 ? 'equipo' : 'equipos'}`}
                                  {s.monto != null ? ` · ${s.moneda ? `${s.moneda} ` : ''}${s.monto.toFixed(2)}` : ''}
                                  {s.estado === 'INACTIVO' ? ` · ${ETIQUETA_ESTADO.INACTIVO.toLowerCase()}` : ''}
                                </span>
                              </span>
                              {puedeDarDeAlta ? (
                                <span className="expediente-proyecto__acciones">
                                  {s.estado === 'ACTIVO'
                                    ? accionesDeEstadoTrabajo(s.estadoTrabajo).map((accion) => {
                                        const titulo = `${accion.etiqueta} servicio ${s.tipoServicio} en ${p.nombre}`;
                                        return (
                                          <button
                                            key={accion.id}
                                            type="button"
                                            className="expediente-proyecto__agregar"
                                            aria-label={titulo}
                                            disabled={cambiandoEstado}
                                            onClick={() => void aplicarAccion(s.id, accion, titulo)}
                                          >
                                            {accion.etiqueta}
                                          </button>
                                        );
                                      })
                                    : null}
                                  <button
                                    type="button"
                                    className="expediente-proyecto__agregar expediente-proyecto__icono"
                                    aria-label={`Editar servicio ${s.tipoServicio} en ${p.nombre}`}
                                    title="Editar servicio"
                                    onClick={() => onEditarServicio(p.id, s.id)}
                                  >
                                    <Pencil size={16} aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    className="expediente-proyecto__agregar expediente-proyecto__icono"
                                    aria-label={`${s.estado === 'ACTIVO' ? 'Desactivar' : 'Activar'} servicio ${s.tipoServicio} en ${p.nombre}`}
                                    title={s.estado === 'ACTIVO' ? 'Desactivar servicio' : 'Activar servicio'}
                                    disabled={cambiandoEstado}
                                    onClick={() => {
                                      if (s.estado === 'INACTIVO') {
                                        onCambiarEstadoServicio(s.id, true);
                                        return;
                                      }
                                      setBajaPendiente({
                                        titulo: 'Desactivar servicio',
                                        mensaje: `¿Desactivar el servicio ${s.tipoServicio} en «${p.nombre}»? Podrá reactivarlo cuando lo necesite.`,
                                        desactivar: () => onCambiarEstadoServicio(s.id, false),
                                      });
                                    }}
                                  >
                                    {s.estado === 'ACTIVO' ? <PowerOff size={16} aria-hidden="true" /> : <Power size={16} aria-hidden="true" />}
                                  </button>
                                </span>
                              ) : null}
                              {puedeDarDeAlta && confirmando?.servicioId === s.id ? (
                                <DialogoEstadoTrabajo
                                  key={`${s.id}-${confirmando.accion.id}`}
                                  titulo={confirmando.titulo}
                                  confirmar={TEXTO_CONFIRMAR[confirmando.accion.id]}
                                  enviando={cambiandoEstado}
                                  errorMotivo={errorEstadoTrabajo?.motivo}
                                  errorGeneral={errorEstadoTrabajo?.general ?? null}
                                  onConfirmar={(motivo) => void confirmar(motivo)}
                                  onVolver={() => setConfirmando(null)}
                                />
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </FoldPanel>

            {proyectosInactivos.length > 0 && (
              <FoldPanel label={`Proyectos inactivos (${proyectosInactivos.length})`}>
                <ul className="expediente-proyectos">
                  {proyectosInactivos.map((p) => (
                    <li key={p.id} className="expediente-proyecto expediente-proyecto--inactivo">
                      <div className="expediente-proyecto__cabecera">
                        <span className="expediente-proyecto__nombre">{p.nombre}</span>
                        <span className="expediente-proyecto__direccion">{p.direccion}</span>
                        {puedeDarDeAlta ? (
                          <span className="expediente-proyecto__acciones">
                            <button
                              type="button"
                              className="expediente-proyecto__agregar expediente-proyecto__icono"
                              aria-label={`Activar sede ${p.nombre}`}
                              title="Activar sede"
                              disabled={cambiandoEstado}
                              onClick={() => onCambiarEstadoProyecto(p.id, true)}
                            >
                              <Power size={16} aria-hidden="true" />
                            </button>
                          </span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </FoldPanel>
            )}
          </>
        )}

        {programaRoedores ? (
          <FoldPanel label="Programa de control de roedores" defaultOpen>
            <div className="expediente-roedores">
              <SegunConsulta consulta={programaRoedores} mensaje="Cargando las estaciones en rojo…">
                {(estaciones) =>
                  estaciones.length === 0 ? (
                    <p className="expediente-vacio">Sin estaciones en rojo. El mapa y el historial por estación están en el Mapa Murino.</p>
                  ) : (
                    <DataTable
                      filas={estaciones}
                      clave={(e) => e.id}
                      ariaLabel="Estaciones en rojo"
                      busqueda={{ placeholder: 'Buscar sede, plano o estación…', textoBusqueda: (e) => `${e.proyecto} ${e.plano} E-${String(e.numero).padStart(2, '0')}` }}
                      ordenInicial={{ columnaId: 'desde', direccion: 'asc' }}
                      columnas={[
                        {
                          id: 'estacion',
                          etiqueta: 'Estación',
                          valorOrden: (e) => `${e.proyecto} ${e.plano} ${String(e.numero).padStart(4, '0')}`,
                          render: (e) => (
                            <span className="expediente-roedores__estacion">
                              <Badge color="ROJO">Rojo</Badge>
                              <span className="expediente-ficha__mono">
                                {e.proyecto} · {e.plano} · E-{String(e.numero).padStart(2, '0')}
                              </span>
                            </span>
                          ),
                        },
                        { id: 'desde', etiqueta: 'En rojo desde la visita del', valorOrden: (e) => e.fecha, render: (e) => fechaCorta(e.fecha) },
                      ]}
                    />
                  )
                }
              </SegunConsulta>
              <Button variant="secondary" onClick={onAbrirMapaMurino}>
                Abrir Mapa Murino
              </Button>
            </div>
          </FoldPanel>
        ) : null}
      </div>

      <div
        className="expediente-page__body"
        role="tabpanel"
        id={`${pestanasId}-panel-historial`}
        aria-labelledby={`${pestanasId}-tab-historial`}
        hidden={pestana !== 'historial'}
        tabIndex={0}
      >
        {pestana === 'historial' ? (
          <>
            <HistorialServicios clienteId={cliente.id} proyectos={proyectos.map((p) => ({ id: p.id, nombre: p.nombre }))} abiertoInicial />

            <FoldPanel label={`Carpeta de PDF (${carpeta.datos.length})`} defaultOpen>
              <SegunConsulta consulta={carpeta} mensaje="Cargando la carpeta de PDF…">
                {() =>
                  carpetas.length === 0 ? (
                    <p className="expediente-vacio">Todavía no hay documentos aprobados para este cliente.</p>
                  ) : (
                    <>
                      {errorDescarga ? (
                        <p className="expediente-alerta expediente-alerta--vencido" role="alert">
                          {errorDescarga}
                        </p>
                      ) : null}
                      <DataTable
                        filas={carpetas.flatMap(({ ruta, pdfs }) => pdfs.map((f, orden) => ({ ...f, ruta, orden })))}
                        clave={(f) => f.id}
                        ariaLabel="Carpeta de PDF"
                        busqueda={{ placeholder: 'Buscar carpeta o documento…', textoBusqueda: (f) => `${f.ruta} ${f.nombre}` }}
                        columnas={[
                          {
                            id: 'carpeta',
                            etiqueta: 'Carpeta (cliente / sede / servicio / año)',
                            valorOrden: (f) => f.ruta,
                            render: (f) => <span className="expediente-carpeta__ruta">{f.ruta}</span>,
                          },
                          { id: 'documento', etiqueta: 'Documento', valorOrden: (f) => f.nombre, render: (f) => <span className="expediente-pdf__nombre">{f.nombre}</span> },
                          { id: 'fecha', etiqueta: 'Fecha', valorOrden: (f) => f.fecha, render: (f) => fechaCorta(f.fecha) },
                          {
                            id: 'acciones',
                            etiqueta: 'Acciones',
                            render: (f) => (
                              <button
                                type="button"
                                className="expediente-proyecto__agregar"
                                aria-label={`Descargar ${f.nombre}`}
                                disabled={descargandoPdf === f.id}
                                onClick={() => onDescargarPdf(f.id, f.nombre)}
                              >
                                {descargandoPdf === f.id ? 'Descargando…' : 'Descargar'}
                              </button>
                            ),
                          },
                        ]}
                      />
                    </>
                  )
                }
              </SegunConsulta>
            </FoldPanel>
          </>
        ) : null}
      </div>

      <div
        className="expediente-page__body"
        role="tabpanel"
        id={`${pestanasId}-panel-recomendaciones`}
        aria-labelledby={`${pestanasId}-tab-recomendaciones`}
        hidden={pestana !== 'recomendaciones'}
        tabIndex={0}
      >
        {itemsRecomendaciones.length > 0 ? (
          <RecomendacionesCumplimiento clienteId={cliente.id} hoy={hoy} items={itemsRecomendaciones} />
        ) : recomendaciones.isPending ? (
          <EstadoCargando mensaje="Cargando las recomendaciones…" />
        ) : recomendaciones.isError ? (
          <EstadoError mensaje={mensajeDeError(recomendaciones.error)} onReintentar={() => void recomendaciones.refetch()} />
        ) : (
          <p className="expediente-vacio">Todavía no hay recomendaciones para este cliente.</p>
        )}
      </div>

      {puedeDarDeAlta && bajaPendiente ? (
        <ConfirmDialog
          abierto
          variante="peligro"
          titulo={bajaPendiente.titulo}
          mensaje={bajaPendiente.mensaje}
          etiquetaConfirmar="Desactivar"
          onCancelar={() => setBajaPendiente(null)}
          onConfirmar={() => {
            setBajaPendiente(null);
            bajaPendiente.desactivar();
          }}
        />
      ) : null}

      {verApp ? <VistaTecnicoApp
          cliente={cliente}
          sedes={vistaApp.sedes}
          tecnico={vistaApp.tecnico}
          estadoVisitasHoy={vistaApp.estadoVisitasHoy}
          onCerrar={() => setVerApp(false)} /> : null}
    </div>
  );
}
