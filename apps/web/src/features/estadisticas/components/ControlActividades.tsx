import { useState } from 'react';
import type { TipoServicio } from '@gafer/contracts';
import { useControlActividades, useSedesDeCliente } from '../api/use-estadisticas';
import { useTecnicosProgramables } from '../../programacion/api/use-programacion';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { opcionesClientes, opcionesTipoServicio, TODOS } from '../model/filtros';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { MENSAJE_PERIODO_INVALIDO, periodoDelMes, periodoValido } from '../model/periodo';
import { FiltroPeriodo } from './FiltroPeriodo';
import { Filtro } from './Graficos';
import { numero } from '../model/formato';
import { Cumplimiento } from './Cumplimiento';
import { DataTable } from '../../../shared/ui/molecules/DataTable';

interface Props {
  hoy: string;
}

const SIN_SEGMENTO = { clienteId: TODOS, proyectoId: TODOS, tipoServicio: TODOS };

/**
 * Control de actividades (§11) con datos del API (GAF-71): por técnico y período, las visitas que tuvo como titular
 * (programadas hasta hoy y ejecutadas), su cumplimiento y las inspecciones en que participó. Se filtra por técnico,
 * cliente, sede, tipo de servicio y fecha.
 */
export function ControlActividades({ hoy }: Props) {
  const [periodo, setPeriodo] = useState(() => periodoDelMes(hoy));
  const [tecnicoId, setTecnicoId] = useState(TODOS);
  const [segmento, setSegmento] = useState(SIN_SEGMENTO);
  const tecnicosProgramables = useTecnicosProgramables();
  const clientes = useClientes();
  const sedes = useSedesDeCliente(segmento.clienteId);
  const consulta = useControlActividades({
    ...periodo,
    ...(tecnicoId ? { tecnicoId } : {}),
    ...(segmento.clienteId ? { clienteId: segmento.clienteId } : {}),
    ...(segmento.proyectoId ? { proyectoId: segmento.proyectoId } : {}),
    ...(segmento.tipoServicio ? { tipoServicio: segmento.tipoServicio as TipoServicio } : {}),
  });
  const filas = consulta.data?.tecnicos ?? [];
  const opcionesSede = [
    { valor: TODOS, texto: 'Todas' },
    ...(segmento.clienteId ? (sedes.data ?? []) : []).map((s) => ({ valor: s.id, texto: s.nombre })),
  ];

  const opcionesTecnico = [
    { valor: TODOS, texto: 'Todos' },
    ...(tecnicosProgramables.data ?? []).map((t) => ({ valor: t.id, texto: t.nombreCompleto })),
  ];

  return (
    <div className="dash-actividades">
      <div className="graf-filtros dash-actividades__filtros">
        <Filtro id="act-tecnico" etiqueta="Técnico" valor={tecnicoId} opciones={opcionesTecnico} onCambiar={setTecnicoId} />
        <Filtro
          id="act-cliente"
          etiqueta="Cliente"
          valor={segmento.clienteId}
          opciones={opcionesClientes(clientes.data ?? [])}
          onCambiar={(clienteId) => setSegmento((s) => ({ ...s, clienteId, proyectoId: TODOS }))}
        />
        <Filtro
          id="act-sede"
          etiqueta="Sede"
          valor={segmento.proyectoId}
          opciones={opcionesSede}
          deshabilitado={!segmento.clienteId}
          onCambiar={(proyectoId) => setSegmento((s) => ({ ...s, proyectoId }))}
        />
        <Filtro
          id="act-tipo"
          etiqueta="Tipo de servicio"
          valor={segmento.tipoServicio}
          opciones={opcionesTipoServicio()}
          onCambiar={(tipoServicio) => setSegmento((s) => ({ ...s, tipoServicio }))}
        />
        <FiltroPeriodo prefijo="act" periodo={periodo} onCambiar={setPeriodo} />
        <button
          type="button"
          className="dash-limpiar"
          onClick={() => {
            setPeriodo(periodoDelMes(hoy));
            setTecnicoId(TODOS);
            setSegmento(SIN_SEGMENTO);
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
        <DataTable
          filas={filas}
          clave={(f) => f.tecnicoId ?? 'sin-titular'}
          ariaLabel="Control de actividades por técnico"
          busqueda={{ placeholder: 'Buscar técnico…', textoBusqueda: (f) => f.tecnicoNombre ?? 'Sin titular' }}
          columnas={[
            {
              id: 'tecnico',
              etiqueta: 'Técnico',
              valorOrden: (f) => f.tecnicoNombre ?? '',
              render: (f) =>
                f.tecnicoNombre ? (
                  <span className="dash-tabla__tecnico" title={f.tecnicoNombre}>{f.tecnicoNombre}</span>
                ) : (
                  <span className="dash-tabla__sub">Sin titular</span>
                ),
            },
            { id: 'programadas', etiqueta: 'Visitas programadas', alineacion: 'der', valorOrden: (f) => f.visitasProgramadas, render: (f) => numero(f.visitasProgramadas) },
            { id: 'ejecutadas', etiqueta: 'Visitas ejecutadas', alineacion: 'der', valorOrden: (f) => f.visitasEjecutadas, render: (f) => numero(f.visitasEjecutadas) },
            {
              id: 'cumplimiento',
              etiqueta: 'Cumplimiento',
              alineacion: 'der',
              valorOrden: (f) => f.cumplimiento,
              render: (f) => (f.cumplimiento === null ? '—' : <Cumplimiento pct={f.cumplimiento} />),
            },
            { id: 'cerradas', etiqueta: 'Inspecciones cerradas', alineacion: 'der', valorOrden: (f) => f.inspeccionesCerradas, render: (f) => numero(f.inspeccionesCerradas) },
            { id: 'abiertas', etiqueta: 'Inspecciones abiertas', alineacion: 'der', valorOrden: (f) => f.inspeccionesAbiertas, render: (f) => numero(f.inspeccionesAbiertas) },
          ]}
        />
      )}
    </div>
  );
}
