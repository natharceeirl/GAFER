import type { Insumo } from '@gafer/contracts';
import { mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { useActualizarInsumo, useCrearInsumo, useInsumos } from '../api/use-insumos';
import { camposDeErrorInsumo, datosDeInsumo, type DatosInsumo } from '../model/insumo-mapper';
import { NuevoInsumoPage } from './NuevoInsumoPage';

interface Props {
  /** Insumo que se edita; sin él, el formulario da de alta uno nuevo. */
  insumo?: Insumo;
  onTerminar: (aviso: string) => void;
  onCancelar: () => void;
}

/** Conecta el formulario de insumo con el API: guarda, reparte los errores del servidor por campo y vuelve a la lista. */
export function InsumoFormulario({ insumo, onTerminar, onCancelar }: Props) {
  const catalogo = useInsumos();
  const crear = useCrearInsumo();
  const actualizar = useActualizarInsumo();
  const mutacion = insumo ? actualizar : crear;
  const errores = mutacion.error ? camposDeErrorInsumo(mutacion.error) : null;

  async function guardar(datos: DatosInsumo) {
    try {
      if (insumo) await actualizar.mutateAsync({ id: insumo.id, datos });
      else await crear.mutateAsync(datos);
    } catch (error) {
      toast.error(mensajeDeError(error));
      return;
    }
    const aviso = insumo ? 'Insumo actualizado.' : 'Insumo registrado.';
    toast.exito(aviso);
    onTerminar(aviso);
  }

  return (
    <NuevoInsumoPage
      inicial={insumo ? datosDeInsumo(insumo) : undefined}
      registrosExistentes={(catalogo.data ?? []).filter((i) => i.id !== insumo?.id).map((i) => i.registroDigesa)}
      enviando={mutacion.isPending}
      erroresServidor={errores?.campos}
      errorGeneral={errores?.general}
      onRegistrar={(datos) => void guardar(datos)}
      onCancelar={onCancelar}
    />
  );
}
