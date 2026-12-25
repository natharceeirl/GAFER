import { useState } from 'react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { PerforatedDivider } from '../../../shared/ui/molecules/PerforatedDivider';
import { mensajeDeError } from '../../../shared/api/errores';
import { fechaLocal } from '../../../shared/lib/fecha';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useTecnicosProgramables, useVisitasDelDia } from '../api/use-programacion';
import { FilaVisita } from '../components/FilaVisita';
import { FormularioVisita } from '../components/FormularioVisita';
import type { PreseleccionVisita } from '../model/programacion';
import './programacion-page.css';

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
          ) : agenda.length === 0 ? (
            <p className="prog-vacio">No hay visitas programadas para esta fecha.</p>
          ) : (
            <ul className="prog-lista">
              {agenda.map((v, i) => (
                <li key={v.id}>
                  <FilaVisita visita={v} tecnicos={tecnicos.data ?? []} hoy={hoy} />
                  {i < agenda.length - 1 && <PerforatedDivider />}
                </li>
              ))}
            </ul>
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
