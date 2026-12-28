import { useState } from 'react';
import { vigenciaRegistro, type Insumo } from '@gafer/contracts';
import { FileCheck, FileText, FileWarning, Pencil, Power, PowerOff } from 'lucide-react';
import { fechaLocal } from '../../../shared/lib/fecha';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { Button } from '../../../shared/ui/atoms/Button';
import { ConfirmDialog } from '../../../shared/ui/molecules/ConfirmDialog';
import { DataTable } from '../../../shared/ui/molecules/DataTable';
import { EstadoCargando } from '../../cliente-expediente/components/EstadoConsulta';
import { useActivarInsumo, useDesactivarInsumo, useInsumos } from '../api/use-insumos';
import { useAbrirPdf } from '../api/use-almacenamiento';
import { AccionTabla } from '../components/AccionTabla';
import { ErrorLectura } from '../components/ErrorLectura';
import { etiquetaEstadoActivo, etiquetaPresentacion } from '../model/catalogos-etiquetas';

interface Props {
  onNuevo: () => void;
  onEditar: (insumo: Insumo) => void;
  /** Fecha de referencia (AAAA-MM-DD) para juzgar la vigencia del registro; por defecto, hoy. */
  hoy?: string;
  /** Registro recién guardado: va primero y resaltado. */
  resaltarId?: string | null;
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
export function InsumosSeccion({ onNuevo, onEditar, resaltarId = null, hoy = fechaLocal() }: Props) {
  const insumos = useInsumos();
  const activar = useActivarInsumo();
  const desactivar = useDesactivarInsumo();
  const abrir = useAbrirPdf();
  const [insumoPorDesactivar, setInsumoPorDesactivar] = useState<Insumo | null>(null);

  if (insumos.isPending) return <EstadoCargando mensaje="Cargando insumos…" />;
  if (insumos.isError) return <ErrorLectura error={insumos.error} recurso="los insumos" onReintentar={() => void insumos.refetch()} />;

  const ocupado = activar.isPending || desactivar.isPending;
  const error = activar.error ?? desactivar.error ?? abrir.error;

  function cambiarEstado(insumo: Insumo) {
    const activo = insumo.estado === 'ACTIVO';
    const mutacion = activo ? desactivar : activar;
    mutacion.mutate(insumo.id, {
      onSuccess: () => toast.exito(activo ? 'Insumo desactivado.' : 'Insumo activado.'),
      onError: (error) => toast.error(mensajeDeError(error)),
    });
  }

  return (
    <div className="mant-seccion mant-seccion--tabla">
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
      <DataTable
        resaltarId={resaltarId}
        recientes={{ valor: (i) => i.createdAt }}
        filas={insumos.data}
        clave={(i) => i.id}
        columnas={[
          { id: 'nombre', etiqueta: 'Producto', render: (i) => i.nombreComercial, valorOrden: (i) => i.nombreComercial },
          {
            id: 'principio',
            etiqueta: 'Principio activo',
            render: (i) => (
              <>
                {i.principioActivo}
                {i.concentracion && <small className="mant-tabla__detalle">Conc. {i.concentracion}</small>}
              </>
            ),
            valorOrden: (i) => i.principioActivo,
          },
          { id: 'presentacion', etiqueta: 'Presentación', render: (i) => etiquetaPresentacion(i.presentacion), valorOrden: (i) => etiquetaPresentacion(i.presentacion) },
          {
            id: 'digesa',
            etiqueta: 'N° DIGESA',
            render: (i) => (
              <span className="mant-tabla__mono">
                {i.registroDigesa}
                <AvisoVigencia insumo={i} hoy={hoy} />
              </span>
            ),
            valorOrden: (i) => i.registroDigesa,
          },
          { id: 'dosis', etiqueta: 'Dosis', render: (i) => i.dosisEstandar },
          {
            id: 'anexos',
            etiqueta: 'Anexos',
            render: (i) => {
              const resolucion = i.resolucionKey;
              return (
                <div className="mant-anexos">
                  <div className="dt-acciones">
                    <AccionTabla icono={FileText} etiqueta={`Ver ficha técnica de ${i.nombreComercial}`} disabled={abrir.isPending} onClick={() => abrir.mutate(i.fichaTecnicaKey)} />
                    <AccionTabla icono={FileWarning} etiqueta={`Ver hoja MSDS de ${i.nombreComercial}`} disabled={abrir.isPending} onClick={() => abrir.mutate(i.hojaMsdsKey)} />
                    {resolucion ? (
                      <AccionTabla icono={FileCheck} etiqueta={`Ver autorización DIGESA de ${i.nombreComercial}`} disabled={abrir.isPending} onClick={() => abrir.mutate(resolucion)} />
                    ) : null}
                  </div>
                  {!resolucion ? (
                    <span className="mant-estado mant-estado--warn" title="Falta la resolución directoral (spec §7.4); adjúntela al editar el insumo.">
                      Sin autorización DIGESA
                    </span>
                  ) : null}
                </div>
              );
            },
          },
          {
            id: 'estado',
            etiqueta: 'Estado',
            render: (i) => (
              <span className={`mant-estado mant-estado--${i.estado === 'ACTIVO' ? 'ok' : 'off'}`}>{etiquetaEstadoActivo(i.estado)}</span>
            ),
            valorOrden: (i) => etiquetaEstadoActivo(i.estado),
          },
          {
            id: 'acciones',
            etiqueta: 'Acciones',
            render: (i) => (
              <div className="dt-acciones">
                <AccionTabla icono={Pencil} etiqueta={`Editar insumo ${i.nombreComercial}`} disabled={ocupado} onClick={() => onEditar(i)} />
                <AccionTabla
                  icono={i.estado === 'ACTIVO' ? PowerOff : Power}
                  etiqueta={`${i.estado === 'ACTIVO' ? 'Desactivar' : 'Activar'} insumo ${i.nombreComercial}`}
                  disabled={ocupado}
                  onClick={() => i.estado === 'ACTIVO' ? setInsumoPorDesactivar(i) : cambiarEstado(i)}
                />
              </div>
            ),
          },
        ]}
        busqueda={{
          placeholder: 'Buscar por producto, principio activo o DIGESA…',
          textoBusqueda: (i) => [i.nombreComercial, i.principioActivo, i.registroDigesa, etiquetaPresentacion(i.presentacion), i.proveedor, etiquetaEstadoActivo(i.estado)].join(' '),
        }}
        ordenInicial={{ columnaId: 'digesa', direccion: 'desc' }}
        ariaLabel="Insumos"
        mensajeVacio={insumos.data.length ? 'No hay insumos que coincidan con la búsqueda.' : 'Todavía no hay insumos registrados.'}
      />
      {insumoPorDesactivar && (
        <ConfirmDialog
          abierto
          titulo={`Desactivar insumo ${insumoPorDesactivar.nombreComercial}`}
          mensaje="El insumo dejará de estar disponible para nuevos registros de consumo. Puede volver a activarlo desde esta lista."
          etiquetaConfirmar="Desactivar"
          variante="peligro"
          onCancelar={() => setInsumoPorDesactivar(null)}
          onConfirmar={() => {
            cambiarEstado(insumoPorDesactivar);
            setInsumoPorDesactivar(null);
          }}
        />
      )}
    </div>
  );
}
