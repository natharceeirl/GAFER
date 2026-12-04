import { useState } from 'react';
import type { ConteoEstacionesDrt, EstadisticasDrtResponse } from '@gafer/contracts';
import { useEstadisticasDrt, useSedesDeCliente } from '../api/use-estadisticas';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { MENSAJE_PERIODO_INVALIDO, periodoValido, type Periodo } from '../model/periodo';
import { periodosMensuales } from '../model/estadisticas';
import { numero } from '../model/formato';
import { FiltroPeriodo } from './FiltroPeriodo';
import { BarrasHorizontales, BarrasSeries, etiquetaMes, Filtro, Tarjeta, Torta, type Serie } from './Graficos';

interface Props {
  hoy: string;
}

const TODOS = '';
/** Los gráficos mensuales necesitan varios meses: por defecto, los últimos 6 hasta hoy. */
const MESES_POR_DEFECTO = 6;

/** Estados de la planilla DRT, en el orden y color de los gráficos de GAFER. */
const ESTADOS: Array<Serie & { clave: keyof Omit<ConteoEstacionesDrt, 'puntosControl'> }> = [
  { clave: 'sinMovimiento', nombre: 'Sin movimiento', tono: 'verde' },
  { clave: 'conConsumo', nombre: 'Con consumo', tono: 'naranja' },
  { clave: 'sinAcceso', nombre: 'Sin acceso', tono: 'amarillo' },
  { clave: 'extraviadas', nombre: 'Extraviadas', tono: 'rojo' },
];

const SERIES_CEBO: Serie[] = [
  { nombre: 'Colocado', tono: 'hueca' },
  { nombre: 'Consumido', tono: 'marca' },
  { nombre: 'Repuesto', tono: 'info' },
];

function periodoPorDefecto(hoy: string): Periodo {
  return { desde: periodosMensuales(hoy, MESES_POR_DEFECTO)[0].desde, hasta: hoy };
}

/** "2026-11-12" → "12/11". */
function diaMes(fecha: string): string {
  return `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
}

const gramos = (n: number) => `${numero(n)} g`;

function Graficos({ datos }: { datos: EstadisticasDrtResponse }) {
  const { situacionActual: actual } = datos;
  const totalConsumido = datos.consumoMensualCebo.reduce((s, m) => s + m.ceboConsumidoGramos, 0);
  return (
    <div className="dash-graficos">
      <Tarjeta
        titulo="Situación actual"
        ayuda={`Última inspección de cada sede (${numero(actual.inspecciones)}) · ${numero(actual.puntosControl)} puntos de control`}
      >
        <Torta
          porciones={ESTADOS.map((e) => ({ nombre: e.nombre, tono: e.tono, valor: actual[e.clave] }))}
          descripcion={`Torta de la situación actual: ${ESTADOS.map((e) => `${e.nombre} ${actual[e.clave]}`).join(', ')}`}
          vacio="Las inspecciones no registran estaciones en la planilla."
        />
        {actual.trampasActivadas !== null ? <p className="graf-nota">Trampas activadas: {numero(actual.trampasActivadas)}</p> : null}
      </Tarjeta>

      <Tarjeta titulo="Últimas 5 inspecciones" ayuda="Estaciones por estado en cada inspección, de la más antigua a la más reciente">
        <BarrasSeries
          grupos={datos.ultimasInspecciones.map((i) => ({
            clave: i.inspeccionId,
            etiqueta: diaMes(i.fecha),
            valores: ESTADOS.map((e) => i[e.clave]),
          }))}
          series={ESTADOS}
          descripcion="Barras por inspección: estaciones sin movimiento, con consumo, sin acceso y extraviadas"
        />
      </Tarjeta>

      <Tarjeta titulo="Resumen mensual" ayuda="Estaciones por estado sumadas en las inspecciones de cada mes" ancho="completo">
        <BarrasSeries
          grupos={datos.resumenMensual.map((m) => ({ clave: m.mes, etiqueta: etiquetaMes(m.mes), valores: ESTADOS.map((e) => m[e.clave]) }))}
          series={ESTADOS}
          descripcion="Barras por mes: estaciones sin movimiento, con consumo, sin acceso y extraviadas"
        />
      </Tarjeta>

      <Tarjeta titulo="Consumo mensual de cebo" ayuda={`Gramos por mes · Total consumido en el período: ${gramos(totalConsumido)}`}>
        <BarrasSeries
          grupos={datos.consumoMensualCebo.map((m) => ({
            clave: m.mes,
            etiqueta: etiquetaMes(m.mes),
            valores: [m.ceboColocadoGramos, m.ceboConsumidoGramos, m.ceboRepuestoGramos],
          }))}
          series={SERIES_CEBO}
          unidad=" g"
          descripcion="Barras por mes: gramos de cebo colocado, consumido y repuesto"
        />
      </Tarjeta>

      <Tarjeta titulo="Estaciones por área" ayuda="Estaciones con consumo en cada área (plano del Mapa Murino) durante el período">
        <BarrasHorizontales
          datos={datos.porArea.map((a) => ({
            etiqueta: a.area ?? 'Sin área',
            detalle: `${numero(a.puntosControl)} puntos · ${gramos(a.ceboConsumidoGramos)} consumidos`,
            valor: a.conConsumo,
          }))}
          vacio="Sin estaciones registradas en el período."
        />
      </Tarjeta>
    </div>
  );
}

/**
 * Estadísticas DRT (GAF-106) con los gráficos de las planillas de GAFER: situación actual, últimas 5 inspecciones,
 * resumen mensual, consumo mensual de cebo y estaciones por área. Las definiciones de cada métrica están en
 * @gafer/contracts (estadisticas-drt.ts).
 */
export function EstadisticasDrt({ hoy }: Props) {
  const [periodo, setPeriodo] = useState(() => periodoPorDefecto(hoy));
  const [clienteId, setClienteId] = useState(TODOS);
  const [proyectoId, setProyectoId] = useState(TODOS);
  const [area, setArea] = useState(TODOS);

  const clientes = useClientes();
  const sedes = useSedesDeCliente(clienteId);
  const consulta = useEstadisticasDrt({
    ...periodo,
    ...(clienteId ? { clienteId } : {}),
    ...(proyectoId ? { proyectoId } : {}),
    ...(area ? { area } : {}),
  });
  const datos = consulta.data;

  const opcionesCliente = [
    { valor: TODOS, texto: 'Todos' },
    ...[...(clientes.data ?? [])]
      .sort((a, b) => a.codigoCorto.localeCompare(b.codigoCorto, 'es'))
      .map((c) => ({ valor: c.id, texto: `${c.codigoCorto} · ${c.razonSocial}` })),
  ];
  const opcionesSede = [{ valor: TODOS, texto: 'Todas' }, ...(clienteId ? (sedes.data ?? []) : []).map((s) => ({ valor: s.id, texto: s.nombre }))];
  const opcionesArea = [{ valor: TODOS, texto: 'Todas' }, ...(datos?.areasDisponibles ?? []).map((a) => ({ valor: a, texto: a }))];

  return (
    <div className="dash-actividades">
      <div className="graf-filtros dash-actividades__filtros">
        <Filtro
          id="drt-cliente"
          etiqueta="Cliente"
          valor={clienteId}
          opciones={opcionesCliente}
          onCambiar={(v) => {
            setClienteId(v);
            setProyectoId(TODOS);
          }}
        />
        <label className="graf-filtro" htmlFor="drt-sede">
          <span>Sede</span>
          <select id="drt-sede" value={proyectoId} disabled={!clienteId} onChange={(e) => setProyectoId(e.target.value)}>
            {opcionesSede.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.texto}
              </option>
            ))}
          </select>
        </label>
        <Filtro id="drt-area" etiqueta="Área" valor={area} opciones={opcionesArea} onCambiar={setArea} />
        <FiltroPeriodo prefijo="drt" periodo={periodo} onCambiar={setPeriodo} />
        <button
          type="button"
          className="dash-limpiar"
          onClick={() => {
            setPeriodo(periodoPorDefecto(hoy));
            setClienteId(TODOS);
            setProyectoId(TODOS);
            setArea(TODOS);
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <p className="dash-actividades__conteo">
        Del acta DRT de cada inspección ejecutada (cerrada, en revisión o aprobada) con fecha dentro del período.
      </p>

      {!periodoValido(periodo) ? (
        <p className="dashboard-empty">{MENSAJE_PERIODO_INVALIDO}</p>
      ) : consulta.isPending ? (
        <EstadoCargando mensaje="Cargando las estadísticas DRT…" />
      ) : consulta.isError ? (
        <EstadoError mensaje="No se pudieron cargar las estadísticas DRT." onReintentar={() => void consulta.refetch()} />
      ) : !datos || datos.ultimasInspecciones.length === 0 ? (
        <p className="dashboard-empty">Sin inspecciones DRT ejecutadas en el período con estos filtros.</p>
      ) : (
        <Graficos datos={datos} />
      )}
    </div>
  );
}
