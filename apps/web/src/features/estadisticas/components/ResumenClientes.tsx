import { useState } from 'react';
import type { ResumenClienteFila } from '@gafer/contracts';
import { diasEntre } from '../model/estadisticas';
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

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function Fila({ f, hoy }: { f: ResumenClienteFila; hoy: string }) {
  const diasUltimo = f.ultimoServicio ? diasEntre(f.ultimoServicio, hoy) : null;
  const diasVisita = f.proximaVisita ? diasEntre(hoy, f.proximaVisita) : null;
  const diasVenc = f.proximoVencimiento ? diasEntre(hoy, f.proximoVencimiento) : null;
  return (
    <tr>
      <td>
        <strong>{f.codigoCorto}</strong>
        <span className="dash-tabla__sub">{f.razonSocial}</span>
      </td>
      <td className="tabular">
        {f.ultimoServicio ?? <span className="dash-tabla__sub">Sin servicios</span>}
        {diasUltimo !== null ? (
          <span className={diasUltimo > 90 ? 'dash-tabla__sub dash-tabla__venc--rojo' : 'dash-tabla__sub'}>
            {diasUltimo === 0 ? 'hoy' : `hace ${plural(diasUltimo, 'día', 'días')}`}
          </span>
        ) : null}
      </td>
      <td className="tabular">
        {f.proximaVisita ?? <span className="dash-tabla__sub">Sin visitas programadas</span>}
        {diasVisita !== null ? <span className="dash-tabla__sub">{diasVisita === 0 ? 'hoy' : `en ${plural(diasVisita, 'día', 'días')}`}</span> : null}
      </td>
      <td className={`tabular ${claseVencimiento(diasVenc)}`}>
        {f.proximoVencimiento ?? '—'}
        {diasVenc !== null ? (
          <span className="dash-tabla__sub">{diasVenc < 0 ? `vencido hace ${plural(-diasVenc, 'día', 'días')}` : `en ${plural(diasVenc, 'día', 'días')}`}</span>
        ) : null}
      </td>
      <td className="tabular">
        {f.cumplimiento === null ? (
          <span className="dash-tabla__sub">Sin visitas en el período</span>
        ) : (
          <>
            {f.cumplimiento} %<span className="dash-tabla__sub">{`${f.visitasEjecutadas} de ${plural(f.visitasProgramadas, 'visita', 'visitas')}`}</span>
          </>
        )}
      </td>
    </tr>
  );
}

/**
 * Resumen de todos los clientes activos (§11), con datos del API (GAF-71): último servicio, próxima visita,
 * próximo vencimiento de certificado y cumplimiento de las visitas programadas en el período.
 */
export function ResumenClientes({ hoy }: Props) {
  const [periodo, setPeriodo] = useState(() => periodoDelMes(hoy));
  const consulta = useResumenClientes(periodo);
  const clientes = consulta.data?.clientes ?? [];

  return (
    <div className="dash-actividades">
      <div className="graf-filtros dash-actividades__filtros">
        <FiltroPeriodo prefijo="res-clientes" periodo={periodo} onCambiar={setPeriodo} />
      </div>
      <p className="dash-actividades__conteo">
        El cumplimiento cuenta las visitas programadas del período hasta hoy que ya tienen su inspección cerrada.
      </p>

      {!periodoValido(periodo) ? (
        <p className="dashboard-empty">{MENSAJE_PERIODO_INVALIDO}</p>
      ) : consulta.isPending ? (
        <EstadoCargando mensaje="Cargando el resumen de clientes…" />
      ) : consulta.isError ? (
        <EstadoError mensaje="No se pudo cargar el resumen de clientes." onReintentar={() => void consulta.refetch()} />
      ) : clientes.length === 0 ? (
        <p className="dashboard-empty">No hay clientes activos.</p>
      ) : (
        <div className="dash-tabla-marco">
          <table className="dash-tabla">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Último servicio</th>
                <th>Próxima visita</th>
                <th>Próximo vencimiento</th>
                <th>Cumplimiento</th>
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
