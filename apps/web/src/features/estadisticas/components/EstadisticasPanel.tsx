import { useMemo, useState } from 'react';
import { useActividadesMensuales, useAlertas, useControlActividades, useResumenClientes } from '../api/use-estadisticas';
import { useTecnicosProgramables } from '../../programacion/api/use-programacion';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { fechaCorta } from '../../../shared/lib/fecha';
import { periodoDelMes } from '../model/periodo';
import { numero, porcentaje } from '../model/formato';
import { diasEntre, periodosMensuales, serviciosPorTecnico, totalesDeActividad, vencimientosPorPlazo } from '../model/estadisticas';
import { BarrasAgrupadas, BarrasHorizontales, Filtro, Tarjeta } from './Graficos';
import { ConsumoInsumos, ServiciosPorTipo } from './GraficosOperacion';

interface Props {
  hoy: string;
}

const TODOS = '';
const PERIODOS = [
  { valor: '1', texto: 'Mes actual' },
  { valor: '3', texto: 'Últimos 3 meses' },
  { valor: '12', texto: 'Últimos 12 meses' },
];

/**
 * Estadísticas internas del Dashboard (§10.1) con datos del API (GAF-69):
 * - Ejecutados vs. programados y servicios por técnico: control de actividades (GAF-71), un período por mes.
 * - Vencimientos de certificados: próximo vencimiento de cada cliente del resumen de clientes (GAF-71).
 * - Estaciones con aura roja y clientes sin servicio: alertas del servidor (GAF-74).
 * - Servicios por tipo y consumo mensual de insumos: inspecciones ejecutadas del período (tipo del servicio contratado e
 *   insumos congelados en el cierre); definiciones en @gafer/contracts (estadisticas-operacion.ts).
 */
export function EstadisticasPanel({ hoy }: Props) {
  const [cumpl, setCumpl] = useState({ meses: '6', tecnicoId: TODOS });
  const [periodoTecnico, setPeriodoTecnico] = useState('3');
  const [clienteRojo, setClienteRojo] = useState(TODOS);

  const tecnicosProgramables = useTecnicosProgramables();
  const meses = useMemo(() => periodosMensuales(hoy, Number(cumpl.meses)), [hoy, cumpl.meses]);
  const mensual = useActividadesMensuales(meses, cumpl.tecnicoId || undefined);
  const desdeTecnico = periodosMensuales(hoy, Number(periodoTecnico))[0].desde;
  const porTecnico = useControlActividades({ desde: desdeTecnico, hasta: hoy });
  const resumen = useResumenClientes(periodoDelMes(hoy));
  const alertas = useAlertas();

  const datosCumpl = meses.map((p, i) => ({ mes: p.mes, ...totalesDeActividad(mensual.datos[i]?.tecnicos ?? []) }));
  const totalProg = datosCumpl.reduce((s, d) => s + d.programados, 0);
  const totalEjec = datosCumpl.reduce((s, d) => s + d.ejecutados, 0);
  const venc = vencimientosPorPlazo(resumen.data?.clientes ?? [], hoy);
  const listaAlertas = alertas.data?.alertas ?? [];
  const rojas = listaAlertas.flatMap((a) => (a.entidad.tipo === 'ESTACION' ? [{ alerta: a, estacion: a.entidad }] : []));
  const clientesRojo = [...new Set(rojas.map((r) => r.estacion.codigoCorto))].sort();
  const rojasFiltradas = rojas.filter((r) => !clienteRojo || r.estacion.codigoCorto === clienteRojo);
  const sinServicio = listaAlertas.filter((a) => a.categoria === 'CLIENTE_SIN_SERVICIO');

  const estadoAlertas = alertas.isPending ? (
    <EstadoCargando mensaje="Cargando las alertas…" />
  ) : alertas.isError ? (
    <EstadoError mensaje="No se pudieron cargar las alertas." onReintentar={() => void alertas.refetch()} />
  ) : null;

  return (
    <div className="dash-graficos">
      <Tarjeta
        titulo="Servicios ejecutados vs. programados"
        ayuda={
          mensual.isPending
            ? 'Visitas programadas hasta hoy y ejecutadas (con inspección cerrada)'
            : totalProg > 0
              ? `Cumplimiento del calendario: ${numero(totalEjec)} de ${numero(totalProg)} (${porcentaje(totalEjec, totalProg)})`
              : 'Sin visitas programadas con este filtro'
        }
        ancho="completo"
        filtros={
          <>
            <Filtro
              id="est-cumpl-periodo"
              etiqueta="Período"
              valor={cumpl.meses}
              opciones={[
                { valor: '3', texto: 'Últimos 3 meses' },
                { valor: '6', texto: 'Últimos 6 meses' },
                { valor: '12', texto: 'Últimos 12 meses' },
              ]}
              onCambiar={(v) => setCumpl((p) => ({ ...p, meses: v }))}
            />
            <Filtro
              id="est-cumpl-tecnico"
              etiqueta="Técnico"
              valor={cumpl.tecnicoId}
              opciones={[{ valor: TODOS, texto: 'Todos' }, ...(tecnicosProgramables.data ?? []).map((t) => ({ valor: t.id, texto: t.nombreCompleto }))]}
              onCambiar={(v) => setCumpl((p) => ({ ...p, tecnicoId: v }))}
            />
          </>
        }
      >
        {mensual.isPending ? (
          <EstadoCargando mensaje="Cargando el cumplimiento por mes…" />
        ) : mensual.isError ? (
          <EstadoError mensaje="No se pudo cargar el cumplimiento por mes." onReintentar={mensual.reintentar} />
        ) : (
          <BarrasAgrupadas datos={datosCumpl} descripcion="Barras por mes: visitas programadas y ejecutadas" />
        )}
      </Tarjeta>

      <ServiciosPorTipo hoy={hoy} />

      <Tarjeta
        titulo="Servicios por técnico"
        ayuda="Visitas ejecutadas como titular en el período"
        filtros={<Filtro id="est-tecnico-periodo" etiqueta="Período" valor={periodoTecnico} opciones={PERIODOS} onCambiar={setPeriodoTecnico} />}
      >
        {porTecnico.isPending ? (
          <EstadoCargando mensaje="Cargando los servicios por técnico…" />
        ) : porTecnico.isError ? (
          <EstadoError mensaje="No se pudieron cargar los servicios por técnico." onReintentar={() => void porTecnico.refetch()} />
        ) : (
          <BarrasHorizontales datos={serviciosPorTecnico(porTecnico.data?.tecnicos ?? [])} vacio="Sin visitas ejecutadas en el período." />
        )}
      </Tarjeta>

      <Tarjeta titulo="Clientes sin servicio en 90+ días" ayuda="Clientes activos en riesgo de pérdida (sin servicio desde el último o desde su alta)">
        {estadoAlertas ??
          (sinServicio.length === 0 ? (
            <p className="graf-vacio">Ningún cliente activo llega a los 90 días sin servicio.</p>
          ) : (
            <ul className="dash-lista">
              {sinServicio.map((a) => (
                <li key={a.id}>
                  <span>
                    <strong>{a.entidad.tipo === 'CLIENTE' ? a.entidad.codigoCorto : ''}</strong> · sin servicio desde {fechaCorta(a.fecha, hoy)}
                  </span>
                  <span className="dash-lista__dato tabular">{numero(diasEntre(a.fecha, hoy))} días</span>
                </li>
              ))}
            </ul>
          ))}
      </Tarjeta>

      <Tarjeta titulo="Vencimientos de certificados" ayuda="Próximo vencimiento de cada cliente: vencidos y en los próximos 30, 60 y 90 días" ancho="completo">
        {resumen.isPending ? (
          <EstadoCargando mensaje="Cargando los vencimientos…" />
        ) : resumen.isError ? (
          <EstadoError mensaje="No se pudieron cargar los vencimientos." onReintentar={() => void resumen.refetch()} />
        ) : (
          <div className="dash-semaforo">
            {(
              [
                ['vencidos', 'Vencidos', 'rojo'],
                ['en30', 'En 30 días', 'naranja'],
                ['en60', 'En 31 a 60 días', 'amarillo'],
                ['en90', 'En 61 a 90 días', 'verde'],
              ] as const
            ).map(([clave, titulo, color]) => (
              <div key={clave} className={`dash-semaforo__columna dash-semaforo__columna--${color}`}>
                <div className="dash-semaforo__cabecera">
                  <b className="tabular">{numero(venc[clave].length)}</b>
                  <span>{titulo}</span>
                </div>
                {venc[clave].length === 0 ? (
                  <p className="dash-semaforo__vacio">Ninguno</p>
                ) : (
                  <ul>
                    {venc[clave].map((v) => (
                      <li key={v.clienteId}>
                        <span className="dash-semaforo__cliente" title={v.cliente}>
                          {v.cliente}
                        </span>
                        <span className="tabular">{v.dias < 0 ? `hace ${numero(-v.dias)} d` : `${numero(v.dias)} d`}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </Tarjeta>

      <ConsumoInsumos hoy={hoy} />

      <Tarjeta
        titulo="Estaciones con aura roja"
        ancho="completo"
        ayuda="Aura ROJO en la última visita registrada de su plano"
        filtros={
          <Filtro
            id="est-rojo-cliente"
            etiqueta="Cliente"
            valor={clienteRojo}
            opciones={[{ valor: TODOS, texto: 'Todos' }, ...clientesRojo.map((c) => ({ valor: c, texto: c }))]}
            onCambiar={setClienteRojo}
          />
        }
      >
        {estadoAlertas ?? (
          <>
            <div className="dash-contador">
              <b className="tabular">{numero(rojasFiltradas.length)}</b>
              <span>{rojasFiltradas.length === 1 ? 'estación crítica' : 'estaciones críticas'}</span>
            </div>
            <ul className="dash-lista dash-lista--columnas">
              {rojasFiltradas.map(({ alerta, estacion }) => (
                <li key={alerta.id}>
                  <span>
                    <strong>
                      {estacion.codigoCorto} · {estacion.proyectoNombre}
                    </strong>{' '}
                    {estacion.planoNombre} · estación {estacion.numero}
                  </span>
                  <span className="dash-lista__dato tabular">{fechaCorta(alerta.fecha, hoy)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Tarjeta>

    </div>
  );
}
