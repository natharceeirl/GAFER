import { useState } from 'react';
import type { ColorAura } from '@gafer/contracts';
import { Badge } from '../../../shared/ui/atoms/Badge';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { mensajeDeError } from '../../../shared/api/errores';
import { fechaLocal } from '../../../shared/lib/fecha';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { useTecnicosProgramables, useVisitasDelDia } from '../api/use-programacion';
import { AccionesVisita } from '../components/AccionesVisita';
import { FormularioVisita } from '../components/FormularioVisita';
import type { EstadoCampo, PreseleccionVisita, VisitaProgramacion } from '../model/programacion';
import './programacion-page.css';

const ESTADO: Record<EstadoCampo, { etiqueta: string; color: ColorAura }> = {
  PENDIENTE: { etiqueta: 'Pendiente', color: 'SIN_COLOR' },
  EN_CURSO: { etiqueta: 'En curso', color: 'AMARILLO' },
  EN_REVISION: { etiqueta: 'En revisión', color: 'VERDE' },
};
const SIN_TITULAR = 'Sin titular · cualquier técnico';

/**
 * Programación de visitas (§8.1, GAF-72), para Administrador y Supervisor, contra el API: lo que se programa aquí
 * lo ve el técnico en la agenda de la app Android (C10, C11). El titular es opcional (C12). La auditoría la registra
 * el servidor en cada alta, cambio y cancelación. `preseleccion` abre el formulario con cliente, sede y servicio ya
 * elegidos (desde el resumen del alta rápida).
 */
export function ProgramacionPage({ preseleccion }: { preseleccion?: PreseleccionVisita } = {}) {
  const hoy = fechaLocal();
  const [fechaAgenda, setFechaAgenda] = useState(hoy);
  const [aviso, setAviso] = useState<string | null>(null);
  const visitas = useVisitasDelDia(fechaAgenda);
  const tecnicos = useTecnicosProgramables();
  const agenda = visitas.data ?? [];
  const columnas: ColumnaTabla<VisitaProgramacion>[] = [
    { id: 'hora', etiqueta: 'Hora', valorOrden: (v) => v.hora, render: (v) => <time className="prog-fila__hora" dateTime={v.hora}>{v.hora}</time> },
    {
      id: 'sede', etiqueta: 'Cliente · sede', valorOrden: (v) => `${v.clienteCodigoCorto} · ${v.sedeNombre}`,
      render: (v) => (
        <>
          <strong>{v.clienteCodigoCorto}</strong> · {v.sedeNombre}
          {v.observaciones ? <p className="prog-fila__obs">{v.observaciones}</p> : null}
        </>
      ),
    },
    {
      id: 'servicio', etiqueta: 'Servicio', valorOrden: (v) => etiquetaTipoServicio(v.servicioTipo),
      render: (v) => etiquetaTipoServicio(v.servicioTipo),
    },
    {
      id: 'estado', etiqueta: 'Estado', valorOrden: (v) => ESTADO[v.estadoCampo].etiqueta,
      render: (v) => (
        <>
          <Badge color={ESTADO[v.estadoCampo].color}>{ESTADO[v.estadoCampo].etiqueta}</Badge>
          {v.origen === 'ATENCION_EN_SEDE' ? <span className="prog-fila__origen">Atención sin programar</span> : null}
        </>
      ),
    },
    {
      id: 'tecnico', etiqueta: 'Técnico titular', valorOrden: (v) => v.tecnicoTitularNombre ?? SIN_TITULAR,
      render: (v) => v.tecnicoTitularNombre ?? SIN_TITULAR,
    },
    {
      id: 'acciones', etiqueta: 'Acciones',
      render: (v) => <AccionesVisita visita={v} tecnicos={tecnicos.data ?? []} hoy={hoy} />,
    },
  ];

  return (
    <div className="prog-page">
      <TicketHeader
        code={`${agenda.length} VISITAS · ${fechaAgenda}`}
        title="Programación de visitas"
        meta="Un técnico activo solo puede abrir una inspección o sumarse a ella si es el titular de la visita, si ya participa en la inspección, si la visita no tiene titular o si es una atención en sede."
      />

      <div className="prog-page__cuerpo">
        <section aria-labelledby="prog-agenda-t">
          <div className="prog-agenda__cabecera">
            <h2 id="prog-agenda-t" className="prog-titulo">
              Agenda
            </h2>
            <label className="prog-fecha">
              <span>Ver agenda del</span>
              <input id="prog-fecha-agenda" type="date" value={fechaAgenda} onChange={(e) => setFechaAgenda(e.target.value)} />
            </label>
          </div>
          {visitas.isPending ? (
            <EstadoCargando mensaje="Cargando visitas…" />
          ) : visitas.isError ? (
            <EstadoError mensaje={mensajeDeError(visitas.error)} onReintentar={() => void visitas.refetch()} />
          ) : (
            <DataTable
              ariaLabel="Agenda de visitas"
              filas={agenda}
              clave={(v) => v.id}
              columnas={columnas}
              busqueda={{
                placeholder: 'Cliente, sede, servicio o técnico',
                textoBusqueda: (v) => `${v.clienteCodigoCorto} ${v.sedeNombre} ${etiquetaTipoServicio(v.servicioTipo)} ${v.tecnicoTitularNombre ?? SIN_TITULAR} ${v.hora}`,
              }}
              ordenInicial={{ columnaId: 'hora', direccion: 'asc' }}
              mensajeVacio={agenda.length ? 'Ninguna visita coincide con la búsqueda.' : 'No hay visitas programadas para esta fecha.'}
            />
          )}
        </section>

        <div className="prog-form">
          {aviso ? (
            <p className="prog-aviso" role="status">
              {aviso}
            </p>
          ) : null}
          {tecnicos.isError ? (
            <EstadoError mensaje={`No se pudieron cargar los técnicos. ${mensajeDeError(tecnicos.error)}`} onReintentar={() => void tecnicos.refetch()} />
          ) : null}
          <FormularioVisita
            hoy={hoy}
            tecnicos={tecnicos.data ?? []}
            cargandoTecnicos={tecnicos.isPending}
            preseleccion={preseleccion}
            onProgramada={(fecha, texto) => {
              setAviso(texto);
              setFechaAgenda(fecha);
            }}
          />
        </div>
      </div>
    </div>
  );
}
