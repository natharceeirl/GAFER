import { vigenciaRegistro, type Insumo } from '@gafer/contracts';
import { fechaLocal } from '../../../shared/lib/fecha';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActivarInsumo, useDesactivarInsumo, useInsumos } from '../api/use-insumos';
import { useAbrirPdf } from '../api/use-almacenamiento';
import { ErrorLectura } from '../components/ErrorLectura';
import { etiquetaEstadoActivo, etiquetaPresentacion } from '../model/catalogos-etiquetas';

interface Props {
  onNuevo: () => void;
  onEditar: (insumo: Insumo) => void;
  /** Fecha de referencia (AAAA-MM-DD) para juzgar la vigencia del registro; por defecto, hoy. */
  hoy?: string;
}

const VIGENCIA = {
  VENCIDO: { texto: 'Registro vencido', clase: 'vencido', titulo: 'Venció el' },
  POR_VENCER: { texto: 'Registro por vencer', clase: 'warn', titulo: 'Vence el' },
  VIGENTE: { texto: 'Vigente', clase: 'ok', titulo: 'Vence el' },
} as const;

/** Aviso de vigencia del registro sanitario (vale tres años); sin fecha no se muestra nada. */
function AvisoVigencia({ insumo, hoy }: { insumo: Insumo; hoy: string }) {
  const estado = vigenciaRegistro(insumo.fechaVencimientoRegistro, hoy);
  if (estado === 'SIN_FECHA') return null;
  const v = VIGENCIA[estado];
  return (
    <span className={`mant-vigencia mant-estado mant-estado--${v.clase}`} title={`${v.titulo} ${insumo.fechaVencimientoRegistro}`}>
      {v.texto}
    </span>
  );
}

/** Catálogo de insumos (§7.5): consulta, alta, edición, activación y acceso a la ficha técnica y la MSDS de cada uno. */
export function InsumosSeccion({ onNuevo, onEditar, hoy = fechaLocal() }: Props) {
  const insumos = useInsumos();
  const activar = useActivarInsumo();
  const desactivar = useDesactivarInsumo();
  const abrir = useAbrirPdf();

  if (insumos.isPending) return <EstadoCargando mensaje="Cargando insumos…" />;
  if (insumos.isError) return <ErrorLectura error={insumos.error} recurso="los insumos" onReintentar={() => void insumos.refetch()} />;

  const ocupado = activar.isPending || desactivar.isPending;
  const error = activar.error ?? desactivar.error ?? abrir.error;

  return (
    <div className="mant-seccion">
      <div className="mant-barra">
        <p className="mant-barra__texto">
          La ficha técnica y la MSDS de cada insumo se anexan solas al PDF cuando el insumo se consume (decisión C14).
        </p>
        <Button type="button" variant="primary" onClick={onNuevo}>
          Nuevo insumo
        </Button>
      </div>
      {error ? (
        <p className="mant-aviso mant-aviso--error" role="alert">
          {mensajeDeError(error)}
        </p>
      ) : null}
      {insumos.data.length === 0 ? (
        <p className="clientes-page__vacio">Todavía no hay insumos registrados.</p>
      ) : (
        <table className="mant-tabla tabular">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Principio activo</th>
              <th>Presentación</th>
              <th>Conc.</th>
              <th>N° DIGESA</th>
              <th>Dosis estándar</th>
              <th title="Se adjuntan solos al PDF cuando el insumo se consume (decisión C14)">Anexos del PDF</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {insumos.data.map((i) => (
              <tr key={i.id} className={i.estado === 'INACTIVO' ? 'mant-fila--inactiva' : undefined}>
                <td>{i.nombreComercial}</td>
                <td>{i.principioActivo}</td>
                <td>{etiquetaPresentacion(i.presentacion)}</td>
                <td>{i.concentracion}</td>
                <td className="mant-tabla__mono">
                  {i.registroDigesa}
                  <AvisoVigencia insumo={i} hoy={hoy} />
                </td>
                <td>{i.dosisEstandar}</td>
                <td className="mant-tabla__anexos">
                  <button type="button" className="mant-enlace" aria-label={`Ver ficha técnica de ${i.nombreComercial}`} disabled={abrir.isPending} onClick={() => abrir.mutate(i.fichaTecnicaKey)}>
                    Ficha técnica
                  </button>
                  {' · '}
                  <button type="button" className="mant-enlace" aria-label={`Ver hoja MSDS de ${i.nombreComercial}`} disabled={abrir.isPending} onClick={() => abrir.mutate(i.hojaMsdsKey)}>
                    MSDS
                  </button>
                  {' · '}
                  {i.resolucionKey ? (
                    <button
                      type="button"
                      className="mant-enlace"
                      aria-label={`Ver autorización DIGESA de ${i.nombreComercial}`}
                      disabled={abrir.isPending}
                      onClick={() => abrir.mutate(i.resolucionKey as string)}
                    >
                      Resolución
                    </button>
                  ) : (
                    <span className="mant-estado mant-estado--warn" title="Falta la resolución directoral (spec §7.4); adjúntela al editar el insumo.">
                      Sin autorización DIGESA
                    </span>
                  )}
                </td>
                <td>
                  <span className={`mant-estado mant-estado--${i.estado === 'ACTIVO' ? 'ok' : 'off'}`}>{etiquetaEstadoActivo(i.estado)}</span>
                </td>
                <td>
                  <div className="mant-acciones">
                    <button type="button" className="mant-enlace" aria-label={`Editar insumo ${i.nombreComercial}`} disabled={ocupado} onClick={() => onEditar(i)}>
                      Editar
                    </button>
                    {i.estado === 'ACTIVO' ? (
                      <button type="button" className="mant-enlace" aria-label={`Desactivar insumo ${i.nombreComercial}`} disabled={ocupado} onClick={() => desactivar.mutate(i.id)}>
                        Desactivar
                      </button>
                    ) : (
                      <button type="button" className="mant-enlace" aria-label={`Activar insumo ${i.nombreComercial}`} disabled={ocupado} onClick={() => activar.mutate(i.id)}>
                        Activar
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
