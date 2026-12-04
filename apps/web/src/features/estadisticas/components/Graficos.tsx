import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { numero, porcentaje } from '../model/formato';
import './graficos.css';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

/** "2026-09" → "set"; en enero agrega el año para que el cambio de año se lea. */
export function etiquetaMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return m === 1 ? `ene ${String(a).slice(2)}` : MESES[m - 1];
}

/** Máximo "redondo" del eje (1, 2, 2.5, 5 × 10ⁿ) para que los ticks sean legibles. */
export function escalaMax(valor: number): number {
  if (valor <= 0) return 1;
  const magnitud = 10 ** Math.floor(Math.log10(valor));
  return ([1, 2, 2.5, 5, 10].map((p) => p * magnitud).find((c) => c >= valor) ?? 10 * magnitud);
}

const fmt = numero;

interface TarjetaProps {
  titulo: string;
  ayuda?: string;
  filtros?: ReactNode;
  ancho?: 'completo';
  children: ReactNode;
}

/** Contenedor de cada estadística: título, filtros propios (§11, "filtros interactivos") y contenido. */
export function Tarjeta({ titulo, ayuda, filtros, ancho, children }: TarjetaProps) {
  return (
    <section className={ancho === 'completo' ? 'graf-tarjeta graf-tarjeta--completo' : 'graf-tarjeta'}>
      <header className="graf-tarjeta__cabecera">
        <div>
          <h3>{titulo}</h3>
          {ayuda ? <p>{ayuda}</p> : null}
        </div>
        {filtros ? <div className="graf-filtros">{filtros}</div> : null}
      </header>
      {children}
    </section>
  );
}

interface FiltroProps {
  id: string;
  etiqueta: string;
  valor: string;
  opciones: Array<{ valor: string; texto: string }>;
  onCambiar: (valor: string) => void;
}

export function Filtro({ id, etiqueta, valor, opciones, onCambiar }: FiltroProps) {
  return (
    <label className="graf-filtro" htmlFor={id}>
      <span>{etiqueta}</span>
      <select id={id} value={valor} onChange={(e) => onCambiar(e.target.value)}>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Ancho de referencia del SVG mientras no se mide (y en pruebas, donde no hay ResizeObserver). */
const ANCHO_BASE = 640;
const H = 240;
const IZQ = 40;
const DER = 12;
const ARR = 20;
const ABA = 30;

/**
 * Ancho real del contenedor en px: el SVG se dibuja a ese ancho para que los rótulos midan siempre lo mismo
 * (con un viewBox fijo se agrandaban en pantallas anchas y se volvían ilegibles en el teléfono).
 */
function useAnchoGrafico(): [RefObject<HTMLElement>, number] {
  const ref = useRef<HTMLElement>(null);
  const [ancho, setAncho] = useState(ANCHO_BASE);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const medir = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setAncho(Math.max(260, w));
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);
  return [ref, ancho];
}

/**
 * Líneas de la grilla con valores redondos: cuartos cuando el máximo empieza en 1 o 2 (20 → 5, 10, 15), si no mitades
 * enteras, y si tampoco, solo 0 y el máximo.
 */
export function ticksDelEje(max: number): number[] {
  const inicial = max / 10 ** Math.floor(Math.log10(max));
  const enteros = (n: number) => Number.isInteger(max / n);
  const partes = (inicial === 1 || inicial === 2) && enteros(4) ? 4 : enteros(2) ? 2 : 1;
  return Array.from({ length: partes + 1 }, (_, i) => (max * i) / partes);
}

function Eje({ max, ancho, children }: { max: number; ancho: number; children: ReactNode }) {
  const alto = H - ARR - ABA;
  const y = (v: number) => ARR + alto - (v / max) * alto;
  const ticks = ticksDelEje(max);
  return (
    <>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={IZQ} x2={ancho - DER} y1={y(t)} y2={y(t)} className="graf-grilla" />
          <text x={IZQ - 8} y={y(t)} className="graf-tick" textAnchor="end" dominantBaseline="middle">
            {fmt(t)}
          </text>
        </g>
      ))}
      <line x1={IZQ} x2={ancho - DER} y1={H - ABA} y2={H - ABA} className="graf-eje" />
      {children}
    </>
  );
}

interface BarrasAgrupadasProps {
  datos: Array<{ mes: string; programados: number; ejecutados: number }>;
  descripcion: string;
}

/** Programados (hueco, punteado) vs. ejecutados (sólido) por mes (§10.1, barras agrupadas). */
export function BarrasAgrupadas({ datos, descripcion }: BarrasAgrupadasProps) {
  const [ref, W] = useAnchoGrafico();
  const max = escalaMax(Math.max(1, ...datos.map((d) => d.programados)));
  const alto = H - ARR - ABA;
  const y = (v: number) => ARR + alto - (v / max) * alto;
  const grupo = (W - IZQ - DER) / Math.max(1, datos.length);
  const barra = Math.max(6, Math.min(28, grupo * 0.3));
  return (
    <figure className="graf" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={descripcion}>
        <Eje max={max} ancho={W}>
          {datos.map((d, i) => {
            const cx = IZQ + grupo * i + grupo / 2;
            const detalle = `${etiquetaMes(d.mes)}: ${fmt(d.ejecutados)} ejecutados de ${fmt(d.programados)} programados`;
            return (
              <g key={d.mes} className="graf-grupo">
                <title>{detalle}</title>
                <rect x={cx - barra - 2} y={y(d.programados)} width={barra} height={H - ABA - y(d.programados)} className="graf-barra graf-barra--hueca" />
                <rect x={cx + 2} y={y(d.ejecutados)} width={barra} height={H - ABA - y(d.ejecutados)} className="graf-barra graf-barra--marca" />
                <text x={cx + 2 + barra / 2} y={y(d.ejecutados) - 6} className="graf-valor" textAnchor="middle">
                  {fmt(d.ejecutados)}
                </text>
                <text x={cx} y={H - ABA + 18} className="graf-tick" textAnchor="middle">
                  {etiquetaMes(d.mes)}
                </text>
              </g>
            );
          })}
        </Eje>
      </svg>
      <figcaption className="graf-leyenda">
        <span>
          <i className="graf-muestra graf-muestra--marca" /> Ejecutados
        </span>
        <span>
          <i className="graf-muestra graf-muestra--hueca" /> Programados
        </span>
      </figcaption>
    </figure>
  );
}

/** Colores de las series y porciones (clases `graf-serie--*`). */
export type TonoSerie = 'verde' | 'naranja' | 'amarillo' | 'rojo' | 'marca' | 'info' | 'hueca';

export interface Serie {
  nombre: string;
  tono: TonoSerie;
}

interface BarrasSeriesProps {
  /** Un grupo de barras por elemento; `valores` va en el orden de `series`. */
  grupos: Array<{ clave: string; etiqueta: string; valores: number[] }>;
  series: Serie[];
  descripcion: string;
  /** Unidad que se agrega al valor en el detalle de cada barra (por ejemplo, " g"). */
  unidad?: string;
}

/** Barras agrupadas con varias series por grupo (GAF-106: inspecciones y meses de las planillas DRT). */
export function BarrasSeries({ grupos, series, descripcion, unidad = '' }: BarrasSeriesProps) {
  const [ref, W] = useAnchoGrafico();
  const max = escalaMax(Math.max(1, ...grupos.flatMap((g) => g.valores)));
  const alto = H - ARR - ABA;
  const y = (v: number) => ARR + alto - (v / max) * alto;
  const ancho = (W - IZQ - DER) / Math.max(1, grupos.length);
  const barra = Math.min(22, (ancho * 0.8) / series.length);
  return (
    <figure className="graf" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={descripcion}>
        <Eje max={max} ancho={W}>
          {grupos.map((g, i) => {
            const inicio = IZQ + ancho * i + (ancho - barra * series.length) / 2;
            return (
              <g key={g.clave} className="graf-grupo">
                {series.map((s, j) => (
                  <rect
                    key={s.nombre}
                    x={inicio + barra * j}
                    y={y(g.valores[j] ?? 0)}
                    width={Math.max(1, barra - 2)}
                    height={H - ABA - y(g.valores[j] ?? 0)}
                    className={`graf-barra graf-serie--${s.tono}`}
                  >
                    <title>{`${g.etiqueta} · ${s.nombre}: ${fmt(g.valores[j] ?? 0)}${unidad}`}</title>
                  </rect>
                ))}
                <text x={IZQ + ancho * i + ancho / 2} y={H - ABA + 18} className="graf-tick" textAnchor="middle">
                  {g.etiqueta}
                </text>
              </g>
            );
          })}
        </Eje>
      </svg>
      <figcaption className="graf-leyenda">
        {series.map((s) => (
          <span key={s.nombre}>
            <i className={`graf-muestra graf-serie--${s.tono}`} /> {s.nombre}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

interface TortaProps {
  porciones: Array<Serie & { valor: number }>;
  descripcion: string;
  vacio: string;
}

/** Punto del borde del círculo en la fracción `f` de la vuelta, empezando arriba y en sentido horario. */
function puntoEnCirculo(f: number, r: number, c: number): [number, number] {
  const angulo = 2 * Math.PI * f - Math.PI / 2;
  return [c + r * Math.cos(angulo), c + r * Math.sin(angulo)];
}

/** Gráfico de torta con la leyenda de cada porción: valor y porcentaje (GAF-106: situación actual). */
export function Torta({ porciones, descripcion, vacio }: TortaProps) {
  const total = porciones.reduce((s, p) => s + p.valor, 0);
  if (total === 0) return <p className="graf-vacio">{vacio}</p>;
  const lado = 200;
  const c = lado / 2;
  const r = c - 4;
  let acumulado = 0;
  return (
    <figure className="graf graf-torta">
      <svg viewBox={`0 0 ${lado} ${lado}`} role="img" aria-label={descripcion}>
        {porciones
          .filter((p) => p.valor > 0)
          .map((p) => {
            const desde = acumulado / total;
            acumulado += p.valor;
            const hasta = acumulado / total;
            const clase = `graf-porcion graf-serie--${p.tono}`;
            if (hasta - desde >= 1)
              return (
                <circle key={p.nombre} cx={c} cy={c} r={r} className={clase}>
                  <title>{`${p.nombre}: ${fmt(p.valor)} (100 %)`}</title>
                </circle>
              );
            const [x1, y1] = puntoEnCirculo(desde, r, c);
            const [x2, y2] = puntoEnCirculo(hasta, r, c);
            const arcoLargo = hasta - desde > 0.5 ? 1 : 0;
            return (
              <path key={p.nombre} d={`M ${c} ${c} L ${x1} ${y1} A ${r} ${r} 0 ${arcoLargo} 1 ${x2} ${y2} Z`} className={clase}>
                <title>{`${p.nombre}: ${fmt(p.valor)} (${porcentaje(p.valor, total)})`}</title>
              </path>
            );
          })}
      </svg>
      <figcaption>
        <ul className="graf-torta__leyenda">
          {porciones.map((p) => (
            <li key={p.nombre}>
              <i className={`graf-muestra graf-serie--${p.tono}`} />
              <span>{p.nombre}</span>
              <b className="tabular">
                {fmt(p.valor)} ({porcentaje(p.valor, total)})
              </b>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

interface BarrasHorizontalesProps {
  datos: Array<{ etiqueta: string; detalle?: string; valor: number }>;
  vacio: string;
}

/** Barras horizontales con el valor rotulado (§10.1: servicios por tipo y por técnico). */
export function BarrasHorizontales({ datos, vacio }: BarrasHorizontalesProps) {
  if (datos.length === 0) return <p className="graf-vacio">{vacio}</p>;
  // Con todos los valores en cero las barras quedan vacías (sin dividir entre cero).
  const max = Math.max(1, ...datos.map((d) => d.valor));
  return (
    <ul className="graf-hbarras">
      {datos.map((d) => (
        <li key={d.etiqueta}>
          <span className="graf-hbarras__etiqueta">
            <span className="graf-hbarras__nombre" title={d.etiqueta}>
              {d.etiqueta}
            </span>
            {d.detalle ? <small>{d.detalle}</small> : null}
          </span>
          <span className="graf-hbarras__pista">
            <span className="graf-hbarras__barra" style={{ width: `${(d.valor / max) * 100}%` }} title={`${d.etiqueta}: ${fmt(d.valor)}`} />
          </span>
          <span className="graf-hbarras__valor tabular">{fmt(d.valor)}</span>
        </li>
      ))}
    </ul>
  );
}
