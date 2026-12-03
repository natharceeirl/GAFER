import { useState } from 'react';
import { useControlActividades } from '../api/use-estadisticas';
import { useTecnicosProgramables } from '../../programacion/api/use-programacion';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { MENSAJE_PERIODO_INVALIDO, periodoDelMes, periodoValido } from '../model/periodo';
import { FiltroPeriodo } from './FiltroPeriodo';
import { Filtro } from './Graficos';

interface Props {
  hoy: string;
}

const TODOS = '';

/**
 * Control de actividades (§11) con datos del API (GAF-71): por técnico y período, las visitas que tuvo como titular
 * (programadas hasta hoy y ejecutadas), su cumplimiento y las inspecciones en que participó.
 */
export function ControlActividades({ hoy }: Props) {
  const [periodo, setPeriodo] = useState(() => periodoDelMes(hoy));
  const [tecnicoId, setTecnicoId] = useState(TODOS);
  const tecnicosProgramables = useTecnicosProgramables();
  const consulta = useControlActividades({ ...periodo, ...(tecnicoId ? { tecnicoId } : {}) });
  const filas = consulta.data?.tecnicos ?? [];

  const opcionesTecnico = [
    { valor: TODOS, texto: 'Todos' },
    ...(tecnicosProgramables.data ?? []).map((t) => ({ valor: t.id, texto: t.nombreCompleto })),
  ];

  return (
    <div className="dash-actividades">
      <div className="graf-filtros dash-actividades__filtros">
        <Filtro id="act-tecnico" etiqueta="Técnico" valor={tecnicoId} opciones={opcionesTecnico} onCambiar={setTecnicoId} />
        <FiltroPeriodo prefijo="act" periodo={periodo} onCambiar={setPeriodo} />
        <button
          type="button"
          className="dash-limpiar"
          onClick={() => {
            setPeriodo(periodoDelMes(hoy));
            setTecnicoId(TODOS);
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <p className="dash-actividades__conteo">
        Visitas como titular programadas hasta hoy; una visita queda ejecutada cuando su inspección está cerrada.
      </p>

      {!periodoValido(periodo) ? (
        <p className="dashboard-empty">{MENSAJE_PERIODO_INVALIDO}</p>
      ) : consulta.isPending ? (
        <EstadoCargando mensaje="Cargando el control de actividades…" />
      ) : consulta.isError ? (
        <EstadoError mensaje="No se pudo cargar el control de actividades." onReintentar={() => void consulta.refetch()} />
      ) : filas.length === 0 ? (
        <p className="dashboard-empty">Sin actividad de técnicos en el período.</p>
      ) : (
        <div className="dash-tabla-marco">
          <table className="dash-tabla">
            <thead>
              <tr>
                <th>Técnico</th>
                <th>Visitas programadas</th>
                <th>Visitas ejecutadas</th>
                <th>Cumplimiento</th>
                <th>Inspecciones cerradas</th>
                <th>Inspecciones abiertas</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.tecnicoId ?? 'sin-titular'}>
                  <td>{f.tecnicoNombre ?? <span className="dash-tabla__sub">Sin titular</span>}</td>
                  <td className="tabular">{f.visitasProgramadas}</td>
                  <td className="tabular">{f.visitasEjecutadas}</td>
                  <td className="tabular">{f.cumplimiento === null ? '—' : `${f.cumplimiento} %`}</td>
                  <td className="tabular">{f.inspeccionesCerradas}</td>
                  <td className="tabular">{f.inspeccionesAbiertas}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
