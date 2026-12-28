import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import type { Estacion } from '@gafer/contracts';
import type { EstacionConEstado, Punto } from '../model/aura';
import { dentroDelPoligono } from '../model/geometria';
import { aEspacioPlano, aPixeles, radioEnPixeles, type TamanoLienzo } from '../model/espacio-plano';
import { marcadorDe, PROPORCION_CIRCULO, RADIO_AURA_MARCADOR, RADIO_MARCADOR, verticesTriangulo } from '../model/marcador';
import './terreno-canvas.css';

const RADIO_VERTICE = 5;
/** Radio del halo irradiado, en el espacio del plano (0..1000): escala con el lienzo. */
const RADIO_IRRADIACION = 100;
const TAMANO_CUADRICULA = 32;

/**
 * El <canvas> no hereda variables CSS solo: hay que leerlas del DOM en
 * el momento de dibujar. Así la cuadrícula, el trazo y las estaciones
 * cambian solos entre modo claro/oscuro, igual que el resto de la UI.
 */
function leerPaleta(el: HTMLElement) {
  const estilo = getComputedStyle(el);
  const leer = (token: string) => estilo.getPropertyValue(token).trim();
  return {
    ink: leer('--gf-ink'),
    panelRaised: leer('--gf-panel-raised'),
    rule: leer('--gf-rule'),
    ruleStrong: leer('--gf-rule-strong'),
    verde: leer('--gf-verde'),
    amarillo: leer('--gf-amarillo'),
    naranja: leer('--gf-naranja'),
    rojo: leer('--gf-rojo'),
    info: leer('--gf-info'),
  };
}

/** Contorno del marcador: el triángulo amarillo y el círculo crema se leen sobre cualquier fondo (igual que el PDF). */
const CONTORNO_MARCADOR = '#1c1c1c';

/** Traza el triángulo del marcador de GAFER (GAF-102), con la punta hacia arriba y centrado en (x, y). */
function trazarTriangulo(ctx: CanvasRenderingContext2D, x: number, y: number, radio: number) {
  const [arriba, derecha, izquierda] = verticesTriangulo({ x, y }, radio);
  ctx.beginPath();
  ctx.moveTo(arriba.x, arriba.y);
  ctx.lineTo(derecha.x, derecha.y);
  ctx.lineTo(izquierda.x, izquierda.y);
  ctx.closePath();
}

/** Marcador de GAFER: triángulo del color del tipo de dispositivo, círculo inscrito del color del estado y el número. */
function dibujarMarcador(ctx: CanvasRenderingContext2D, estacion: Estacion, x: number, y: number) {
  const m = marcadorDe(estacion);
  trazarTriangulo(ctx, x, y, RADIO_MARCADOR);
  ctx.fillStyle = m.colorTipo;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = CONTORNO_MARCADOR;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, RADIO_MARCADOR * PROPORCION_CIRCULO, 0, Math.PI * 2);
  ctx.fillStyle = m.colorEstado;
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.fillStyle = CONTORNO_MARCADOR;
  ctx.font = `700 ${estacion.numero >= 100 ? 7 : 9}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(estacion.numero), x, y + 0.5);
}

function colorAura(paleta: ReturnType<typeof leerPaleta>, color: Estacion['colorAura']): string | null {
  switch (color) {
    case 'VERDE':
      return paleta.verde;
    case 'AMARILLO':
      return paleta.amarillo;
    case 'NARANJA':
      return paleta.naranja;
    case 'ROJO':
      return paleta.rojo;
    default:
      return null;
  }
}

/** El mismo color con alfa 0, para que el degradé no pase por tonos grises. */
function transparente(color: string): string {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  return hex ? `rgba(${parseInt(hex[1], 16)}, ${parseInt(hex[2], 16)}, ${parseInt(hex[3], 16)}, 0)` : 'transparent';
}

/**
 * Intensidad del halo irradiado según el nivel de aura — a mayor
 * severidad, mayor opacidad, para que la mancha de calor "pese" más
 * en el plano (spec §5.4: "el área entre ellas también se colorea con
 * la intensidad correspondiente").
 */
function intensidadAura(color: Estacion['colorAura']): number {
  switch (color) {
    case 'VERDE':
      return 0.16;
    case 'AMARILLO':
      return 0.22;
    case 'NARANJA':
      return 0.3;
    case 'ROJO':
      return 0.4;
    default:
      return 0;
  }
}

/** Imanta un punto a la intersección de cuadrícula más cercana. */
function imantarAGrilla(punto: Punto): Punto {
  return {
    x: Math.round(punto.x / TAMANO_CUADRICULA) * TAMANO_CUADRICULA,
    y: Math.round(punto.y / TAMANO_CUADRICULA) * TAMANO_CUADRICULA,
  };
}

interface TerrenoCanvasProps {
  puntos: Punto[];
  cerrado: boolean;
  estaciones: EstacionConEstado[];
  seleccionadaId: string | null;
  onAgregarPunto: (punto: Punto) => void;
  onCerrarTerreno: () => void;
  onDeshacerPunto: () => void;
  onReabrirTerreno: () => void;
  onLimpiarPlano: () => void;
  onColocar: (id: string, punto: Punto | null) => void;
  onSeleccionar: (id: string) => void;
  /** Mapa de una visita ya registrada: solo se consultan las estaciones. */
  soloLectura?: boolean;
  /** Estaciones que el técnico movió en la visita mirada, con su lugar anterior. */
  reubicaciones?: Array<{ id: string; desde: Punto }>;
  /** Estaciones instaladas en la visita mirada. */
  nuevas?: string[];
  /** GAF-102: capa opcional del aura (halo de cada estación y mapa de calor). */
  aura?: boolean;
}

/**
 * Lienzo de UN plano: traza su terreno punto por punto y después ubica
 * sus estaciones. Terreno y estaciones son estado del padre
 * (MapaMurinoPage) — el lienzo no guarda nada propio salvo el cursor
 * (puramente visual), porque cada plano necesita conservar su propio
 * terreno al cambiar de pestaña (spec §5.5, "hasta 20 planos por
 * proyecto").
 */
export function TerrenoCanvas({
  puntos: puntosGuardados,
  cerrado,
  estaciones,
  seleccionadaId,
  onAgregarPunto,
  onCerrarTerreno,
  onDeshacerPunto,
  onReabrirTerreno,
  onLimpiarPlano,
  onColocar,
  onSeleccionar,
  soloLectura = false,
  reubicaciones: reubicacionesGuardadas = [],
  nuevas = [],
  aura = true,
}: TerrenoCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cursor, setCursor] = useState<Punto | null>(null);

  // Posiciones guardadas en el espacio del plano (0..1000); el dibujo y los clics las pasan a píxeles del lienzo.
  const colocadasGuardadas = estaciones.filter((e): e is EstacionConEstado & { posicion: Punto } => e.posicion !== null);
  const siguienteEstacion = estaciones.find((e) => e.posicion === null) ?? null;
  const todasColocadas = colocadasGuardadas.length === estaciones.length;

  const dibujar = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const paleta = leerPaleta(canvas);
    // Lo guardado está en el espacio del plano (0..1000); se dibuja en píxeles de este lienzo.
    const lienzo: TamanoLienzo = { ancho: width, alto: height };
    const puntos = puntosGuardados.map((p) => aPixeles(p, lienzo));
    const colocadas = colocadasGuardadas.map((c) => ({ ...c, posicion: aPixeles(c.posicion, lienzo) }));
    const reubicaciones = reubicacionesGuardadas.map((r) => ({ ...r, desde: aPixeles(r.desde, lienzo) }));
    const radioIrradiacion = radioEnPixeles(RADIO_IRRADIACION, lienzo);

    // cuadrícula — apenas visible, es referencia, no protagonista. El
    // color sale de --gf-rule (ya resuelve claro/oscuro); la opacidad
    // baja es lo que la mantiene discreta en los dos modos.
    ctx.strokeStyle = paleta.rule;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1;
    for (let x = TAMANO_CUADRICULA; x < width; x += TAMANO_CUADRICULA) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = TAMANO_CUADRICULA; y < height; y += TAMANO_CUADRICULA) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (puntos.length === 0) return;

    // relleno del terreno, solo una vez cerrado
    if (cerrado) {
      ctx.beginPath();
      ctx.moveTo(puntos[0].x, puntos[0].y);
      puntos.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = paleta.verde;
      ctx.globalAlpha = 0.12;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // mapa de calor — irradiación del aura entre estaciones próximas
    // (spec §5.4). Cada estación con aura activa aporta un halo radial
    // que se desvanece con la distancia; donde dos halos se superponen
    // el color se intensifica, así el área ENTRE dos estaciones cercanas
    // también queda coloreada. Cada halo se desvanece hacia su propio
    // color transparente: mezclar hacia negro transparente, o sumar con
    // "lighter", oscurece los focos cuando se juntan varias auras. Una
    // estación sin aura (SIN_COLOR) no aporta nada. Va recortado al
    // polígono para no pintar fuera del terreno.
    if (cerrado && aura) {
      const conAura = colocadas.filter((c) => c.estacion.colorAura !== 'SIN_COLOR');
      if (conAura.length > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(puntos[0].x, puntos[0].y);
        puntos.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.closePath();
        ctx.clip();
        conAura.forEach(({ estacion, posicion }) => {
          const color = colorAura(paleta, estacion.colorAura);
          if (!color) return;
          const gradiente = ctx.createRadialGradient(posicion.x, posicion.y, 0, posicion.x, posicion.y, radioIrradiacion);
          gradiente.addColorStop(0, color);
          gradiente.addColorStop(1, transparente(color));
          ctx.globalAlpha = intensidadAura(estacion.colorAura);
          ctx.fillStyle = gradiente;
          ctx.beginPath();
          ctx.arc(posicion.x, posicion.y, radioIrradiacion, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
        ctx.restore();
      }
    }

    // trazo del terreno
    ctx.beginPath();
    ctx.moveTo(puntos[0].x, puntos[0].y);
    puntos.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    if (cerrado) {
      ctx.closePath();
    } else if (cursor) {
      // línea de goma hasta el cursor — muestra el próximo tramo antes de fijarlo
      ctx.lineTo(cursor.x, cursor.y);
    }
    ctx.strokeStyle = paleta.ink;
    ctx.lineWidth = 2;
    ctx.setLineDash(cerrado ? [] : [6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // vértices del terreno
    puntos.forEach((p, i) => {
      const esPrimero = i === 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, esPrimero && !cerrado ? RADIO_VERTICE + 2 : RADIO_VERTICE, 0, Math.PI * 2);
      ctx.fillStyle = cerrado ? paleta.verde : esPrimero ? paleta.naranja : paleta.ink;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = paleta.panelRaised;
      ctx.stroke();
    });

    // reubicaciones de la visita: contorno punteado donde estaba y flecha hasta donde quedó
    reubicaciones.forEach(({ id, desde }) => {
      const destino = colocadas.find((c) => c.estacion.id === id);
      if (!destino) return;
      const { x, y } = destino.posicion;
      const angulo = Math.atan2(y - desde.y, x - desde.x);
      const fin = {
        x: x - Math.cos(angulo) * (RADIO_AURA_MARCADOR + 2),
        y: y - Math.sin(angulo) * (RADIO_AURA_MARCADOR + 2),
      };
      ctx.strokeStyle = paleta.info;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      trazarTriangulo(ctx, desde.x, desde.y, RADIO_MARCADOR);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(desde.x + Math.cos(angulo) * RADIO_MARCADOR, desde.y + Math.sin(angulo) * RADIO_MARCADOR);
      ctx.lineTo(fin.x, fin.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(fin.x, fin.y);
      ctx.lineTo(fin.x - Math.cos(angulo - 0.45) * 8, fin.y - Math.sin(angulo - 0.45) * 8);
      ctx.lineTo(fin.x - Math.cos(angulo + 0.45) * 8, fin.y - Math.sin(angulo + 0.45) * 8);
      ctx.closePath();
      ctx.fillStyle = paleta.info;
      ctx.fill();
    });

    // estaciones colocadas — halo individual del aura si está activada (spec §5.2) + marcador de GAFER (GAF-102)
    colocadas.forEach(({ estacion, posicion }) => {
      const { x, y } = posicion;
      const colorDeAura = aura ? colorAura(paleta, estacion.colorAura) : null;
      if (colorDeAura) {
        ctx.beginPath();
        ctx.arc(x, y, RADIO_AURA_MARCADOR, 0, Math.PI * 2);
        ctx.fillStyle = colorDeAura;
        ctx.globalAlpha = 0.28;
        ctx.shadowColor = colorDeAura;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
      }

      dibujarMarcador(ctx, estacion, x, y);

      if (nuevas.includes(estacion.id)) {
        ctx.beginPath();
        ctx.arc(x, y, RADIO_AURA_MARCADOR + 3, 0, Math.PI * 2);
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = paleta.info;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (estacion.id === seleccionadaId) {
        ctx.beginPath();
        ctx.arc(x, y, RADIO_MARCADOR + 4, 0, Math.PI * 2);
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = paleta.ink;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    // fantasma de la próxima estación a colocar, siguiendo el cursor
    if (cerrado && !todasColocadas && siguienteEstacion && cursor && dentroDelPoligono(cursor, puntos)) {
      trazarTriangulo(ctx, cursor.x, cursor.y, RADIO_MARCADOR);
      ctx.fillStyle = paleta.ink;
      ctx.globalAlpha = 0.08;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = paleta.ruleStrong;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [puntosGuardados, cerrado, cursor, colocadasGuardadas, todasColocadas, siguienteEstacion, seleccionadaId, reubicacionesGuardadas, nuevas, aura]);

  useEffect(() => {
    dibujar();
    const onCambio = () => dibujar();
    window.addEventListener('resize', onCambio);
    // El inspector y el contorno plegable cambian el tamaño sin redimensionar la ventana.
    const canvas = canvasRef.current;
    const tamano = canvas && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onCambio) : null;
    if (canvas) tamano?.observe(canvas);
    const mediaOscuro = window.matchMedia('(prefers-color-scheme: dark)');
    mediaOscuro.addEventListener('change', onCambio);
    // El botón de tema cambia data-theme en <html> sin tocar la preferencia del sistema.
    const observador = new MutationObserver(onCambio);
    observador.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => {
      window.removeEventListener('resize', onCambio);
      mediaOscuro.removeEventListener('change', onCambio);
      tamano?.disconnect();
      observador.disconnect();
    };
  }, [dibujar]);

  function posicionDesdeEvento(e: ReactPointerEvent<HTMLCanvasElement>): Punto {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function lienzoDe(e: ReactPointerEvent<HTMLCanvasElement>): TamanoLienzo {
    const rect = e.currentTarget.getBoundingClientRect();
    return { ancho: rect.width, alto: rect.height };
  }

  function manejarClic(e: ReactPointerEvent<HTMLCanvasElement>) {
    const punto = posicionDesdeEvento(e);
    const lienzo = lienzoDe(e);
    const puntos = puntosGuardados.map((p) => aPixeles(p, lienzo));
    const colocadas = colocadasGuardadas.map((c) => ({ ...c, posicion: aPixeles(c.posicion, lienzo) }));

    // modo estaciones — el terreno ya está cerrado
    if (cerrado) {
      // Un clic sobre una estación ya colocada la selecciona para ver su
      // historial (§5.6); las estaciones son fijas, no se reubican.
      const tocada = colocadas.find((e2) => Math.hypot(punto.x - e2.posicion.x, punto.y - e2.posicion.y) <= RADIO_AURA_MARCADOR);
      if (tocada) {
        onSeleccionar(tocada.estacion.id);
        return;
      }
      if (soloLectura) return;

      // si no tocó ninguna existente, coloca la próxima en la lista.
      // Las estaciones NO se imantan: una trampa va donde hay actividad
      // real, no donde caiga la cuadrícula.
      if (!siguienteEstacion) return;
      if (!dentroDelPoligono(punto, puntos)) return;
      onColocar(siguienteEstacion.estacion.id, aEspacioPlano(punto, lienzo));
      return;
    }

    if (soloLectura) return;

    // modo trazar terreno — cada vértice se imanta a la grilla, para un
    // trazo prolijo tipo plano técnico en vez de a mano alzada.
    if (puntos.length >= 3) {
      // la cercanía al primer punto se mide sobre el clic crudo, no el
      // imantado: si se compararan dos puntos ya imantados, un clic que
      // cae justo al borde entre dos celdas puede saltar a la vecina y
      // nunca "tocar" al primero — con esto, medio cuadro de tolerancia
      // alrededor del primer vértice siempre cierra.
      const primero = puntos[0];
      const distancia = Math.hypot(punto.x - primero.x, punto.y - primero.y);
      if (distancia <= TAMANO_CUADRICULA / 2) {
        onCerrarTerreno();
        setCursor(null);
        return;
      }
    }
    onAgregarPunto(aEspacioPlano(imantarAGrilla(punto), lienzo));
  }

  function manejarMovimiento(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (soloLectura) return;
    const punto = posicionDesdeEvento(e);
    setCursor(cerrado ? punto : imantarAGrilla(punto));
  }

  function deshacer() {
    if (colocadasGuardadas.length > 0) {
      onColocar(colocadasGuardadas[colocadasGuardadas.length - 1].estacion.id, null);
      return;
    }
    if (cerrado) {
      onReabrirTerreno();
      return;
    }
    onDeshacerPunto();
  }

  const etiquetaDeshacer = colocadasGuardadas.length > 0 ? 'Deshacer estación' : cerrado ? 'Reabrir terreno' : 'Deshacer punto';

  return (
    <div className="terreno-canvas">
      <div className="terreno-canvas__stage">
        <canvas
          ref={canvasRef}
          className={soloLectura ? 'terreno-canvas__lienzo terreno-canvas__lienzo--lectura' : 'terreno-canvas__lienzo'}
          onPointerDown={manejarClic}
          onPointerMove={manejarMovimiento}
          onPointerLeave={() => setCursor(null)}
        />
        {puntosGuardados.length === 0 ? (
          <p className="terreno-canvas__vacio">
            {soloLectura ? 'Este plano no tiene contorno registrado' : 'Haga clic en el lienzo para marcar el primer punto del terreno'}
          </p>
        ) : null}
        {!soloLectura && cerrado && !todasColocadas ? (
          <div className="terreno-canvas__aviso" aria-hidden="true">
            Estación N.° {siguienteEstacion?.estacion.numero}: haga clic dentro del terreno para ubicarla, o en una estación ya ubicada para
            ver su historial
          </div>
        ) : null}
        {soloLectura ? null : todasColocadas && estaciones.length > 0 && !seleccionadaId ? (
          <div className="terreno-canvas__sello" aria-hidden="true">
            {estaciones.length}/{estaciones.length} ESTACIONES UBICADAS
          </div>
        ) : cerrado && !seleccionadaId ? (
          <div className="terreno-canvas__sello" aria-hidden="true">
            TERRENO DEFINIDO
          </div>
        ) : null}
      </div>

      {soloLectura ? null : (
        <div className="terreno-canvas__barra">
          <span className="terreno-canvas__conteo tabular">
            {puntosGuardados.length} {puntosGuardados.length === 1 ? 'punto' : 'puntos'}
            {cerrado
              ? ` · cerrado${estaciones.length > 0 ? ` · ${colocadasGuardadas.length}/${estaciones.length} estaciones` : ''}`
              : puntosGuardados.length >= 3
                ? ' · haga clic en el primer punto para cerrar'
                : ''}
          </span>
          <div className="terreno-canvas__botones">
            <Button type="button" variant="secondary" onClick={deshacer} disabled={puntosGuardados.length === 0 && colocadasGuardadas.length === 0}>
              {etiquetaDeshacer}
            </Button>
            <Button type="button" variant="secondary" onClick={onLimpiarPlano} disabled={puntosGuardados.length === 0}>
              Limpiar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
