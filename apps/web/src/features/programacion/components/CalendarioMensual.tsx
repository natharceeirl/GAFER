import { Button } from '../../../shared/ui/atoms/Button';
import { etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { etiquetaDia, etiquetaMes, primerDiaDelMes, semanasDelMes } from '../model/calendario';
import { ESTADOS_VISITA, type VisitaProgramacion } from '../model/programacion';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const VISITAS_VISIBLES = 3;

interface Props {
  mes: string;
  hoy: string;
  visitas: VisitaProgramacion[];
  onCambiarMes: (mes: string) => void;
  onElegirDia: (fecha: string) => void;
}

export function CalendarioMensual({ mes, hoy, visitas, onCambiarMes, onElegirDia }: Props) {
  const porDia = new Map<string, VisitaProgramacion[]>();
  for (const visita of visitas) {
    const delDia = porDia.get(visita.fecha);
    if (delDia) delDia.push(visita);
    else porDia.set(visita.fecha, [visita]);
  }
  for (const delDia of porDia.values()) delDia.sort((a, b) => a.hora.localeCompare(b.hora));

  return (
    <>
      <div className="prog-agenda__cabecera">
        <h3 id="prog-mes-t" className="prog-calendario__mes" aria-live="polite">{etiquetaMes(mes)}</h3>
        <div className="prog-controles" role="group" aria-label="Navegación mensual">
          <Button type="button" variant="secondary" onClick={() => onCambiarMes(primerDiaDelMes(mes, -1))}>Mes anterior</Button>
          <Button type="button" variant="secondary" onClick={() => onCambiarMes(primerDiaDelMes(hoy))}>Hoy</Button>
          <Button type="button" variant="secondary" onClick={() => onCambiarMes(primerDiaDelMes(mes, 1))}>Mes siguiente</Button>
        </div>
      </div>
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
                  if (!fecha) return <td key={columna} />;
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
                        {delDia.slice(0, VISITAS_VISIBLES).map((visita) => (
                          <span key={visita.id} className="prog-calendario__visita" data-estado={visita.estadoCampo}>
                            <strong><time dateTime={visita.hora}>{visita.hora}</time> {visita.clienteCodigoCorto}</strong>
                            <span>{etiquetaTipoServicio(visita.servicioTipo)} · {ESTADOS_VISITA[visita.estadoCampo].etiqueta}</span>
                          </span>
                        ))}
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
