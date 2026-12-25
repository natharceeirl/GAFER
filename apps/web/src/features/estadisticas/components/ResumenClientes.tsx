import { useState } from 'react';
import type { ResumenClienteFila, TipoServicio } from '@gafer/contracts';
import { fechaCorta } from '../../../shared/lib/fecha';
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
}

function claseVencimiento(dias: number | null) {
  if (dias === null) return '';
  if (dias < 0) return 'dash-tabla__venc--rojo';
  if (dias <= 30) return 'dash-tabla__venc--naranja';
  if (dias <= 60) return 'dash-tabla__venc--amarillo';
  return '';
}

const plural = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;

function Fila({ f, hoy }: { f: ResumenClienteFila; hoy: string }) {
  const diasUltimo = f.ultimoServicio ? diasEntre(f.ultimoServicio, hoy) : null;
  const diasVisita = f.proximaVisita ? diasEntre(hoy, f.proximaVisita) : null;
  const diasVenc = f.proximoVencimiento ? diasEntre(hoy, f.proximoVencimiento) : null;
  return (
    <tr>
      <td className="dash-tabla__cliente">
        <strong>{f.codigoCorto}</strong>
        <span className="dash-tabla__sub dash-tabla__recorte" title={f.razonSocial}>
          {f.razonSocial}
        </span>
      </td>
      <td className="tabular">
        {f.ultimoServicio ? fechaCorta(f.ultimoServicio, hoy) : <span className="dash-tabla__sub">Sin servicios</span>}
        {/* «Hoy» y «Ayer» ya dicen la distancia: la línea relativa solo acompaña a fechas más antiguas */}
        {diasUltimo !== null && diasUltimo > 1 ? (
          <span className={diasUltimo > 90 ? 'dash-tabla__sub dash-tabla__venc--rojo' : 'dash-tabla__sub'}>
            {`hace ${plural(diasUltimo, 'día', 'días')}`}
          </span>
        ) : null}
      </td>
      <td className="tabular">
        {f.proximaVisita ? fechaCorta(f.proximaVisita, hoy) : <span className="dash-tabla__sub">Sin visitas programadas</span>}
        {diasVisita !== null && diasVisita !== 0 ? <span className="dash-tabla__sub">{`en ${plural(diasVisita, 'día', 'días')}`}</span> : null}
      </td>
      <td className={`tabular ${claseVencimiento(diasVenc)}`}>
        {f.proximoVencimiento ? fechaCorta(f.proximoVencimiento, hoy) : '—'}
        {diasVenc !== null ? (
          <span className="dash-tabla__sub">{diasVenc < 0 ? `vencido hace ${plural(-diasVenc, 'día', 'días')}` : `en ${plural(diasVenc, 'día', 'días')}`}</span>
        ) : null}
      </td>
      <td className="dash-tabla__consumos">
        {f.consumosRecientes.length === 0 ? (
          <span className="dash-tabla__sub">Sin consumos en el período</span>
        ) : (
          f.consumosRecientes.map((c) => (
            <span key={c.insumoId} className="dash-tabla__sub dash-tabla__recorte" title={`${c.nombre}: usado en ${plural(c.inspecciones, 'inspección', 'inspecciones')}`}>
              {`${c.nombre}: ${cantidad(c.cantidad)} ${nombreUnidad(c.unidad)}`}
            </span>
          ))
        )}
      </td>
      <td className="tabular dash-tabla__num">
        {f.cumplimiento === null ? (
          <span className="dash-tabla__sub">Sin visitas en el período</span>
        ) : (
          <>
            <Cumplimiento pct={f.cumplimiento} />
            <span className="dash-tabla__sub">{`${numero(f.visitasEjecutadas)} de ${plural(f.visitasProgramadas, 'visita', 'visitas')}`}</span>
          </>
        )}
      </td>
    </tr>
  );
}

/**
 * Resumen de todos los clientes activos (§11), con datos del API (GAF-71): último servicio, próxima visita,
 * próximo vencimiento de certificado, consumos recientes (insumos más usados en el período) y cumplimiento de las
 * visitas programadas en el período. Con tipo de servicio, solo los clientes y las métricas de ese servicio.
 */
export function ResumenClientes({ hoy }: Props) {
  const [periodo, setPeriodo] = useState(() => periodoDelMes(hoy));
  const [tipoServicio, setTipoServicio] = useState(TODOS);
  const consulta = useResumenClientes({ ...periodo, ...(tipoServicio ? { tipoServicio: tipoServicio as TipoServicio } : {}) });
  const clientes = consulta.data?.clientes ?? [];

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
      ) : clientes.length === 0 ? (
        <p className="dashboard-empty">{tipoServicio ? 'Ningún cliente activo tiene contratado este tipo de servicio.' : 'No hay clientes activos.'}</p>
      ) : (
        <div className="dash-tabla-marco dash-tabla-marco--larga">
          <table className="dash-tabla">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Último servicio</th>
                <th>Próxima visita</th>
                <th>Próximo vencimiento</th>
                <th>Consumos recientes</th>
                <th className="dash-tabla__num">Cumplimiento</th>
              </tr>
            </thead>
            <tbody>
              {clientes.map((f) => (
                <Fila key={f.clienteId} f={f} hoy={hoy} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
