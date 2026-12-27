import { useState } from 'react';
import type { ResumenClienteFila, TipoServicio } from '@gafer/contracts';
import { fechaCorta } from '../../../shared/lib/fecha';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { diasEntre } from '../model/estadisticas';
import { cantidad, numero } from '../model/formato';
import { nombreUnidad } from '../model/operacion';
import { opcionesTipoServicio, TODOS } from '../model/filtros';
import { Filtro } from './Graficos';
import { Cumplimiento } from './Cumplimiento';
import { useResumenClientes } from '../api/use-estadisticas';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { MENSAJE_PERIODO_INVALIDO, periodoDelMes, periodoValido } from '../model/periodo';
import { FiltroPeriodo } from './FiltroPeriodo';

interface Props {
  hoy: string;
  onAbrirCliente: (clienteId: string) => void;
}

function claseVencimiento(dias: number) {
  if (dias < 0) return 'dash-tabla__venc--rojo';
  if (dias <= 30) return 'dash-tabla__venc--naranja';
  if (dias <= 60) return 'dash-tabla__venc--amarillo';
  return '';
}

const plural = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;

/**
 * Resumen de todos los clientes activos (§11), con datos del API (GAF-71): último servicio, próxima visita,
 * próximo vencimiento de certificado, consumos recientes (insumos más usados en el período) y cumplimiento de las
 * visitas programadas en el período. Con tipo de servicio, solo los clientes y las métricas de ese servicio.
 */
export function ResumenClientes({ hoy, onAbrirCliente }: Props) {
  const [periodo, setPeriodo] = useState(() => periodoDelMes(hoy));
  const [tipoServicio, setTipoServicio] = useState(TODOS);
  const consulta = useResumenClientes({ ...periodo, ...(tipoServicio ? { tipoServicio: tipoServicio as TipoServicio } : {}) });
  const clientes = consulta.data?.clientes ?? [];
  const columnas: ColumnaTabla<ResumenClienteFila>[] = [
    {
      id: 'cliente',
      etiqueta: 'Cliente',
      valorOrden: (fila) => fila.codigoCorto,
      render: (fila) => (
        <div className="dash-tabla__cliente">
          <button type="button" className="dash-tabla__abrir-cliente" onClick={() => onAbrirCliente(fila.clienteId)}>
            <strong>{fila.codigoCorto}</strong>
            <span className="dash-tabla__sub dash-tabla__recorte" title={fila.razonSocial}>
              {fila.razonSocial}
            </span>
          </button>
        </div>
      ),
    },
    {
      id: 'ultimoServicio',
      etiqueta: 'Último servicio',
      valorOrden: (fila) => fila.ultimoServicio,
      render: ({ ultimoServicio }) => {
        if (!ultimoServicio) return <span className="dash-tabla__sub">Sin servicios</span>;
        const dias = diasEntre(ultimoServicio, hoy);
        return (
          <div className="tabular">
            {fechaCorta(ultimoServicio, hoy)}
            {/* «Hoy» y «Ayer» ya dicen la distancia: la línea relativa solo acompaña a fechas más antiguas */}
            {dias > 1 ? (
              <span className={dias > 90 ? 'dash-tabla__sub dash-tabla__venc--rojo' : 'dash-tabla__sub'}>
                {`hace ${plural(dias, 'día', 'días')}`}
              </span>
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'proximaVisita',
      etiqueta: 'Próxima visita',
      valorOrden: (fila) => fila.proximaVisita,
      render: ({ proximaVisita }) => {
        if (!proximaVisita) return <span className="dash-tabla__sub">Sin visitas programadas</span>;
        const dias = diasEntre(hoy, proximaVisita);
        return (
          <div className="tabular">
            {fechaCorta(proximaVisita, hoy)}
            {dias !== 0 ? <span className="dash-tabla__sub">{`en ${plural(dias, 'día', 'días')}`}</span> : null}
          </div>
        );
      },
    },
    {
      id: 'proximoVencimiento',
      etiqueta: 'Próximo vencimiento',
      valorOrden: (fila) => fila.proximoVencimiento,
      render: ({ proximoVencimiento }) => {
        if (!proximoVencimiento) return '—';
        const dias = diasEntre(hoy, proximoVencimiento);
        return (
          <div className={`tabular ${claseVencimiento(dias)}`}>
            {fechaCorta(proximoVencimiento, hoy)}
            <span className="dash-tabla__sub">
              {dias < 0 ? `vencido hace ${plural(-dias, 'día', 'días')}` : `en ${plural(dias, 'día', 'días')}`}
            </span>
          </div>
        );
      },
    },
    {
      id: 'consumosRecientes',
      etiqueta: 'Consumos recientes',
      valorOrden: (fila) => fila.consumosRecientes[0]?.nombre,
      render: ({ consumosRecientes }) => (
        <div className="dash-tabla__consumos">
          {consumosRecientes.length === 0 ? (
            <span className="dash-tabla__sub">Sin consumos en el período</span>
          ) : (
            consumosRecientes.map((c) => (
              <span key={c.insumoId} className="dash-tabla__sub dash-tabla__recorte" title={`${c.nombre}: usado en ${plural(c.inspecciones, 'inspección', 'inspecciones')}`}>
                {`${c.nombre}: ${cantidad(c.cantidad)} ${nombreUnidad(c.unidad)}`}
              </span>
            ))
          )}
        </div>
      ),
    },
    {
      id: 'cumplimiento',
      etiqueta: 'Cumplimiento',
      alineacion: 'der',
      valorOrden: (fila) => fila.cumplimiento,
      render: ({ cumplimiento, visitasEjecutadas, visitasProgramadas }) => cumplimiento === null ? (
        <span className="dash-tabla__sub">Sin visitas en el período</span>
      ) : (
        <>
          <Cumplimiento pct={cumplimiento} />
          <span className="dash-tabla__sub">{`${numero(visitasEjecutadas)} de ${plural(visitasProgramadas, 'visita', 'visitas')}`}</span>
        </>
      ),
    },
  ];

  return (
    <div className="dash-actividades">
      <div className="graf-filtros dash-actividades__filtros">
        <Filtro id="res-clientes-tipo" etiqueta="Tipo de servicio" valor={tipoServicio} opciones={opcionesTipoServicio()} onCambiar={setTipoServicio} />
        <FiltroPeriodo prefijo="res-clientes" periodo={periodo} onCambiar={setPeriodo} />
        <button
          type="button"
          className="dash-limpiar"
          onClick={() => {
            setPeriodo(periodoDelMes(hoy));
            setTipoServicio(TODOS);
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <p className="dash-actividades__conteo">
        El cumplimiento cuenta las visitas programadas del período hasta hoy que ya tienen su inspección cerrada. Los
        consumos recientes son los insumos más usados en las inspecciones del período.
      </p>

      {!periodoValido(periodo) ? (
        <p className="dashboard-empty">{MENSAJE_PERIODO_INVALIDO}</p>
      ) : consulta.isPending ? (
        <EstadoCargando mensaje="Cargando el resumen de clientes…" />
      ) : consulta.isError ? (
        <EstadoError mensaje="No se pudo cargar el resumen de clientes." onReintentar={() => void consulta.refetch()} />
      ) : (
        <div className="dash-resumen-clientes__tabla">
          <DataTable
            filas={clientes}
            clave={(fila) => fila.clienteId}
            columnas={columnas}
            ariaLabel="Resumen de clientes"
            busqueda={{
              placeholder: 'Buscar por código o razón social…',
              textoBusqueda: (fila) => `${fila.codigoCorto} ${fila.razonSocial}`,
            }}
            mensajeVacio={clientes.length > 0
              ? 'Ningún cliente coincide con la búsqueda.'
              : tipoServicio ? 'Ningún cliente activo tiene contratado este tipo de servicio.' : 'No hay clientes activos.'}
          />
        </div>
      )}
    </div>
  );
}
