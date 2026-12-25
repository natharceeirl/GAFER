import { useState } from 'react';
import type { FiltroEstadisticasOperacion, TipoServicio } from '@gafer/contracts';
import { useConsumoInsumos, useServiciosPorTipo } from '../api/use-estadisticas';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { useTecnicosProgramables } from '../../programacion/api/use-programacion';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { ALCANCES_PERIODO, periodoDelAlcance, type AlcancePeriodo } from '../model/periodo';
import { opcionesClientes, opcionesTipoServicio, TODOS } from '../model/filtros';
import { cantidad, numero } from '../model/formato';
import { consumoDelInsumo, insumosMasUsados, nombreUnidad, serviciosPorTipoPorMes } from '../model/operacion';
import { BarrasApiladas, BarrasSeries, etiquetaMes, Filtro, Tarjeta } from './Graficos';

/**
 * Servicios por tipo y consumo mensual de insumos del panel, con datos del API. Las definiciones de cada métrica están
 * en @gafer/contracts (estadisticas-operacion.ts).
 */

interface Props {
  hoy: string;
}

/** Insumos que ofrece el selector: los más usados del período. */
const MAX_INSUMOS = 10;

interface EstadoFiltro {
  alcance: AlcancePeriodo;
  clienteId: string;
  tecnicoId: string;
  tipoServicio: string;
}

/**
 * Período (mes, trimestre o año en curso, o los últimos meses hasta hoy), cliente, técnico y tipo de servicio de cada
 * tarjeta; cada una tiene los suyos.
 */
function useFiltroOperacion(hoy: string) {
  const [estado, setEstado] = useState<EstadoFiltro>({ alcance: '6', clienteId: TODOS, tecnicoId: TODOS, tipoServicio: TODOS });
  const filtro: FiltroEstadisticasOperacion = {
    ...periodoDelAlcance(hoy, estado.alcance),
    ...(estado.clienteId ? { clienteId: estado.clienteId } : {}),
    ...(estado.tecnicoId ? { tecnicoId: estado.tecnicoId } : {}),
    ...(estado.tipoServicio ? { tipoServicio: estado.tipoServicio as TipoServicio } : {}),
  };
  return { estado, setEstado, filtro };
}

function FiltrosOperacion({
  prefijo,
  estado,
  onCambiar,
  conTipoServicio = false,
}: {
  prefijo: string;
  estado: EstadoFiltro;
  onCambiar: (e: EstadoFiltro) => void;
  /** El consumo de insumos se filtra también por tipo de servicio (spec §10.1). */
  conTipoServicio?: boolean;
}) {
  const clientes = useClientes();
  const tecnicos = useTecnicosProgramables();
  const opcionesTecnico = [{ valor: TODOS, texto: 'Todos' }, ...(tecnicos.data ?? []).map((t) => ({ valor: t.id, texto: t.nombreCompleto }))];
  return (
    <>
      <Filtro
        id={`${prefijo}-periodo`}
        etiqueta="Período"
        valor={estado.alcance}
        opciones={ALCANCES_PERIODO}
        onCambiar={(v) => onCambiar({ ...estado, alcance: v as AlcancePeriodo })}
      />
      <Filtro
        id={`${prefijo}-cliente`}
        etiqueta="Cliente"
        valor={estado.clienteId}
        opciones={opcionesClientes(clientes.data ?? [])}
        onCambiar={(v) => onCambiar({ ...estado, clienteId: v })}
      />
      <Filtro id={`${prefijo}-tecnico`} etiqueta="Técnico" valor={estado.tecnicoId} opciones={opcionesTecnico} onCambiar={(v) => onCambiar({ ...estado, tecnicoId: v })} />
      {conTipoServicio ? (
        <Filtro
          id={`${prefijo}-tipo`}
          etiqueta="Tipo de servicio"
          valor={estado.tipoServicio}
          opciones={opcionesTipoServicio()}
          onCambiar={(v) => onCambiar({ ...estado, tipoServicio: v })}
        />
      ) : null}
    </>
  );
}

/** Inspecciones ejecutadas por tipo de servicio, apiladas por mes. */
export function ServiciosPorTipo({ hoy }: Props) {
  const { estado, setEstado, filtro } = useFiltroOperacion(hoy);
  const consulta = useServiciosPorTipo(filtro);
  const datos = consulta.data;
  const { series, grupos } = datos ? serviciosPorTipoPorMes(datos) : { series: [], grupos: [] };

  return (
    <Tarjeta
      titulo="Servicios por tipo"
      ayuda={datos && datos.total > 0 ? `Inspecciones ejecutadas por mes · Total del período: ${numero(datos.total)}` : 'Inspecciones ejecutadas por mes'}
      ancho="completo"
      filtros={<FiltrosOperacion prefijo="est-tipo" estado={estado} onCambiar={setEstado} />}
    >
      {consulta.isPending ? (
        <EstadoCargando mensaje="Cargando los servicios por tipo…" />
      ) : consulta.isError ? (
        <EstadoError mensaje="No se pudieron cargar los servicios por tipo." onReintentar={() => void consulta.refetch()} />
      ) : !datos || datos.total === 0 ? (
        <p className="graf-vacio">Sin servicios ejecutados en el período con estos filtros.</p>
      ) : (
        <BarrasApiladas
          grupos={grupos}
          series={series}
          tituloLeyenda="Tipos de servicio"
          descripcion={`Barras apiladas por mes: inspecciones ejecutadas de ${series.map((s) => `${s.nombre} ${s.total}`).join(', ')}`}
        />
      )}
    </Tarjeta>
  );
}

/** Consumo mensual de un insumo (de los más usados), en su unidad. */
export function ConsumoInsumos({ hoy }: Props) {
  const { estado, setEstado, filtro } = useFiltroOperacion(hoy);
  const [insumoId, setInsumoId] = useState(TODOS);
  const consulta = useConsumoInsumos(filtro);
  const datos = consulta.data;
  const opciones = insumosMasUsados(datos?.insumos ?? [], MAX_INSUMOS);
  const elegido = consumoDelInsumo(opciones, insumoId);
  const unidad = elegido ? nombreUnidad(elegido.unidad) : '';
  const sinConvertir = datos?.consumosSinConvertir ?? 0;

  return (
    <Tarjeta
      titulo="Consumo mensual de insumos"
      ayuda={
        elegido
          ? `Total del período: ${cantidad(elegido.total)} ${unidad} en ${numero(elegido.inspecciones)} ${elegido.inspecciones === 1 ? 'inspección' : 'inspecciones'}`
          : 'Un insumo por vez, en su unidad de medida'
      }
      ancho="completo"
      filtros={
        <>
          <Filtro
            id="est-consumo-insumo"
            etiqueta="Insumo"
            valor={elegido?.insumoId ?? TODOS}
            opciones={opciones.length > 0 ? opciones.map((i) => ({ valor: i.insumoId, texto: `${i.nombre} (${nombreUnidad(i.unidad)})` })) : [{ valor: TODOS, texto: 'Sin consumos' }]}
            onCambiar={setInsumoId}
          />
          <FiltrosOperacion prefijo="est-consumo" estado={estado} onCambiar={setEstado} conTipoServicio />
        </>
      }
    >
      {consulta.isPending ? (
        <EstadoCargando mensaje="Cargando el consumo de insumos…" />
      ) : consulta.isError ? (
        <EstadoError mensaje="No se pudo cargar el consumo de insumos." onReintentar={() => void consulta.refetch()} />
      ) : !elegido ? (
        <p className="graf-vacio">Sin consumos de insumos registrados en el período con estos filtros.</p>
      ) : (
        <BarrasSeries
          grupos={elegido.porMes.map((m) => ({ clave: m.mes, etiqueta: etiquetaMes(m.mes), valores: [m.cantidad] }))}
          series={[{ nombre: elegido.nombre, tono: 'marca' }]}
          unidad={` ${unidad}`}
          formato={cantidad}
          descripcion={`Barras por mes: consumo de ${elegido.nombre} en ${unidad}`}
        />
      )}
      {sinConvertir > 0 ? (
        <p className="graf-nota">
          {sinConvertir === 1
            ? '1 consumo registrado no se pudo convertir a la unidad del insumo y no se suma.'
            : `${numero(sinConvertir)} consumos registrados no se pudieron convertir a la unidad del insumo y no se suman.`}
        </p>
      ) : null}
    </Tarjeta>
  );
}
