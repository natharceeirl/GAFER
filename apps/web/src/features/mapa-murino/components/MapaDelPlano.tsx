import { useEffect, useState, type ReactNode } from 'react';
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
  /** GAF-102: capa opcional del aura (halo y mapa de calor) y quién la activa o desactiva desde la leyenda. */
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

interface ConLeyendaProps {
  children: ReactNode;
  aura: boolean;
  onCambiarAura?: (aura: boolean) => void;
  conSinEspecificar?: boolean;
}

/** El mapa con la leyenda al lado en pantallas anchas y debajo en el teléfono. */
function ConLeyenda({ children, aura, onCambiarAura, conSinEspecificar }: ConLeyendaProps) {
  return (
    <div className="mapa-plano">
      <div className="mapa-plano__principal">{children}</div>
      <LeyendaMapa aura={aura} onCambiarAura={onCambiarAura} conSinEspecificar={conSinEspecificar} />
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

  const imagenDelPlano = gestiona ? <SubirImagenPlano proyectoId={proyectoId} planoId={plano.id} tieneImagen={plano.imagen !== null} /> : null;

  if (!visita) {
    return (
      <>
        {imagenDelPlano}
        <ConLeyenda aura={aura} onCambiarAura={onCambiarAura}>
          <AvisoSinEstaciones conImagen={plano.imagen !== null} />
          <Lienzo plano={plano} mapa={null} imagen={plano.imagen} seleccionadaId={null} onSeleccionar={sinAcciones} aura={aura} />
        </ConLeyenda>
      </>
    );
  }

  function irA(i: number) {
    setElegido(Math.min(ultima, Math.max(0, i)));
    setSeleccionadaId(null);
    setUbicando(false);
  }

  const datos = mapa.data ?? null;
  const seleccionada = datos?.estaciones.find((e) => e.estacion.id === seleccionadaId) ?? null;
  const nuevas = indice === 0 ? [] : (datos?.nuevas ?? []);
  const reubicadas = datos?.reubicaciones ?? [];
  // Las estaciones se ubican sobre la imagen vigente, con las estaciones de la última visita.
  const puedeUbicar = gestiona && plano.imagen !== null && indice === ultima;
  // Un plano con imagen nunca vuelve a la cuadrícula: si el mapa de la visita llegó sin imagen (p. ej. se leyó antes
  // de subir la primera y todavía se está volviendo a leer), se muestra sobre la imagen del plano.
  const imagenDeLaVisita = datos?.imagen ?? plano.imagen;
  const aviso = datos ? avisoDelPlano({ estacionIds: datos.estaciones.map((e) => e.estacion.id), imagen: plano.imagen }) : null;

  return (
    <>
      {imagenDelPlano}
      <section className="mapa-visitas" aria-label="Visitas del plano">
        <div className="mapa-visitas__control">
          <button type="button" className="mapa-visitas__paso" onClick={() => irA(indice - 1)} disabled={indice === 0} aria-label="Visita anterior">
            ◀
          </button>
          <input
            type="range"
            min={1}
            max={lista.length}
            value={indice + 1}
            onChange={(e) => irA(Number(e.target.value) - 1)}
            aria-label="Visita"
            className="mapa-visitas__rango"
          />
          <button
            type="button"
            className="mapa-visitas__paso"
            onClick={() => irA(indice + 1)}
            disabled={indice === ultima}
            aria-label="Visita siguiente"
          >
            ▶
          </button>
        </div>
        <p className="mapa-visitas__actual">
          <strong>
            Visita {indice + 1} de {lista.length}
          </strong>{' '}
          · {fechaCorta(visita.fecha)}
          {indice === 0 ? <span className="mapa-visitas__marca">Instalación: sin evaluación de consumo</span> : null}
          {indice === ultima ? <span className="mapa-visitas__marca mapa-visitas__marca--ultima">Última visita</span> : null}
        </p>
        {indice > 0 && datos ? (
          <p className="mapa-visitas__cambios">
            {reubicadas.length === 0 && nuevas.length === 0
              ? 'Las estaciones quedaron donde estaban.'
              : [
                  reubicadas.length > 0
                    ? `${reubicadas.length} ${reubicadas.length === 1 ? 'estación reubicada' : 'estaciones reubicadas'}`
                    : '',
                  nuevas.length > 0 ? `${nuevas.length} ${nuevas.length === 1 ? 'estación nueva' : 'estaciones nuevas'}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ') + ' en esta visita.'}
          </p>
        ) : null}
      </section>

      <ConLeyenda aura={aura} onCambiarAura={onCambiarAura} conSinEspecificar={datos ? hayTrampaSinEspecificar(datos.estaciones.map((e) => e.estacion)) : false}>
        {mapa.isPending ? (
          <CargandoMapa mensaje="Cargando el mapa de la visita…" />
        ) : mapa.isError ? (
          <ErrorLecturaMapa error={mapa.error} recurso="el mapa de la visita" onReintentar={() => mapa.refetch()} />
        ) : datos ? (
          <>
            {aviso === 'sin-estaciones' ? <AvisoSinEstaciones conImagen={plano.imagen !== null} /> : null}
            {puedeUbicar && aviso !== 'sin-estaciones' ? (
              <div className="mapa-imagen">
                <Button type="button" variant="secondary" onClick={() => setUbicando(!ubicando)}>
                  {ubicando ? 'Terminar de ubicar' : 'Ubicar estaciones en la imagen'}
                </Button>
                {!ubicando && aviso === 'sin-ubicar' ? (
                  <span className="mapa-imagen__pista">Ninguna estación está ubicada en la imagen todavía: use este botón para colocarlas.</span>
                ) : null}
                {ubicando && plano.imagen && datos.imagen?.version !== plano.imagen.version ? (
                  <span className="mapa-terreno__ayuda">Se muestra la imagen vigente; esta visita se ve con la imagen de su día.</span>
                ) : null}
              </div>
            ) : null}
            {ubicar.isError ? (
              <div className="mapa-aviso mapa-aviso--error" role="alert">
                <p>{mensajeDeError(ubicar.error)}</p>
              </div>
            ) : null}
            <div className="mapa-page__lienzo-fila">
              {ubicando && puedeUbicar && plano.imagen ? (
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
                  mapa={{ ...datos, nuevas }}
                  imagen={imagenDeLaVisita}
                  seleccionadaId={seleccionadaId}
                  onSeleccionar={setSeleccionadaId}
                  aura={aura}
                />
              )}
              {seleccionada ? (
                <HistorialEstacionPanel
                  estacion={seleccionada.estacion}
                  historial={seleccionada.historial}
                  reubicaciones={seleccionada.reubicaciones}
                  instaladaEnVisita={seleccionada.instaladaEnVisita}
                  aura={aura}
                  onCerrar={() => setSeleccionadaId(null)}
                />
              ) : null}
            </div>
          </>
        ) : null}
      </ConLeyenda>

      {datos && !mapa.isPending && !mapa.isError ? (
        <>
          <section className="mapa-tabla" aria-label={`Resumen de ${plano.nombre}`}>
            <dl className="mapa-tabla__datos">
              <div>
                <dt>Estaciones</dt>
                <dd className="tabular">{datos.resumen.estaciones}</dd>
              </div>
              {tiposDelResumen(datos).map(([tipo, cantidad]) => (
                <div key={tipo}>
                  <dt>{LEYENDA_TIPO_DISPOSITIVO[tipo].texto}</dt>
                  <dd className="tabular">{cantidad}</dd>
                </div>
              ))}
              {EstadoVisitaEstacionSchema.options.map((estado) => (
                <div key={estado}>
                  <dt>{LEYENDA_ESTADO_VISITA[estado].texto}</dt>
                  <dd className="tabular">{porEstadoDelResumen(datos)[estado] ?? 0}</dd>
                </div>
              ))}
              <div>
                <dt>Período de la data</dt>
                <dd className="tabular">
                  {fechaCorta(datos.resumen.desde)} – {fechaCorta(datos.resumen.hasta)}
                </dd>
              </div>
            </dl>
            {aura ? (
              <div className="mapa-resumen">
                {AURAS.map((a) => (
                  <div
                    key={a.clave}
                    className={`mapa-resumen__item mapa-resumen__item--${a.clave === 'SIN_COLOR' ? 'sin-color' : a.clave.toLowerCase()}`}
                  >
                    <span className="tabular">{datos.resumen.aura[a.clave] ?? 0}</span>
                    <small>{a.texto}</small>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          <section className="mapa-grid" aria-label={`Estaciones de ${plano.nombre}: seleccione una para ver su historial`}>
            {datos.estaciones.map((e) => (
              <button
                type="button"
                key={e.estacion.id}
                className={e.estacion.id === seleccionadaId ? 'mapa-grid__item mapa-grid__item--activo' : 'mapa-grid__item'}
                onClick={() => setSeleccionadaId(e.estacion.id)}
              >
                <StationTag
                  icono={<MarcadorEstacion estacion={e.estacion} aura={false} decorativo />}
                  etiqueta={`N.° ${e.estacion.numero} · ${marcadorDe(e.estacion).textoTipo} · ${marcadorDe(e.estacion).textoEstado}`}
                  aura={aura ? e.estacion.colorAura : null}
                />
                {e.reubicadaDesde ? <span className="mapa-grid__marca">reubicada</span> : null}
                {indice > 0 && e.instaladaEnVisita ? <span className="mapa-grid__marca">nueva</span> : null}
              </button>
            ))}
          </section>
        </>
      ) : null}
    </>
  );
}
