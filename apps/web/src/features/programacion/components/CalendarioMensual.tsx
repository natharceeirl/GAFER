import { ChevronLeft, ChevronRight, Circle, CircleAlert, CircleCheck, CircleDot, type LucideIcon } from 'lucide-react';
import { BotonIcono } from '../../../shared/ui/atoms/BotonIcono';
import { Button } from '../../../shared/ui/atoms/Button';
import { etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { etiquetaDia, etiquetaMes, primerDiaDelMes, semanasDelMes } from '../model/calendario';
import { estadoEnCalendario, ESTADOS_VISITA, type EstadoEnCalendario, type VisitaProgramacion } from '../model/programacion';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const VISITAS_VISIBLES = 3;
const ESTADOS: Array<{ id: EstadoEnCalendario; etiqueta: string; icono: LucideIcon }> = [
  { id: 'ATRASADA', etiqueta: 'Atrasada', icono: CircleAlert },
  { id: 'PENDIENTE', etiqueta: ESTADOS_VISITA.PENDIENTE.etiqueta, icono: Circle },
  { id: 'EN_CURSO', etiqueta: ESTADOS_VISITA.EN_CURSO.etiqueta, icono: CircleDot },
  { id: 'EN_REVISION', etiqueta: ESTADOS_VISITA.EN_REVISION.etiqueta, icono: CircleCheck },
];

interface Props {
  mes: string;
  hoy: string;
  visitas: VisitaProgramacion[];
  onElegirDia: (fecha: string) => void;
}

/** Mes que se ve y botones para cambiarlo; da nombre a la tabla del calendario. */
export function NavegacionMes({ mes, hoy, onCambiarMes }: { mes: string; hoy: string; onCambiarMes: (mes: string) => void }) {
  return (
    <div className="prog-barra__grupo" role="group" aria-label="Navegación mensual">
      <BotonIcono icono={ChevronLeft} etiqueta="Mes anterior" onClick={() => onCambiarMes(primerDiaDelMes(mes, -1))} />
      <BotonIcono icono={ChevronRight} etiqueta="Mes siguiente" onClick={() => onCambiarMes(primerDiaDelMes(mes, 1))} />
      <h3 id="prog-mes-t" className="prog-calendario__mes" aria-live="polite">{etiquetaMes(mes)}</h3>
      <Button type="button" variant="secondary" className="prog-barra__hoy" onClick={() => onCambiarMes(primerDiaDelMes(hoy))}>Hoy</Button>
    </div>
  );
}

export function CalendarioMensual({ mes, hoy, visitas, onElegirDia }: Props) {
  const porDia = new Map<string, VisitaProgramacion[]>();
  for (const visita of visitas) {
    const delDia = porDia.get(visita.fecha);
    if (delDia) delDia.push(visita);
    else porDia.set(visita.fecha, [visita]);
  }
  for (const delDia of porDia.values()) delDia.sort((a, b) => a.hora.localeCompare(b.hora));

  const presentes = ESTADOS.map((e) => ({ ...e, cantidad: visitas.filter((v) => estadoEnCalendario(v, hoy) === e.id).length })).filter((e) => e.cantidad > 0);

  return (
    <>
      {presentes.length > 0 ? (
        <ul className="prog-leyenda" aria-label="Visitas del mes por estado">
          {presentes.map(({ id, etiqueta, icono: Icono, cantidad }) => (
            <li key={id} data-estado={id}>
              <Icono size={14} aria-hidden="true" />
              {etiqueta}
              <b>{cantidad}</b>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="prog-calendario__scroll">
        <table className="prog-calendario" aria-labelledby="prog-mes-t">
          <thead>
            <tr>
              {DIAS.map((dia) => <th key={dia} scope="col">{dia}</th>)}
            </tr>
          </thead>
          <tbody>
            {semanasDelMes(mes).map((semana, fila) => (
              <tr key={fila}>
                {semana.map((fecha, columna) => {
                  if (!fecha) return <td key={columna} className="prog-calendario__fuera" />;
                  const delDia = porDia.get(fecha) ?? [];
                  const restantes = delDia.length - VISITAS_VISIBLES;
                  const total = `${delDia.length} ${delDia.length === 1 ? 'visita' : 'visitas'}`;
                  return (
                    <td key={columna}>
                      <button
                        type="button"
                        className="prog-calendario__dia"
                        aria-current={fecha === hoy ? 'date' : undefined}
                        aria-label={`${etiquetaDia(fecha)}, ${total}`}
                        onClick={() => onElegirDia(fecha)}
                      >
                        <time className="prog-calendario__numero" dateTime={fecha}>{Number(fecha.slice(8))}</time>
                        {delDia.slice(0, VISITAS_VISIBLES).map((visita) => {
                          const estado = ESTADOS.find((e) => e.id === estadoEnCalendario(visita, hoy))!;
                          const detalle = `${etiquetaTipoServicio(visita.servicioTipo)} · ${estado.etiqueta}`;
                          return (
                            <span
                              key={visita.id}
                              className="prog-calendario__visita"
                              data-estado={estado.id}
                              title={`${visita.hora} ${visita.clienteCodigoCorto} · ${visita.sedeNombre}\n${detalle}`}
                            >
                              <estado.icono size={12} aria-hidden="true" />
                              <time dateTime={visita.hora}>{visita.hora}</time>{' '}
                              <strong className="prog-calendario__cliente">{visita.clienteCodigoCorto}</strong>{' '}
                              <abbr>{visita.servicioTipo}</abbr>
                              <span className="prog-oculto">{estado.etiqueta}</span>
                            </span>
                          );
                        })}
                        {restantes > 0 ? <span className="prog-calendario__restantes">+{restantes} más</span> : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
