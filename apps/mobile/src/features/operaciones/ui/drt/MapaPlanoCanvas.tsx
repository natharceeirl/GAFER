import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { Canvas, Circle, FilterMode, Group, Image as SkiaImage, MipmapMode, Path, Picture, Rect, Skia, useImage, type SkPicture } from '@shopify/react-native-skia';
import type { SharedValue } from 'react-native-reanimated';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono, type NombreIcono } from '../../../../shared/ui';
import type { MarcadorMapa } from '../../model/mapa-estaciones';
import {
  ajustarImagen,
  contenidoAPantalla,
  estacionTocada,
  limitarVista,
  pantallaANormalizado,
  tocaImagen,
  VISTA_INICIAL,
  escalaParaEnfocar,
  escalaQueMuestraVecinas,
  vistaCentradaEn,
  vistaGeneral,
  zoomEnPunto,
  type PuntoNormalizado,
  type VistaMapa,
} from '../../model/mapa-geometria';
import { aMarco, desdeMarco, type MarcoPlano } from '../../model/mapa-marco';
import { centroMarcador, colorRellenoMarcador, crearPictureMarcador, GROSOR_ARO_SELECCION, radioIconoParaAncho, semiladoMarcador } from './mapa-dibujo';
import { esGestoContaminado, esToqueParaCrear } from './mapa-toque';
import { imagenDeCalor, rasterDelPlano } from './mapa-calor';

type Temporizador = number;

export const ALTO_VISOR_MAPA = 380;
const UMBRAL_MOVIMIENTO_PT = 8;
const RETARDO_LARGA_PULSACION_MS = 450;
const DURACION_ENFOQUE_MS = 280;

/**
 * Cómo responde el plano al dedo:
 * - `legado` (acta DRT anterior): tocar un vacío coloca; pulsación larga y arrastre mueve la estación.
 * - `inspeccionar`: solo se mira; tocar una estación la selecciona. Nada se coloca ni se mueve.
 * - `editar`: tocar un vacío coloca; arrastrar una estación la mueve (sin pulsación larga); pulsación larga la retira.
 */
export type ModoMapa = 'legado' | 'inspeccionar' | 'editar';

export interface MapaPlanoCanvasProps {
  imagenUri: string | null;
  marcadores: readonly MarcadorMapa[];
  seleccionada: number | null;
  /** Sin edición (visita bloqueada): se puede mirar y abrir estaciones, no colocar ni mover. */
  soloLectura: boolean;
  onTocarEstacion: (numero: number) => void;
  onTocarVacio: (posicion: PuntoNormalizado) => void;
  /** Al soltar una estación arrastrada con pulsación larga. `anterior` permite deshacer. */
  onMoverEstacion: (numero: number, posicion: PuntoNormalizado) => void;
  /** Por defecto `legado`. */
  modo?: ModoMapa;
  /** El visor ocupa todo el alto que le dé el contenedor (recorrido) en vez de los 380 pt fijos. */
  llenar?: boolean;
  /** El mapa comparte la pantalla con la ficha: solo queda "Centrar" para no tapar estaciones (el zoom sigue con los dedos). */
  controlesReducidos?: boolean;
  /** Centra (con animación) el plano en la estación cada vez que cambia `nonce`. */
  enfocar?: { numero: number; nonce: number } | null;
  /** Modo `editar`: pulsación larga sobre una estación (pedir confirmación para retirarla). */
  onPulsacionLarga?: (numero: number) => void;
  /** Plano sin foto: el lienzo muestra este marco (en el espacio 0..1 del plano) con el contorno dibujado como base. */
  marco?: MarcoPlano | null;
  /** Contorno del plano (espacio 0..1); solo se dibuja sin imagen y con `marco`. */
  contorno?: readonly PuntoNormalizado[] | null;
  /** Capa del mapa de calor del aura (§5.4). Por defecto, visible. */
  aura?: boolean;
}

interface EstadoGesto {
  modo: 'ninguno' | 'pan' | 'pinch' | 'arrastre';
  inicio: { x: number; y: number };
  vistaInicio: VistaMapa;
  distInicial: number;
  escalaInicial: number;
  numeroArrastre: number | null;
  ultimo: { x: number; y: number };
  movido: boolean;
  /** Para decidir si el gesto fue un toque real (`esToqueParaCrear`). */
  maxToques: number;
  distanciaMax: number;
  inicioMs: number;
}

type TocaLike = { locationX?: number; locationY?: number };
const toquesDe = (evt: unknown): TocaLike[] => ((evt as { nativeEvent?: { touches?: TocaLike[] } })?.nativeEvent?.touches ?? []) as TocaLike[];
const puntoDe = (t: TocaLike | undefined) => ({ x: t?.locationX ?? 0, y: t?.locationY ?? 0 });

interface CamaraCompartida {
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  escala: SharedValue<number>;
}

/**
 * Un marcador a tamaño constante en pantalla: su dibujo (en dp, centrado en el origen) no pasa por la escala de la
 * cámara; solo el translate al punto proyectado sale de los valores compartidos, en el hilo de UI y sin render de
 * React. El Picture se regraba solo cuando cambian los datos del marcador, su selección o el ancho del visor.
 */
const MarcadorFijo = React.memo(function MarcadorFijo({
  marcador,
  cx,
  cy,
  seleccionado,
  anchoVisor,
  camara,
}: {
  marcador: MarcadorMapa;
  cx: number;
  cy: number;
  seleccionado: boolean;
  anchoVisor: number;
  camara: CamaraCompartida;
}) {
  const picture = useMemo(() => crearPictureMarcador(marcador, seleccionado, anchoVisor), [marcador, seleccionado, anchoVisor]);
  const transform = useDerivedValue(() => {
    const p = contenidoAPantalla(cx, cy, { tx: camara.tx.value, ty: camara.ty.value, escala: camara.escala.value });
    return [{ translateX: p.x }, { translateY: p.y }];
  });
  if (!picture) return null;
  return (
    <Group transform={transform}>
      <Picture picture={picture as SkPicture} />
    </Group>
  );
});

/** Ancho (dp) que ocupa la columna de botones del mapa. */
const FRANJA_CONTROLES = TOKENS.toque + 2 * TOKENS.esp.xs;

/**
 * Plano sobre la foto: Skia dibuja la imagen y las estaciones; pan y zoom son valores compartidos de reanimated
 * (sin re-render de React por cuadro). Toques, pellizco y arrastre se resuelven con `PanResponder` y la geometría
 * normalizada de `mapa-geometria` (posiciones 0..1 respecto a la imagen, sin importar zoom ni pantalla).
 */
const MapaPlanoCanvasBase: React.FC<MapaPlanoCanvasProps> = ({
  imagenUri,
  marcadores: marcadoresPlano,
  seleccionada,
  soloLectura,
  onTocarEstacion,
  onTocarVacio: onTocarVacioPlano,
  onMoverEstacion: onMoverEstacionPlano,
  marco = null,
  contorno = null,
  modo = 'legado',
  llenar = false,
  controlesReducidos = false,
  enfocar = null,
  onPulsacionLarga,
  aura = true,
}) => {
  const [visor, setVisor] = useState({ ancho: 0, alto: ALTO_VISOR_MAPA });
  const [arrastrando, setArrastrando] = useState<number | null>(null);
  const imagen = useImage(imagenUri);
  const marcoVisible = imagenUri ? null : marco;
  const imgAncho = imagen ? imagen.width() : marcoVisible ? marcoVisible.ancho * 1000 : 0;
  const imgAlto = imagen ? imagen.height() : marcoVisible ? marcoVisible.alto * 1000 : 0;
  // Sin foto, las posiciones del plano se proyectan al marco que se ve; los avisos de toque vuelven al espacio del plano.
  const marcadores = useMemo(
    () => (marcoVisible ? marcadoresPlano.map((m) => ({ ...m, posicion: aMarco(m.posicion, marcoVisible) })) : marcadoresPlano),
    [marcadoresPlano, marcoVisible],
  );
  const onTocarVacio = (p: PuntoNormalizado) => onTocarVacioPlano(marcoVisible ? desdeMarco(p, marcoVisible) : p);
  const onMoverEstacion = (n: number, p: PuntoNormalizado) => onMoverEstacionPlano(n, marcoVisible ? desdeMarco(p, marcoVisible) : p);
  const rect = useMemo(() => ajustarImagen(visor.ancho, visor.alto, imgAncho, imgAlto), [visor, imgAncho, imgAlto]);
  const pathContorno = useMemo(() => {
    if (!marcoVisible || !contorno || contorno.length < 3 || rect.ancho <= 0) return null;
    // PathBuilder: SkPath.close() está obsoleto desde Skia 2.6 (el aviso salía en pantalla).
    const builder = Skia.PathBuilder.Make();
    contorno.forEach((punto, i) => {
      const n = aMarco(punto, marcoVisible);
      const x = rect.x + n.x * rect.ancho;
      const y = rect.y + n.y * rect.alto;
      if (i === 0) builder.moveTo(x, y);
      else builder.lineTo(x, y);
    });
    return builder.close().detach();
  }, [marcoVisible, contorno, rect]);

  // Mapa de calor del aura: se recalcula solo si cambian las estaciones (posición o aura) o el tamaño del plano.
  const claveCalor = aura ? JSON.stringify([rect.ancho, rect.alto, marcadores.map((m) => [m.posicion.x, m.posicion.y, m.colorAura])]) : '';
  const imagenCalor = useMemo(
    () => (aura ? imagenDeCalor(rasterDelPlano(marcadores, rect)) : null),
    // La clave resume marcadores y rect: un nuevo arreglo con los mismos datos no vuelve a calcular.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [claveCalor],
  );

  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const escala = useSharedValue(1);
  const fantasmaX = useSharedValue(0);
  const fantasmaY = useSharedValue(0);
  const transform = useDerivedValue(() => [
    { translateX: tx.value },
    { translateY: ty.value },
    { scale: escala.value },
  ]);
    
  // La vista vigente vive también en un ref: los gestos la leen sin tocar valores compartidos durante el render.
  const vistaRef = useRef<VistaMapa>(VISTA_INICIAL);
  const aplicarVista = (v: VistaMapa) => {
    vistaRef.current = v;
    tx.value = v.tx;
    ty.value = v.ty;
    escala.value = v.escala;
  };

  // Un toque solo se interpreta con la geometría lista: el visor medido y, si hay foto, la foto ya decodificada. Antes,
  // `rect` es un marco provisional del tamaño del visor: un toque "en vacío" caería en un lugar que no es del plano.
  const visorMedido = visor.ancho > 0 && rect.ancho > 0;
  const fotoPendiente = Boolean(imagenUri) && !imagen;
  const vivo = useRef({ marcadores, rect, visor, soloLectura, modo, onTocarEstacion, onTocarVacio, onMoverEstacion, onPulsacionLarga, visorMedido, fotoPendiente });
  vivo.current = { marcadores, rect, visor, soloLectura, modo, onTocarEstacion, onTocarVacio, onMoverEstacion, onPulsacionLarga, visorMedido, fotoPendiente };

  // Con la ficha abierta el mapa es bajo: el botón va al lado contrario de la estación elegida para no taparla.
  const controlesALaIzquierda =
    controlesReducidos === true && marcadores.some((m) => m.numero === seleccionada && m.posicion.x > 0.5);

  /** Todo el plano con cada estación entera; es también el mínimo hasta el que se puede alejar. */
  const generalActual = () => {
    const { marcadores: ms, rect: r, visor: vs } = vivo.current;
    return vistaGeneral(ms.map((m) => m.posicion), r, vs.ancho, vs.alto, semiladoMarcador(vs.ancho));
  };
  // Vigente al abrir y al tocar «Centrar»; deja de estarlo cuando el técnico mueve el plano o se enfoca una estación.
  const enVistaGeneral = useRef(true);
  const verTodo = () => {
    enVistaGeneral.current = true;
    aplicarVista(generalActual());
  };

  // Centrado animado en una estación: el objetivo se guarda y se aplica en cuanto el visor y la imagen están medidos.
  const enfoquePendiente = useRef<number | null>(null);
  // Si el usuario ya hizo zoom (pellizco o botones), enfocar respeta su nivel y solo centra.
  const zoomManual = useRef(false);
  const intentarEnfoque = () => {
    const numero = enfoquePendiente.current;
    if (numero === null) return;
    const { marcadores: ms, rect: r, visor: vs } = vivo.current;
    const m = ms.find((x) => x.numero === numero);
    if (!m) return;
    if (r.ancho <= 0 || (imagenUri && imgAncho <= 0)) return;
    enfoquePendiente.current = null;
    enVistaGeneral.current = false;
    // El zoom automático no tapa las vecinas (al crear una estación o elegirla, el contexto del plano sigue a la vista).
    const vecinas = ms.filter((x) => x.numero !== numero).map((x) => x.posicion);
    const tope = escalaQueMuestraVecinas(m.posicion, vecinas, r, vs.ancho, vs.alto);
    const escalaFinal = escalaParaEnfocar(vistaRef.current.escala, zoomManual.current, tope);
    const v = vistaCentradaEn(m.posicion, r, vs.ancho, vs.alto, escalaFinal, escalaFinal);
    vistaRef.current = v;
    tx.value = withTiming(v.tx, { duration: DURACION_ENFOQUE_MS });
    ty.value = withTiming(v.ty, { duration: DURACION_ENFOQUE_MS });
    escala.value = withTiming(v.escala, { duration: DURACION_ENFOQUE_MS });
  };
  useEffect(() => {
    if (!enfocar) return;
    enfoquePendiente.current = enfocar.numero;
    intentarEnfoque();
    // Solo cuando se pide un nuevo centrado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enfocar?.nonce]);
  // Si el visor cambia de alto (ficha ampliada o reducida), la estación elegida se vuelve a centrar en el nuevo alto.
  const altoVisorPrevio = useRef(visor.alto);
  useEffect(() => {
    const cambio = altoVisorPrevio.current !== visor.alto;
    altoVisorPrevio.current = visor.alto;
    // En la vista general ya se ve entera: la estación que se elige sola al abrir no acerca el plano.
    if (cambio && !enVistaGeneral.current && seleccionada !== null && seleccionada !== undefined) enfoquePendiente.current = seleccionada;
    // Solo cuando cambia el alto medido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visor.alto]);
  useEffect(() => {
    intentarEnfoque();
    // Cuando el visor, la imagen o las estaciones quedan listos después de pedir el centrado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rect, marcadores, imgAncho]);

  // La vista general se recalcula al medir el visor, al cargar la foto y cuando llegan las estaciones; no al agregar una.
  const hayMarcadores = marcadores.length > 0;
  useEffect(() => {
    if (enVistaGeneral.current && enfoquePendiente.current === null && visorMedido && !fotoPendiente) aplicarVista(generalActual());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rect, imgAncho, hayMarcadores]);

  const gesto = useRef<EstadoGesto>({
    modo: 'ninguno',
    inicio: { x: 0, y: 0 },
    vistaInicio: VISTA_INICIAL,
    distInicial: 0,
    escalaInicial: 1,
    numeroArrastre: null,
    ultimo: { x: 0, y: 0 },
    movido: false,
    maxToques: 0,
    distanciaMax: 0,
    inicioMs: 0,
  });
  // Ciclo táctil: del primer dedo apoyado al último levantado. Vive aparte del gesto porque un `grant` nuevo (al levantar
  // los dedos de a uno) reinicia el gesto pero no el ciclo: un pellizco soltado dedo por dedo jamás crea una estación.
  const ciclo = useRef<{ huboMultitactil: boolean; finMultitactilMs: number | null }>({ huboMultitactil: false, finMultitactilMs: null });
  const temporizador = useRef<Temporizador | null>(null);
  const limpiarTemporizador = () => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
  };
  useEffect(() => limpiarTemporizador, []);

  const panResponder = useMemo(() => {
    const comenzarArrastre = (numero: number) => {
      const g = gesto.current;
      const { marcadores: ms, rect: r } = vivo.current;
      const m = ms.find((x) => x.numero === numero);
      if (!m) return false;
      g.modo = 'arrastre';
      g.numeroArrastre = numero;
      fantasmaX.value = r.x + m.posicion.x * r.ancho;
      fantasmaY.value = r.y + m.posicion.y * r.alto;
      setArrastrando(numero);
      return true;
    };

    const pulsacionLarga = () => {
      const g = gesto.current;
      const { marcadores: ms, rect: r, soloLectura: ro, modo: md, onPulsacionLarga: larga } = vivo.current;
      if (ro || g.movido || g.modo !== 'ninguno' || md === 'inspeccionar') return;
      const numero = estacionTocada(g.inicio.x, g.inicio.y, ms, vistaRef.current, r);
      if (numero === null) return;
      if (md === 'editar') {
        // Retirar: el dedo ya no cuenta como toque ni como arrastre.
        g.movido = true;
        larga?.(numero);
        return;
      }
      comenzarArrastre(numero);
    };

    /** Dos o más dedos (por los toques del evento o por el estado del gesto) contaminan el ciclo hasta que no quede ninguno. */
    const marcarMultitactil = (evt: unknown, estado?: { numberActiveTouches?: number }) => {
      if (toquesDe(evt).length >= 2 || (estado?.numberActiveTouches ?? 0) >= 2) ciclo.current.huboMultitactil = true;
    };
    /** Al soltar: si no queda ningún dedo el ciclo termina y, de haber sido multitáctil, arranca el periodo de gracia. */
    const cerrarCiclo = (evt: unknown, estado?: { numberActiveTouches?: number }, forzar = false) => {
      const restantes = Math.max(toquesDe(evt).length, estado?.numberActiveTouches ?? 0);
      if (restantes > 0 && !forzar) return;
      if (ciclo.current.huboMultitactil) ciclo.current.finMultitactilMs = Date.now();
      ciclo.current.huboMultitactil = false;
    };

    const terminar = (confirmar: boolean) => {
      limpiarTemporizador();
      const g = gesto.current;
      const v = vistaRef.current;
      const { rect: r, marcadores: ms, onTocarEstacion: tocar, onTocarVacio: vacio, onMoverEstacion: mover, soloLectura: ro, modo: md, visorMedido: medido, fotoPendiente: pendiente } = vivo.current;
      if (confirmar) {
        if (g.modo === 'arrastre' && g.numeroArrastre !== null) {
          mover(g.numeroArrastre, pantallaANormalizado(g.ultimo.x, g.ultimo.y, v, r));
        } else if (g.modo === 'ninguno' && !g.movido && medido && !esGestoContaminado({
          huboMultitactil: ciclo.current.huboMultitactil,
          msDesdeFinMultitactil: ciclo.current.finMultitactilMs === null ? undefined : Date.now() - ciclo.current.finMultitactilMs,
        })) {
          // Un ciclo multitáctil (o su gracia de 350 ms) nunca selecciona, deselecciona ni crea.
          const numero = estacionTocada(g.inicio.x, g.inicio.y, ms, v, r);
          if (numero !== null) tocar(numero);
          // Con la foto aún sin decodificar, un toque en vacío no suelta la estación ni coloca nada: la posición sería falsa.
          // Inspeccionar: tocar un vacío avisa (el recorrido suelta la estación elegida); no coloca nada.
          else if (pendiente) {
            // nada
          } else if (md === 'inspeccionar') vacio(pantallaANormalizado(g.inicio.x, g.inicio.y, v, r));
          else if (
            !ro &&
            tocaImagen(g.inicio.x, g.inicio.y, v, r) &&
            // Crear o ubicar solo con un toque real: un dedo, breve y quieto (nunca tras un pellizco, un pan o un 2.º dedo).
            esToqueParaCrear({
              maxToques: g.maxToques,
              distanciaMax: g.distanciaMax,
              duracionMs: Date.now() - g.inicioMs,
              hizoOtroGesto: g.movido || g.modo !== 'ninguno',
              huboMultitactil: ciclo.current.huboMultitactil,
              msDesdeFinMultitactil: ciclo.current.finMultitactilMs === null ? undefined : Date.now() - ciclo.current.finMultitactilMs,
            })
          ) vacio(pantallaANormalizado(g.inicio.x, g.inicio.y, v, r));
        }
      }
      if (g.modo === 'arrastre') setArrastrando(null);
      g.modo = 'ninguno';
      g.numeroArrastre = null;
      g.movido = false;
      g.distInicial = 0;
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // El mapa está dentro de un ScrollView: una vez que el dedo está sobre el plano, el gesto es del plano.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt, estado) => {
        const g = gesto.current;
        marcarMultitactil(evt, estado);
        const p = puntoDe(toquesDe(evt)[0]);
        g.modo = 'ninguno';
        g.inicio = p;
        g.ultimo = p;
        g.vistaInicio = vistaRef.current;
        g.movido = false;
        g.numeroArrastre = null;
        g.distInicial = 0;
        g.maxToques = toquesDe(evt).length;
        g.distanciaMax = 0;
        g.inicioMs = Date.now();
        limpiarTemporizador();
        temporizador.current = setTimeout(pulsacionLarga, RETARDO_LARGA_PULSACION_MS);
      },
      // Otro dedo que se apoya durante el gesto (aunque se levante enseguida): ya no es un toque.
      onPanResponderStart: (evt, estado) => {
        const g = gesto.current;
        marcarMultitactil(evt, estado);
        g.maxToques = Math.max(g.maxToques, toquesDe(evt).length);
      },
      onPanResponderMove: (evt, estado) => {
        const g = gesto.current;
        const toques = toquesDe(evt);
        marcarMultitactil(evt, estado);
        g.maxToques = Math.max(g.maxToques, toques.length);
        g.distanciaMax = Math.max(g.distanciaMax, Math.hypot(estado.dx, estado.dy));
        const { rect: r, visor: vs } = vivo.current;
        if (toques.length >= 2 && g.modo !== 'arrastre') {
          limpiarTemporizador();
          const a = puntoDe(toques[0]);
          const b = puntoDe(toques[1]);
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (g.modo !== 'pinch' || g.distInicial === 0) {
            g.modo = 'pinch';
            zoomManual.current = true;
            enVistaGeneral.current = false;
            g.distInicial = dist || 1;
            g.escalaInicial = vistaRef.current.escala;
            g.vistaInicio = vistaRef.current;
          }
          g.movido = true;
          const foco = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const { escala: minima } = generalActual();
          aplicarVista(limitarVista(zoomEnPunto(g.vistaInicio, g.escalaInicial * (dist / g.distInicial), foco.x, foco.y, minima), vs.ancho, vs.alto, minima));
          return;
        }
        if (g.modo === 'pinch') return;
        const actual = puntoDe(toques[0]);
        g.ultimo = actual;
        if (g.modo === 'arrastre') {
          const n = pantallaANormalizado(actual.x, actual.y, vistaRef.current, r);
          fantasmaX.value = r.x + n.x * r.ancho;
          fantasmaY.value = r.y + n.y * r.alto;
          return;
        }
        if (Math.abs(estado.dx) > UMBRAL_MOVIMIENTO_PT || Math.abs(estado.dy) > UMBRAL_MOVIMIENTO_PT) {
          limpiarTemporizador();
          g.movido = true;
          const { modo: md, soloLectura: ro, marcadores: ms } = vivo.current;
          // En modo editar, arrastrar una estación la mueve de inmediato; arrastrar el fondo desplaza el plano.
          const numero = md === 'editar' && !ro ? estacionTocada(g.inicio.x, g.inicio.y, ms, g.vistaInicio, r) : null;
          if (numero !== null && comenzarArrastre(numero)) {
            const n = pantallaANormalizado(actual.x, actual.y, vistaRef.current, r);
            fantasmaX.value = r.x + n.x * r.ancho;
            fantasmaY.value = r.y + n.y * r.alto;
            return;
          }
          g.modo = 'pan';
          enVistaGeneral.current = false;
        }
        if (g.modo === 'pan') {
          aplicarVista(
            limitarVista({ ...g.vistaInicio, tx: g.vistaInicio.tx + estado.dx, ty: g.vistaInicio.ty + estado.dy }, vs.ancho, vs.alto, generalActual().escala),
          );
        }
      },
      onPanResponderRelease: (evt, estado) => {
        terminar(true);
        cerrarCiclo(evt, estado);
      },
      // El sistema se llevó el gesto: no se puede seguir el ciclo, así que se cierra (y arranca la gracia si fue multitáctil).
      onPanResponderTerminate: (evt, estado) => {
        terminar(false);
        cerrarCiclo(evt, estado, true);
      },
    });
    // Los gestos leen todo lo cambiante desde refs: se crean una sola vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomBoton = (factor: number) => {
    const { visor: vs } = vivo.current;
    const v = vistaRef.current;
    zoomManual.current = true;
    enVistaGeneral.current = false;
    const { escala: minima } = generalActual();
    aplicarVista(limitarVista(zoomEnPunto(v, v.escala * factor, vs.ancho / 2, vs.alto / 2, minima), vs.ancho, vs.alto, minima));
  };

  const camara = useMemo(() => ({ tx, ty, escala }), [tx, ty, escala]);
  const transformFantasma = useDerivedValue(() => {
    const p = contenidoAPantalla(fantasmaX.value, fantasmaY.value, { tx: tx.value, ty: ty.value, escala: escala.value });
    return [{ translateX: p.x }, { translateY: p.y }];
  });
  const fantasma = arrastrando !== null ? marcadores.find((m) => m.numero === arrastrando) : undefined;

  return (
    <View style={llenar ? styles.rellenar : undefined}>
      <View
        testID="mapa-visor"
        style={llenar ? styles.visorLleno : styles.visor}
        onLayout={(e) => setVisor({ ancho: e.nativeEvent.layout.width, alto: e.nativeEvent.layout.height })}
        {...panResponder.panHandlers}
      >
        <Canvas style={styles.canvas} opaque androidWarmup>
          <Rect x={0} y={0} width={visor.ancho} height={visor.alto} color="#cfcac0" />
          <Group transform={transform}>
            {imagen && rect.ancho > 0 ? (
              <SkiaImage image={imagen} x={rect.x} y={rect.y} width={rect.ancho} height={rect.alto} fit="fill" />
            ) : null}
            {marcoVisible && rect.ancho > 0 ? (
              <Rect x={rect.x} y={rect.y} width={rect.ancho} height={rect.alto} color="#e6e1d6" />
            ) : null}
            {pathContorno ? (
              <>
                <Path path={pathContorno} color="rgba(255, 255, 255, 0.85)" style="fill" />
                <Path path={pathContorno} color="#33413a" style="stroke" strokeWidth={3} strokeJoin="round" />
              </>
            ) : null}
            {imagenCalor && rect.ancho > 0 ? (
              // Escala con el plano (dentro del grupo con zoom); sin foto, recortado al contorno dibujado.
              <Group clip={pathContorno ?? undefined}>
                <SkiaImage
                  image={imagenCalor}
                  x={rect.x}
                  y={rect.y}
                  width={rect.ancho}
                  height={rect.alto}
                  fit="fill"
                  sampling={{ filter: FilterMode.Linear, mipmap: MipmapMode.None }}
                />
              </Group>
            ) : null}
          </Group>
          {/* Marcadores fuera del grupo escalado: tamaño constante en pantalla, solo su posición sigue la cámara. */}
          {rect.ancho > 0
            ? marcadores.map((m) =>
                m.numero === arrastrando ? null : (
                  <MarcadorFijo
                    key={m.numero}
                    marcador={m}
                    cx={centroMarcador(m, rect).x}
                    cy={centroMarcador(m, rect).y}
                    seleccionado={m.numero === seleccionada}
                    anchoVisor={visor.ancho}
                    camara={camara}
                  />
                ),
              )
            : null}
          {fantasma ? (
            <Group transform={transformFantasma}>
              <Circle cx={0} cy={0} r={radioIconoParaAncho(visor.ancho) * 1.9 + GROSOR_ARO_SELECCION / 2} color="#ffd400" style="stroke" strokeWidth={GROSOR_ARO_SELECCION} />
              <Circle cx={0} cy={0} r={radioIconoParaAncho(visor.ancho)} color={colorRellenoMarcador(fantasma)} />
            </Group>
          ) : null}
        </Canvas>
      </View>
      {/* Si el plano deja libre una franja al costado, los botones van ahí en columna y no tapan ninguna estación. */}
      <View
        testID="mapa-controles"
        style={llenar ? [styles.controlesFlotantes, rect.x >= FRANJA_CONTROLES ? styles.controlesEnColumna : null, controlesALaIzquierda ? styles.controlesIzquierda : null] : styles.controles}
        pointerEvents="box-none"
      >
        {([
          { id: 'mapa-zoom-mas', etiqueta: 'Acercar el plano', icono: 'mas', texto: null, accion: () => zoomBoton(1.4), centrar: false },
          { id: 'mapa-zoom-menos', etiqueta: 'Alejar el plano', icono: 'menos', texto: null, accion: () => zoomBoton(1 / 1.4), centrar: false },
          { id: 'mapa-centrar', etiqueta: 'Centrar el plano', icono: 'centrar', texto: 'Centrar', accion: verTodo, centrar: true },
        ] satisfies readonly { id: string; etiqueta: string; icono: NombreIcono; texto: string | null; accion: () => void; centrar: boolean }[]).filter((b) => b.centrar || !controlesReducidos).map((b) => (
          <Pressable
            key={b.id}
            testID={b.id}
            accessibilityRole="button"
            accessibilityLabel={b.etiqueta}
            style={llenar ? styles.botonIcono : [styles.botonControl, b.centrar ? styles.botonCentrar : null]}
            onPress={b.accion}
          >
            {llenar || b.texto === null ? (
              <Icono nombre={b.icono} tamano={llenar ? 'md' : 'lg'} />
            ) : (
              <View style={estiloFilaIcono}>
                <Icono nombre={b.icono} />
                <Text style={styles.textoControl}>{b.texto}</Text>
              </View>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
};

/** Memoizado: un cambio en el panel de la estación no vuelve a pintar el plano (el dibujo solo depende de sus props). */
export const MapaPlanoCanvas = React.memo(MapaPlanoCanvasBase);

const styles = StyleSheet.create({
  visor: {
    height: ALTO_VISOR_MAPA,
    borderWidth: 2,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
    overflow: 'hidden',
    backgroundColor: TOKENS.bg,
  },
  rellenar: { flex: 1 },
  visorLleno: {
    flex: 1,
    borderWidth: 2,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
    overflow: 'hidden',
    backgroundColor: TOKENS.bg,
  },
  controlesFlotantes: {
    position: 'absolute',
    flexDirection: 'row',
    right: TOKENS.esp.xs,
    bottom: TOKENS.esp.xs,
    gap: 6,
  },
  controlesIzquierda: { right: undefined, left: TOKENS.esp.xs },
  controlesEnColumna: { flexDirection: 'column' },
  canvas: { flex: 1 },
  botonIcono: {
    width: TOKENS.toque,
    height: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
  },
  controles: { flexDirection: 'row', gap: TOKENS.esp.sm, marginTop: TOKENS.esp.sm },
  botonControl: {
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
  },
  botonCentrar: { flex: 1 },
  textoControl: { fontSize: TOKENS.fs.destacado, color: TOKENS.ink, ...fuente('800') },
});
