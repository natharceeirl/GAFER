import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';
import { Canvas, Circle, Group, Image as SkiaImage, Picture, Rect, useImage } from '@shopify/react-native-skia';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import type { MarcadorMapa } from '../../model/mapa-estaciones';
import {
  ajustarImagen,
  estacionTocada,
  limitarVista,
  pantallaANormalizado,
  tocaImagen,
  VISTA_INICIAL,
  zoomEnPunto,
  type PuntoNormalizado,
  type VistaMapa,
} from '../../model/mapa-geometria';
import { COLOR_ICONO, crearPictureMarcadores, RADIO_ICONO } from './mapa-dibujo';

type Temporizador = number;

export const ALTO_VISOR_MAPA = 380;
const UMBRAL_MOVIMIENTO_PT = 8;
const RETARDO_LARGA_PULSACION_MS = 450;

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
}

type TocaLike = { locationX?: number; locationY?: number };
const toquesDe = (evt: unknown): TocaLike[] => ((evt as { nativeEvent?: { touches?: TocaLike[] } })?.nativeEvent?.touches ?? []) as TocaLike[];
const puntoDe = (t: TocaLike | undefined) => ({ x: t?.locationX ?? 0, y: t?.locationY ?? 0 });

/**
 * Plano sobre la foto: Skia dibuja la imagen y las estaciones; pan y zoom son valores compartidos de reanimated
 * (sin re-render de React por cuadro). Toques, pellizco y arrastre se resuelven con `PanResponder` y la geometría
 * normalizada de `mapa-geometria` (posiciones 0..1 respecto a la imagen, sin importar zoom ni pantalla).
 */
export const MapaPlanoCanvas: React.FC<MapaPlanoCanvasProps> = ({
  imagenUri,
  marcadores,
  seleccionada,
  soloLectura,
  onTocarEstacion,
  onTocarVacio,
  onMoverEstacion,
}) => {
  const [visor, setVisor] = useState({ ancho: 0, alto: ALTO_VISOR_MAPA });
  const [arrastrando, setArrastrando] = useState<number | null>(null);
  const imagen = useImage(imagenUri);
  const imgAncho = imagen ? imagen.width() : 0;
  const imgAlto = imagen ? imagen.height() : 0;
  const rect = useMemo(() => ajustarImagen(visor.ancho, visor.alto, imgAncho, imgAlto), [visor, imgAncho, imgAlto]);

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
  const fantasmaRectX = useDerivedValue(() => fantasmaX.value - RADIO_ICONO);
  const fantasmaRectY = useDerivedValue(() => fantasmaY.value - RADIO_ICONO);

  // La vista vigente vive también en un ref: los gestos la leen sin tocar valores compartidos durante el render.
  const vistaRef = useRef<VistaMapa>(VISTA_INICIAL);
  const aplicarVista = (v: VistaMapa) => {
    vistaRef.current = v;
    tx.value = v.tx;
    ty.value = v.ty;
    escala.value = v.escala;
  };

  const picture = useMemo(
    () => (rect.ancho > 0 ? crearPictureMarcadores(marcadores, rect, seleccionada, arrastrando, visor.ancho, visor.alto) : null),
    [marcadores, rect, seleccionada, arrastrando, visor],
  );

  const vivo = useRef({ marcadores, rect, visor, soloLectura, onTocarEstacion, onTocarVacio, onMoverEstacion });
  vivo.current = { marcadores, rect, visor, soloLectura, onTocarEstacion, onTocarVacio, onMoverEstacion };

  const gesto = useRef<EstadoGesto>({
    modo: 'ninguno',
    inicio: { x: 0, y: 0 },
    vistaInicio: VISTA_INICIAL,
    distInicial: 0,
    escalaInicial: 1,
    numeroArrastre: null,
    ultimo: { x: 0, y: 0 },
    movido: false,
  });
  const temporizador = useRef<Temporizador | null>(null);
  const limpiarTemporizador = () => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
  };
  useEffect(() => limpiarTemporizador, []);

  const panResponder = useMemo(() => {
    const iniciarArrastre = () => {
      const g = gesto.current;
      const { marcadores: ms, rect: r, soloLectura: ro } = vivo.current;
      if (ro || g.movido || g.modo !== 'ninguno') return;
      const numero = estacionTocada(g.inicio.x, g.inicio.y, ms, vistaRef.current, r);
      if (numero === null) return;
      g.modo = 'arrastre';
      g.numeroArrastre = numero;
      const m = ms.find((x) => x.numero === numero)!;
      fantasmaX.value = r.x + m.posicion.x * r.ancho;
      fantasmaY.value = r.y + m.posicion.y * r.alto;
      setArrastrando(numero);
    };

    const terminar = (confirmar: boolean) => {
      limpiarTemporizador();
      const g = gesto.current;
      const v = vistaRef.current;
      const { rect: r, marcadores: ms, onTocarEstacion: tocar, onTocarVacio: vacio, onMoverEstacion: mover, soloLectura: ro } = vivo.current;
      if (confirmar) {
        if (g.modo === 'arrastre' && g.numeroArrastre !== null) {
          mover(g.numeroArrastre, pantallaANormalizado(g.ultimo.x, g.ultimo.y, v, r));
        } else if (g.modo === 'ninguno' && !g.movido) {
          const numero = estacionTocada(g.inicio.x, g.inicio.y, ms, v, r);
          if (numero !== null) tocar(numero);
          else if (!ro && tocaImagen(g.inicio.x, g.inicio.y, v, r)) vacio(pantallaANormalizado(g.inicio.x, g.inicio.y, v, r));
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
      onPanResponderGrant: (evt) => {
        const g = gesto.current;
        const p = puntoDe(toquesDe(evt)[0]);
        g.modo = 'ninguno';
        g.inicio = p;
        g.ultimo = p;
        g.vistaInicio = vistaRef.current;
        g.movido = false;
        g.numeroArrastre = null;
        g.distInicial = 0;
        limpiarTemporizador();
        temporizador.current = setTimeout(iniciarArrastre, RETARDO_LARGA_PULSACION_MS);
      },
      onPanResponderMove: (evt, estado) => {
        const g = gesto.current;
        const toques = toquesDe(evt);
        const { rect: r, visor: vs } = vivo.current;
        if (toques.length >= 2 && g.modo !== 'arrastre') {
          limpiarTemporizador();
          const a = puntoDe(toques[0]);
          const b = puntoDe(toques[1]);
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (g.modo !== 'pinch' || g.distInicial === 0) {
            g.modo = 'pinch';
            g.distInicial = dist || 1;
            g.escalaInicial = vistaRef.current.escala;
            g.vistaInicio = vistaRef.current;
          }
          g.movido = true;
          const foco = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          aplicarVista(limitarVista(zoomEnPunto(g.vistaInicio, g.escalaInicial * (dist / g.distInicial), foco.x, foco.y), vs.ancho, vs.alto));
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
          g.modo = 'pan';
        }
        if (g.modo === 'pan') {
          aplicarVista(
            limitarVista({ ...g.vistaInicio, tx: g.vistaInicio.tx + estado.dx, ty: g.vistaInicio.ty + estado.dy }, vs.ancho, vs.alto),
          );
        }
      },
      onPanResponderRelease: () => terminar(true),
      onPanResponderTerminate: () => terminar(false),
    });
    // Los gestos leen todo lo cambiante desde refs: se crean una sola vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomBoton = (factor: number) => {
    const { visor: vs } = vivo.current;
    const v = vistaRef.current;
    aplicarVista(limitarVista(zoomEnPunto(v, v.escala * factor, vs.ancho / 2, vs.alto / 2), vs.ancho, vs.alto));
  };

  const fantasma = arrastrando !== null ? marcadores.find((m) => m.numero === arrastrando) : undefined;

  return (
    <View>
      <View
        testID="mapa-visor"
        style={styles.visor}
        onLayout={(e) => setVisor({ ancho: e.nativeEvent.layout.width, alto: e.nativeEvent.layout.height })}
        {...panResponder.panHandlers}
      >
        <Canvas style={styles.canvas} opaque androidWarmup>
          <Rect x={0} y={0} width={visor.ancho} height={visor.alto} color="#cfcac0" />
          <Group transform={transform}>
            {imagen && rect.ancho > 0 ? (
              <SkiaImage image={imagen} x={rect.x} y={rect.y} width={rect.ancho} height={rect.alto} fit="fill" />
            ) : null}
            {picture ? <Picture picture={picture} /> : null}
            {fantasma && fantasma.tipoEstacion === 'CEBO_RATICIDA' ? (
              <Group>
                <Circle cx={fantasmaX} cy={fantasmaY} r={RADIO_ICONO + 8} color="rgba(255, 212, 0, 0.55)" />
                <Circle cx={fantasmaX} cy={fantasmaY} r={RADIO_ICONO} color={COLOR_ICONO[fantasma.colorIcono]} />
              </Group>
            ) : null}
            {fantasma && fantasma.tipoEstacion !== 'CEBO_RATICIDA' ? (
              <Group>
                <Circle cx={fantasmaX} cy={fantasmaY} r={RADIO_ICONO + 8} color="rgba(255, 212, 0, 0.55)" />
                <Rect
                  x={fantasmaRectX}
                  y={fantasmaRectY}
                  width={2 * RADIO_ICONO}
                  height={2 * RADIO_ICONO}
                  color={COLOR_ICONO[fantasma.colorIcono]}
                />
              </Group>
            ) : null}
          </Group>
        </Canvas>
      </View>
      <View style={styles.controles}>
        <Pressable
          testID="mapa-zoom-mas"
          accessibilityRole="button"
          accessibilityLabel="Acercar el plano"
          style={styles.botonControl}
          onPress={() => zoomBoton(1.4)}
        >
          <Text style={styles.textoControl}>＋</Text>
        </Pressable>
        <Pressable
          testID="mapa-zoom-menos"
          accessibilityRole="button"
          accessibilityLabel="Alejar el plano"
          style={styles.botonControl}
          onPress={() => zoomBoton(1 / 1.4)}
        >
          <Text style={styles.textoControl}>－</Text>
        </Pressable>
        <Pressable
          testID="mapa-centrar"
          accessibilityRole="button"
          accessibilityLabel="Centrar el plano"
          style={[styles.botonControl, styles.botonCentrar]}
          onPress={() => aplicarVista(VISTA_INICIAL)}
        >
          <Text style={styles.textoControl}>Centrar</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  visor: {
    height: ALTO_VISOR_MAPA,
    borderWidth: 2,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
    overflow: 'hidden',
    backgroundColor: TOKENS.bg,
  },
  canvas: { flex: 1 },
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
