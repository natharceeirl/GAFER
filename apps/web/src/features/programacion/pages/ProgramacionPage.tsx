import { useRef, useState } from 'react';
import { Badge } from '../../../shared/ui/atoms/Badge';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { mensajeDeError } from '../../../shared/api/errores';
import { fechaCorta, fechaLocal } from '../../../shared/lib/fecha';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { useTecnicosProgramables, useVisitasDelDia, useVisitasDelMes } from '../api/use-programacion';
import { AccionesVisita } from '../components/AccionesVisita';
import { CalendarioMensual, NavegacionMes } from '../components/CalendarioMensual';
import { FormularioVisita } from '../components/FormularioVisita';
import { etiquetaMes, primerDiaDelMes, ultimoDiaDelMes } from '../model/calendario';
import { ESTADOS_VISITA, type PreseleccionVisita, type VisitaProgramacion } from '../model/programacion';
import './programacion-page.css';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';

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
  const [fechaFormulario, setFechaFormulario] = useState(hoy);
  const [mes, setMes] = useState(() => primerDiaDelMes(hoy));
  const [mensual, setMensual] = useState(false);
  const enfocarFechaAgenda = useRef(false);
  const visitas = useVisitasDelDia(fechaAgenda, !mensual);
  const visitasMes = useVisitasDelMes(mes, ultimoDiaDelMes(mes), mensual);
  const tecnicos = useTecnicosProgramables();
  const agenda = visitas.data ?? [];

  function elegirDia(fecha: string) {
    setFechaAgenda(fecha);
    setFechaFormulario(fecha < hoy ? hoy : fecha);
    enfocarFechaAgenda.current = true;
    setMensual(false);
  }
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
      id: 'estado', etiqueta: 'Estado', valorOrden: (v) => ESTADOS_VISITA[v.estadoCampo].etiqueta,
      render: (v) => (
        <>
          <Badge color={ESTADOS_VISITA[v.estadoCampo].color}>{ESTADOS_VISITA[v.estadoCampo].etiqueta}</Badge>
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
        code={mensual ? `${visitasMes.data?.length ?? 0} VISITAS · ${etiquetaMes(mes).toUpperCase()}` : `${agenda.length} VISITAS · ${fechaCorta(fechaAgenda).toUpperCase()}`}
        title="Programación de visitas"
        meta="Un técnico activo solo puede abrir una inspección o sumarse a ella si es el titular de la visita, si ya participa en la inspección, si la visita no tiene titular o si es una atención en sede."
      />

      <div className="prog-page__cuerpo">
        <section aria-labelledby="prog-agenda-t">
          <h2 id="prog-agenda-t" className="prog-oculto">Agenda</h2>
          <div className="prog-barra">
            {mensual ? (
              <NavegacionMes mes={mes} hoy={hoy} onCambiarMes={setMes} />
            ) : (
              <div className="prog-fecha">
                <label htmlFor="prog-fecha-agenda">Ver agenda del</label>
                <CampoFecha
                  id="prog-fecha-agenda"
                  valor={fechaAgenda}
                  atajos={['hoy']}
                  inputRef={(input) => {
                    if (input && enfocarFechaAgenda.current) {
                      enfocarFechaAgenda.current = false;
                      input.focus();
                    }
                  }}
                  onCambiar={(fecha) => {
                    setFechaAgenda(fecha);
                    if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) setMes(primerDiaDelMes(fecha));
                  }}
                />
              </div>
            )}
            <div className="prog-vista" role="group" aria-label="Vista de agenda">
              <button type="button" aria-label="Vista diaria" aria-pressed={!mensual} onClick={() => setMensual(false)}>Diaria</button>
              <button type="button" aria-label="Calendario mensual" aria-pressed={mensual} onClick={() => setMensual(true)}>Mensual</button>
            </div>
          </div>
          {mensual ? (
            <>
              <CalendarioMensual mes={mes} hoy={hoy} visitas={visitasMes.data ?? []} onElegirDia={elegirDia} />
              {visitasMes.isPending ? <EstadoCargando mensaje="Cargando visitas del mes…" /> : null}
              {visitasMes.isError ? <EstadoError mensaje={mensajeDeError(visitasMes.error)} onReintentar={() => void visitasMes.refetch()} /> : null}
            </>
          ) : visitas.isPending ? (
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
          {tecnicos.isError ? (
            <EstadoError mensaje={`No se pudieron cargar los técnicos. ${mensajeDeError(tecnicos.error)}`} onReintentar={() => void tecnicos.refetch()} />
          ) : null}
          <FormularioVisita
            hoy={hoy}
            fecha={fechaFormulario}
            onCambiarFecha={setFechaFormulario}
            tecnicos={tecnicos.data ?? []}
            cargandoTecnicos={tecnicos.isPending}
            preseleccion={preseleccion}
            onProgramada={(fecha) => {
              setFechaAgenda(fecha);
              setMes(primerDiaDelMes(fecha));
            }}
          />
        </div>
      </div>
    </div>
  );
}
