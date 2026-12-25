import { useMemo, useState } from 'react';
import type { TipoServicio } from '@gafer/contracts';
import { useActividadesMensuales, useAlertas, useClientesSinServicio, useControlActividades, useResumenClientes } from '../api/use-estadisticas';
import { useTecnicosProgramables } from '../../programacion/api/use-programacion';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { fechaCorta } from '../../../shared/lib/fecha';
import { periodoDelMes } from '../model/periodo';
import { numero, porcentaje } from '../model/formato';
import { periodosMensuales, serviciosPorTecnico, totalesDeActividad, vencimientosPorPlazo } from '../model/estadisticas';
import { opcionesClientes, opcionesTipoServicio, TODOS } from '../model/filtros';
import { BarrasAgrupadas, BarrasHorizontales, Filtro, Tarjeta } from './Graficos';
import { ConsumoInsumos, ServiciosPorTipo } from './GraficosOperacion';

interface Props {
  hoy: string;
}

const PERIODOS = [
  { valor: '1', texto: 'Mes actual' },
  { valor: '3', texto: 'Últimos 3 meses' },
  { valor: '12', texto: 'Últimos 12 meses' },
];

/**
 * Estadísticas internas del Dashboard (§10.1) con datos del API (GAF-69):
 * - Ejecutados vs. programados y servicios por técnico: control de actividades (GAF-71), un período por mes.
 * - Vencimientos de certificados: próximo vencimiento de cada cliente del resumen de clientes (GAF-71).
 * - Estaciones con aura roja: alertas del servidor (GAF-74), filtradas por cliente y proyecto.
 * - Clientes sin servicio en 90+ días: GET /estadisticas/clientes/sin-servicio, por tipo de servicio.
 * - Servicios por tipo y consumo mensual de insumos: inspecciones ejecutadas del período (tipo del servicio contratado e
 *   insumos congelados en el cierre); definiciones en @gafer/contracts (estadisticas-operacion.ts).
 */
export function EstadisticasPanel({ hoy }: Props) {
  const [cumpl, setCumpl] = useState({ meses: '6', tecnicoId: TODOS, clienteId: TODOS, tipoServicio: TODOS });
  const [periodoTecnico, setPeriodoTecnico] = useState('3');
  const [tipoVencimiento, setTipoVencimiento] = useState(TODOS);
  const [rojo, setRojo] = useState({ cliente: TODOS, proyectoId: TODOS });
  const [tipoSinServicio, setTipoSinServicio] = useState(TODOS);

  const tecnicosProgramables = useTecnicosProgramables();
  const clientes = useClientes();
  const meses = useMemo(() => periodosMensuales(hoy, Number(cumpl.meses)), [hoy, cumpl.meses]);
  const mensual = useActividadesMensuales(meses, {
    ...(cumpl.tecnicoId ? { tecnicoId: cumpl.tecnicoId } : {}),
    ...(cumpl.clienteId ? { clienteId: cumpl.clienteId } : {}),
    ...(cumpl.tipoServicio ? { tipoServicio: cumpl.tipoServicio as TipoServicio } : {}),
  });
  const desdeTecnico = periodosMensuales(hoy, Number(periodoTecnico))[0].desde;
  const porTecnico = useControlActividades({ desde: desdeTecnico, hasta: hoy });
  const resumen = useResumenClientes({ ...periodoDelMes(hoy), ...(tipoVencimiento ? { tipoServicio: tipoVencimiento as TipoServicio } : {}) });
  const alertas = useAlertas();
  const sinServicio = useClientesSinServicio(tipoSinServicio ? { tipoServicio: tipoSinServicio as TipoServicio } : {});

  const datosCumpl = meses.map((p, i) => ({ mes: p.mes, ...totalesDeActividad(mensual.datos[i]?.tecnicos ?? []) }));
  const totalProg = datosCumpl.reduce((s, d) => s + d.programados, 0);
  const totalEjec = datosCumpl.reduce((s, d) => s + d.ejecutados, 0);
  const venc = vencimientosPorPlazo(resumen.data?.clientes ?? [], hoy);
  const listaAlertas = alertas.data?.alertas ?? [];
  const rojas = listaAlertas.flatMap((a) => (a.entidad.tipo === 'ESTACION' ? [{ alerta: a, estacion: a.entidad }] : []));
  const clientesRojo = [...new Set(rojas.map((r) => r.estacion.codigoCorto))].sort();
  const delCliente = rojas.filter((r) => !rojo.cliente || r.estacion.codigoCorto === rojo.cliente);
  /** Proyectos con estaciones en rojo, solo del cliente elegido. */
  const proyectosRojo = [...new Map(delCliente.map((r) => [r.estacion.proyectoId, `${r.estacion.codigoCorto} · ${r.estacion.proyectoNombre}`])).entries()].sort(
    ([, a], [, b]) => a.localeCompare(b, 'es'),
  );
  const rojasFiltradas = delCliente.filter((r) => !rojo.proyectoId || r.estacion.proyectoId === rojo.proyectoId);
  const listaSinServicio = sinServicio.data?.clientes ?? [];
  const opcionesTipo = opcionesTipoServicio();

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
            <Filtro
              id="est-cumpl-cliente"
              etiqueta="Cliente"
              valor={cumpl.clienteId}
              opciones={opcionesClientes(clientes.data ?? [])}
              onCambiar={(v) => setCumpl((p) => ({ ...p, clienteId: v }))}
            />
            <Filtro
              id="est-cumpl-tipo"
              etiqueta="Tipo de servicio"
              valor={cumpl.tipoServicio}
              opciones={opcionesTipo}
              onCambiar={(v) => setCumpl((p) => ({ ...p, tipoServicio: v }))}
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

      <Tarjeta
        titulo="Clientes sin servicio en 90+ días"
        ayuda={
          tipoSinServicio
            ? 'Clientes activos con este servicio contratado y sin ejecutarlo (desde el último o desde su contratación)'
            : 'Clientes activos en riesgo de pérdida (sin servicio desde el último o desde su alta)'
        }
        filtros={<Filtro id="est-sin-servicio-tipo" etiqueta="Tipo de servicio" valor={tipoSinServicio} opciones={opcionesTipo} onCambiar={setTipoSinServicio} />}
      >
        {sinServicio.isPending ? (
          <EstadoCargando mensaje="Cargando los clientes sin servicio…" />
        ) : sinServicio.isError ? (
          <EstadoError mensaje="No se pudieron cargar los clientes sin servicio." onReintentar={() => void sinServicio.refetch()} />
        ) : listaSinServicio.length === 0 ? (
          <p className="graf-vacio">Ningún cliente activo llega a los 90 días sin servicio.</p>
        ) : (
          <ul className="dash-lista">
            {listaSinServicio.map((c) => (
              <li key={c.clienteId}>
                <span title={c.razonSocial}>
                  <strong>{c.codigoCorto}</strong> ·{' '}
                  {c.ultimoServicio
                    ? `sin servicio desde ${fechaCorta(c.ultimoServicio, hoy)}`
                    : tipoSinServicio
                      ? `nunca tuvo servicio de este tipo (contratado el ${fechaCorta(c.desde, hoy)})`
                      : `sin servicios desde su alta (${fechaCorta(c.desde, hoy)})`}
                </span>
                <span className="dash-lista__dato tabular">{numero(c.dias)} días</span>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta
        titulo="Vencimientos de certificados"
        ayuda="Próximo vencimiento de cada cliente: vencidos y en los próximos 30, 60 y 90 días"
        ancho="completo"
        filtros={<Filtro id="est-venc-tipo" etiqueta="Tipo de servicio" valor={tipoVencimiento} opciones={opcionesTipo} onCambiar={setTipoVencimiento} />}
      >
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
          <>
            <Filtro
              id="est-rojo-cliente"
              etiqueta="Cliente"
              valor={rojo.cliente}
              opciones={[{ valor: TODOS, texto: 'Todos' }, ...clientesRojo.map((c) => ({ valor: c, texto: c }))]}
              onCambiar={(cliente) => setRojo({ cliente, proyectoId: TODOS })}
            />
            <Filtro
              id="est-rojo-proyecto"
              etiqueta="Proyecto"
              valor={rojo.proyectoId}
              opciones={[{ valor: TODOS, texto: 'Todos' }, ...proyectosRojo.map(([valor, texto]) => ({ valor, texto }))]}
              onCambiar={(proyectoId) => setRojo((r) => ({ ...r, proyectoId }))}
            />
          </>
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
