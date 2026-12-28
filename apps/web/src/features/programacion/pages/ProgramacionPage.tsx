import { useRef, useState } from 'react';
import { Badge } from '../../../shared/ui/atoms/Badge';
import { Button } from '../../../shared/ui/atoms/Button';
import { DataTable, type ColumnaTabla } from '../../../shared/ui/molecules/DataTable';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { mensajeDeError } from '../../../shared/api/errores';
import { fechaLocal } from '../../../shared/lib/fecha';
import { EstadoCargando, EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { useTecnicosProgramables, useVisitasDelDia, useVisitasDelMes } from '../api/use-programacion';
import { AccionesVisita } from '../components/AccionesVisita';
import { CalendarioMensual } from '../components/CalendarioMensual';
import { FormularioVisita } from '../components/FormularioVisita';
import { primerDiaDelMes, ultimoDiaDelMes } from '../model/calendario';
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
  const [aviso, setAviso] = useState<string | null>(null);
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
        code={mensual ? `${visitasMes.data?.length ?? 0} VISITAS · ${mes.slice(0, 7)}` : `${agenda.length} VISITAS · ${fechaAgenda}`}
        title="Programación de visitas"
        meta="Un técnico activo solo puede abrir una inspección o sumarse a ella si es el titular de la visita, si ya participa en la inspección, si la visita no tiene titular o si es una atención en sede."
      />

      <div className="prog-page__cuerpo">
        <section aria-labelledby="prog-agenda-t">
          <div className="prog-agenda__cabecera">
            <h2 id="prog-agenda-t" className="prog-titulo">
              Agenda
            </h2>
            <div className="prog-controles" role="group" aria-label="Vista de agenda">
              <Button type="button" variant="secondary" aria-pressed={!mensual} onClick={() => setMensual(false)}>Vista diaria</Button>
              <Button type="button" variant="secondary" aria-pressed={mensual} onClick={() => setMensual(true)}>Calendario mensual</Button>
            </div>
            {!mensual ? (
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
            ) : null}
          </div>
          {mensual ? (
            <>
              <CalendarioMensual mes={mes} hoy={hoy} visitas={visitasMes.data ?? []} onCambiarMes={setMes} onElegirDia={elegirDia} />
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
            fecha={fechaFormulario}
            onCambiarFecha={setFechaFormulario}
            tecnicos={tecnicos.data ?? []}
            cargandoTecnicos={tecnicos.isPending}
            preseleccion={preseleccion}
            onProgramada={(fecha, texto) => {
              setAviso(texto);
              setFechaAgenda(fecha);
              setMes(primerDiaDelMes(fecha));
            }}
          />
        </div>
      </div>
    </div>
  );
}
