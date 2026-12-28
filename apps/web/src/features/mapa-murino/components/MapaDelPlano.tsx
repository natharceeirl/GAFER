import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import type { VisitaElegida } from './GenerarReporteRoedores';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO, TIPOS_DISPOSITIVO, EstadoVisitaEstacionSchema } from '@gafer/contracts';
import type { TipoDispositivo } from '@gafer/contracts';
import { StationTag } from '../../../shared/ui/molecules/StationTag';
import { hayTrampaSinEspecificar, marcadorDe } from '../model/marcador';
import { MarcadorEstacion } from './MarcadorEstacion';
import { Button } from '../../../shared/ui/atoms/Button';
import { mensajeDeError } from '../../../shared/api/errores';
import { useMapaVisita, useUbicarEstacionEnImagen, useVisitasPlano } from '../api/use-mapa';
import type { ImagenPlanoVista, MapaVisitaVista, PlanoVista } from '../model/mapa-mapper';
import { CargandoMapa, ErrorLecturaMapa } from './EstadoConsultaMapa';
import { HistorialEstacionPanel } from './HistorialEstacionPanel';
import { LeyendaMapa } from './LeyendaMapa';
import { avisoDelPlano } from '../model/estado-plano';
import { PlanoConImagen } from './PlanoConImagen';
import { SubirImagenPlano } from './SubirImagenPlano';
import { TerrenoCanvas } from './TerrenoCanvas';

interface Props {
  plano: PlanoVista;
  proyectoId: string;
  /** Administración y Supervisión suben la imagen del plano y ubican las estaciones sobre ella (GAF-101). */
  gestiona?: boolean;
  /** Avisa qué visita se está viendo (null si el plano no tiene visitas), para generar el reporte de esa visita. */
  onVisitaVista?: (visita: VisitaElegida | null) => void;
  /** GAF-102: capa opcional del aura (halo y mapa de calor). */
  aura?: boolean;
  onCambiarAura?: (aura: boolean) => void;
  /** Visita que se muestra al abrir, si el plano la tiene (spec §4: la del reporte a corregir); si no, la última. */
  visitaInicialId?: string;
}

const fechaCorta = (f: string) =>
  new Date(`${f}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });

const AURAS = [
  { clave: 'SIN_COLOR', texto: 'sin aura' },
  { clave: 'VERDE', texto: 'aura verde' },
  { clave: 'AMARILLO', texto: 'aura amarilla' },
  { clave: 'NARANJA', texto: 'aura naranja' },
  { clave: 'ROJO', texto: 'aura roja' },
] as const;

const sinAcciones = () => {};

/** Los 4 tipos de la leyenda y, si hay, la trampa sin especificar; con su cantidad (GAF-102). */
function tiposDelResumen(datos: MapaVisitaVista): Array<[TipoDispositivo, number]> {
  const porTipo = datos.resumen.porTipo ?? {};
  const tipos: TipoDispositivo[] = [...TIPOS_DISPOSITIVO, ...((porTipo.TRAMPA_SIN_ESPECIFICAR ?? 0) > 0 ? (['TRAMPA_SIN_ESPECIFICAR'] as const) : [])];
  return tipos.map((t) => [t, porTipo[t] ?? 0]);
}

/** Estaciones por estado; sin el conteo del servidor, se cuentan desde las estaciones. */
function porEstadoDelResumen(datos: MapaVisitaVista): Record<string, number> {
  if (datos.resumen.porEstado) return datos.resumen.porEstado;
  return datos.estaciones.reduce<Record<string, number>>((acc, e) => {
    const { estado } = marcadorDe(e.estacion);
    acc[estado] = (acc[estado] ?? 0) + 1;
    return acc;
  }, {});
}

/** Explica que el plano todavía no tiene estaciones y cómo se crean; con imagen, cómo se ubican después. */
function AvisoSinEstaciones({ conImagen }: { conImagen: boolean }) {
  return (
    <div className="mapa-vacio-plano" role="status">
      <p>
        Este plano todavía no tiene estaciones. Se crean cuando un técnico registra la primera visita desde la app (planilla de estaciones del
        acta DRT).
        {conImagen ? ' Después podrá ubicarlas sobre la imagen con «Ubicar estaciones en la imagen».' : ''}
      </p>
    </div>
  );
}

const textoBuscable = (texto: string) => texto.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

interface ResumenYEstacionesProps {
  datos: MapaVisitaVista;
  nombrePlano: string;
  primeraVisita: boolean;
  aura: boolean;
  seleccionadaId: string | null;
  onSeleccionar: (id: string) => void;
}

function ResumenYEstaciones({ datos, nombrePlano, primeraVisita, aura, seleccionadaId, onSeleccionar }: ResumenYEstacionesProps) {
  const detalleId = useId();
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const porEstado = porEstadoDelResumen(datos);
  const conteoAura = datos.resumen.aura;
  const consulta = textoBuscable(busqueda.trim());
  const estaciones = abierto
    ? datos.estaciones.flatMap((e) => {
        const { textoTipo, textoEstado } = marcadorDe(e.estacion);
        const etiqueta = `N.° ${e.estacion.numero} · ${textoTipo} · ${textoEstado}`;
        return textoBuscable(etiqueta).includes(consulta) ? [{ ...e, etiqueta }] : [];
      })
    : [];

  return (
    <div className="mapa-resultados">
      <section aria-label={`Resumen de ${nombrePlano}`}>
        <dl className="mapa-kpis">
          <div>
            <dt>Estaciones</dt>
            <dd className="tabular">{datos.resumen.estaciones}</dd>
          </div>
          <div>
            <dt>Con actividad</dt>
            <dd className="tabular">{porEstado.CON_ACTIVIDAD ?? 0}</dd>
          </div>
          <div>
            <dt>Sin actividad</dt>
            <dd className="tabular">{porEstado.SIN_ACTIVIDAD ?? 0}</dd>
          </div>
          <div>
            <dt>Auras en alerta</dt>
            <dd className="tabular">{(conteoAura.NARANJA ?? 0) + (conteoAura.ROJO ?? 0)}</dd>
          </div>
          <div className="mapa-kpis__periodo">
            <dt>Período</dt>
            <dd className="tabular">
              {fechaCorta(datos.resumen.desde)} – {fechaCorta(datos.resumen.hasta)}
            </dd>
          </div>
        </dl>
      </section>

      <button
        type="button"
        className="mapa-detalle__control"
        aria-expanded={abierto}
        aria-controls={detalleId}
        onClick={() => setAbierto((actual) => !actual)}
      >
        Ver detalle y estaciones ({datos.estaciones.length})
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div id={detalleId} hidden={!abierto}>
        {abierto ? (
          <div className="mapa-detalle__contenido">
            <section className="mapa-tabla" aria-label="Desglose por dispositivo, estado y aura">
              <dl className="mapa-tabla__datos">
                {tiposDelResumen(datos).map(([tipo, cantidad]) => (
                  <div key={tipo}>
                    <dt>{LEYENDA_TIPO_DISPOSITIVO[tipo].texto}</dt>
                    <dd className="tabular">{cantidad}</dd>
                  </div>
                ))}
                {EstadoVisitaEstacionSchema.options.map((estado) => (
                  <div key={estado}>
                    <dt>{LEYENDA_ESTADO_VISITA[estado].texto}</dt>
                    <dd className="tabular">{porEstado[estado] ?? 0}</dd>
                  </div>
                ))}
              </dl>
              <dl className="mapa-resumen">
                {AURAS.map((a) => (
                  <div
                    key={a.clave}
                    className={`mapa-resumen__item mapa-resumen__item--${a.clave === 'SIN_COLOR' ? 'sin-color' : a.clave.toLowerCase()}`}
                  >
                    <dt>{a.texto}</dt>
                    <dd className="tabular">{conteoAura[a.clave] ?? 0}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <label className="mapa-detalle__busqueda">
              Buscar estaciones
              <input type="search" value={busqueda} placeholder="Número, tipo o estado" onChange={(e) => setBusqueda(e.target.value)} />
            </label>
            <section className="mapa-grid" aria-label={`Estaciones de ${nombrePlano}`}>
              {estaciones.map((e) => (
                <button
                  type="button"
                  key={e.estacion.id}
                  className={e.estacion.id === seleccionadaId ? 'mapa-grid__item mapa-grid__item--activo' : 'mapa-grid__item'}
                  onClick={() => onSeleccionar(e.estacion.id)}
                >
                  <StationTag
                    icono={<MarcadorEstacion estacion={e.estacion} aura={false} decorativo />}
                    etiqueta={e.etiqueta}
                    aura={aura ? e.estacion.colorAura : null}
                  />
                  {e.reubicadaDesde ? <span className="mapa-grid__marca">reubicada</span> : null}
                  {!primeraVisita && e.instaladaEnVisita ? <span className="mapa-grid__marca">nueva</span> : null}
                </button>
              ))}
            </section>
            <div className="mapa-detalle__vacio" role="status">
              {estaciones.length === 0 ? (consulta ? 'No hay estaciones que coincidan con la búsqueda.' : 'Esta visita no tiene estaciones.') : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * El lienzo en solo lectura: si el plano tiene imagen, las estaciones sobre la imagen con que se ve la visita (GAF-101);
 * si no, el terreno sobre la cuadrícula, como siempre. Si hay mapa, las estaciones como quedaron en la visita.
 */
interface LienzoProps {
  plano: PlanoVista;
  mapa: MapaVisitaVista | null;
  imagen: ImagenPlanoVista | null;
  seleccionadaId: string | null;
  onSeleccionar: (id: string | null) => void;
  aura: boolean;
}

function Lienzo({ plano, mapa, imagen, seleccionadaId, onSeleccionar, aura }: LienzoProps) {
  if (imagen) {
    return (
      <PlanoConImagen
        nombre={plano.nombre}
        imagen={imagen}
        estaciones={mapa?.estaciones ?? []}
        seleccionadaId={seleccionadaId}
        onSeleccionar={onSeleccionar}
        aura={aura}
      />
    );
  }
  return (
    <TerrenoCanvas
      puntos={plano.puntos}
      cerrado
      estaciones={(mapa?.estaciones ?? []).map((e) => ({ estacion: e.estacion, historial: e.historial, posicion: e.posicion }))}
      seleccionadaId={seleccionadaId}
      soloLectura
      reubicaciones={mapa?.reubicaciones ?? []}
      nuevas={mapa?.nuevas ?? []}
      onAgregarPunto={sinAcciones}
      onCerrarTerreno={sinAcciones}
      onDeshacerPunto={sinAcciones}
      onReabrirTerreno={sinAcciones}
      onLimpiarPlano={sinAcciones}
      onColocar={sinAcciones}
      onSeleccionar={onSeleccionar}
      aura={aura}
    />
  );
}

/**
 * Mapa de un plano a lo largo de sus visitas (§5). El servidor reconstruye cómo quedaron las estaciones al
 * cierre de cada visita: la posición la decide el técnico en campo y el aura acompaña a la estación si se reubica.
 */
export function MapaDelPlano({ plano, proyectoId, gestiona = false, onVisitaVista, aura = true, onCambiarAura, visitaInicialId }: Props) {
  const visitas = useVisitasPlano(plano.id);
  const ubicar = useUbicarEstacionEnImagen();
  const [elegido, setElegido] = useState<number | null>(null);
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null);
  const [ubicando, setUbicando] = useState(false);
  const [leyendaAbierta, setLeyendaAbierta] = useState(false);
  const [desdeLista, setDesdeLista] = useState(false);
  const leyendaId = useId();
  const controlLeyendaId = useId();
  const disparadorEstacion = useRef<HTMLElement | null>(null);

  const lista = visitas.data ?? [];
  const ultima = lista.length - 1;
  // Hasta que se elija otra, la visita pedida al abrir (si el plano la tiene) o la última.
  const pedida = visitaInicialId ? lista.findIndex((v) => v.id === visitaInicialId) : -1;
  const indice = elegido === null ? (pedida >= 0 ? pedida : ultima) : Math.min(elegido, ultima);
  const visita = lista[indice] ?? null;
  const mapa = useMapaVisita(plano.id, visita?.id ?? null);
  const visitaId = visita?.id ?? null;
  const visitaFecha = visita?.fecha ?? null;

  useEffect(() => {
    if (!onVisitaVista || visitas.isPending) return;
    onVisitaVista(visitaId && visitaFecha ? { id: visitaId, fecha: visitaFecha } : null);
  }, [onVisitaVista, visitas.isPending, visitaId, visitaFecha]);

  if (visitas.isPending) return <CargandoMapa mensaje="Cargando visitas del plano…" />;
  if (visitas.isError) return <ErrorLecturaMapa error={visitas.error} recurso="las visitas del plano" onReintentar={() => visitas.refetch()} />;

  function irA(i: number) {
    setElegido(Math.min(ultima, Math.max(0, i)));
    setSeleccionadaId(null);
    setUbicando(false);
  }

  function seleccionarEstacion(id: string | null, enLista = false) {
    setSeleccionadaId(id);
    setDesdeLista(enLista);
    if (id !== null && !ubicando) {
      setLeyendaAbierta(false);
      const control = document.activeElement;
      disparadorEstacion.current = control instanceof HTMLElement && control !== document.body ? control : null;
    }
  }

  function cerrarHistorial() {
    setSeleccionadaId(null);
    const disparador = disparadorEstacion.current;
    (disparador?.isConnected ? disparador : document.getElementById(controlLeyendaId))?.focus();
  }

  const datos = mapa.data ?? null;
  const seleccionada = ubicando ? null : (datos?.estaciones.find((e) => e.estacion.id === seleccionadaId) ?? null);
  const nuevas = indice === 0 ? [] : (datos?.nuevas ?? []);
  const reubicadas = datos?.reubicaciones ?? [];
  const cambios = [
    reubicadas.length ? `${reubicadas.length} ${reubicadas.length === 1 ? 'reubicada' : 'reubicadas'}` : '',
    nuevas.length ? `${nuevas.length} ${nuevas.length === 1 ? 'nueva' : 'nuevas'}` : '',
  ].filter(Boolean).join(' · ');
  // Las estaciones se ubican sobre la imagen vigente, con las estaciones de la última visita.
  const puedeUbicar = gestiona && plano.imagen !== null && indice === ultima;
  // Un plano con imagen nunca vuelve a la cuadrícula: si el mapa de la visita llegó sin imagen (p. ej. se leyó antes
  // de subir la primera y todavía se está volviendo a leer), se muestra sobre la imagen del plano.
  const imagenDeLaVisita = datos?.imagen ?? plano.imagen;
  const aviso = datos ? avisoDelPlano({ estacionIds: datos.estaciones.map((e) => e.estacion.id), imagen: plano.imagen }) : null;

  return (
    <div className="mapa-plano">
      {visita ? (
        <section className="mapa-visitas" aria-label="Visitas del plano">
          <div className="mapa-visitas__control">
            {lista.length > 1 ? (
              <button type="button" className="mapa-visitas__paso" onClick={() => irA(indice - 1)} disabled={indice === 0} aria-label="Visita anterior">
                ◀
              </button>
            ) : null}
            <p className="mapa-visitas__actual" aria-live="polite" aria-atomic="true">
              <strong>Visita {indice + 1} de {lista.length}</strong> · {fechaCorta(visita.fecha)}
            </p>
            {lista.length > 1 ? (
              <button type="button" className="mapa-visitas__paso" onClick={() => irA(indice + 1)} disabled={indice === ultima} aria-label="Visita siguiente">
                ▶
              </button>
            ) : null}
          </div>
          {indice === 0 ? (
            <span className="mapa-visitas__marca">Instalación</span>
          ) : indice === ultima ? (
            <span className="mapa-visitas__marca mapa-visitas__marca--ultima">Última visita</span>
          ) : null}
          {indice > 0 && cambios ? <p className="mapa-visitas__cambios">{cambios}</p> : null}
        </section>
      ) : null}

      <div className="mapa-barra" role="group" aria-label="Acciones del mapa">
        {gestiona ? <SubirImagenPlano proyectoId={proyectoId} planoId={plano.id} tieneImagen={plano.imagen !== null} /> : null}
        {datos && puedeUbicar && aviso !== 'sin-estaciones' ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setSeleccionadaId(null);
              setUbicando(!ubicando);
            }}
          >
            {ubicando ? 'Terminar de ubicar' : 'Ubicar estaciones en la imagen'}
          </Button>
        ) : null}
        <div className="mapa-barra__capas">
          {onCambiarAura ? (
            <label className="mapa-barra__interruptor">
              <input type="checkbox" checked={aura} onChange={(e) => onCambiarAura(e.target.checked)} />
              Mostrar aura
            </label>
          ) : null}
          <Button
            id={controlLeyendaId}
            type="button"
            variant="secondary"
            aria-expanded={leyendaAbierta}
            aria-controls={leyendaAbierta ? leyendaId : undefined}
            onClick={() => {
              if (!ubicando) setSeleccionadaId(null);
              setLeyendaAbierta(!leyendaAbierta);
            }}
          >
            <Info size={16} aria-hidden="true" />
            Leyenda
          </Button>
        </div>
      </div>

      <div className={leyendaAbierta || seleccionada ? 'mapa-lienzo mapa-lienzo--con-inspector' : 'mapa-lienzo'}>
        <div className="mapa-lienzo__contenido">
          {!visita || aviso === 'sin-estaciones' ? <AvisoSinEstaciones conImagen={plano.imagen !== null} /> : null}
          {puedeUbicar && !ubicando && aviso === 'sin-ubicar' ? (
            <p className="mapa-imagen__pista">Aún no hay estaciones ubicadas. Use «Ubicar estaciones en la imagen» para colocarlas.</p>
          ) : null}
          {ubicando && plano.imagen && datos && datos.imagen?.version !== plano.imagen.version ? (
            <p className="mapa-imagen__pista">La ubicación usa la imagen vigente. Al terminar, verá la imagen de la visita.</p>
          ) : null}
          {visita && ubicar.isError ? (
            <div className="mapa-aviso mapa-aviso--error" role="alert">
              <p>{mensajeDeError(ubicar.error)}</p>
            </div>
          ) : null}
          {visita && mapa.isPending ? (
            <CargandoMapa mensaje="Cargando el mapa de la visita…" />
          ) : visita && mapa.isError ? (
            <ErrorLecturaMapa error={mapa.error} recurso="el mapa de la visita" onReintentar={() => mapa.refetch()} />
          ) : ubicando && puedeUbicar && plano.imagen && datos ? (
            <PlanoConImagen
              nombre={plano.nombre}
              imagen={plano.imagen}
              estaciones={datos.estaciones}
              seleccionadaId={seleccionadaId}
              onSeleccionar={setSeleccionadaId}
              aura={aura}
              editable
              onUbicar={(estacionId, posicion) => ubicar.mutate({ proyectoId, planoId: plano.id, estacionId, posicion })}
            />
          ) : (
            <Lienzo
              plano={plano}
              mapa={datos ? { ...datos, nuevas } : null}
              imagen={imagenDeLaVisita}
              seleccionadaId={seleccionadaId}
              onSeleccionar={seleccionarEstacion}
              aura={aura}
            />
          )}
        </div>

        {leyendaAbierta ? (
          <LeyendaMapa
            id={leyendaId}
            aura={aura}
            conSinEspecificar={datos ? hayTrampaSinEspecificar(datos.estaciones.map((e) => e.estacion)) : false}
            onCerrar={() => {
              setLeyendaAbierta(false);
              document.getElementById(controlLeyendaId)?.focus();
            }}
          />
        ) : seleccionada ? (
          <HistorialEstacionPanel
            estacion={seleccionada.estacion}
            historial={seleccionada.historial}
            reubicaciones={seleccionada.reubicaciones}
            instaladaEnVisita={seleccionada.instaladaEnVisita}
            aura={aura}
            enfocar={desdeLista}
            onCerrar={cerrarHistorial}
          />
        ) : null}
      </div>

      {visita && datos && !mapa.isError ? (
        <ResumenYEstaciones
          key={visita.id}
          datos={datos}
          nombrePlano={plano.nombre}
          primeraVisita={indice === 0}
          aura={aura}
          seleccionadaId={seleccionadaId}
          onSeleccionar={(id) => seleccionarEstacion(id, true)}
        />
      ) : null}
    </div>
  );
}
