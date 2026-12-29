import type { Personal } from '@gafer/contracts';
import { toast } from '../../../shared/lib/toast';
import { useActualizarPersonal, useCrearPersonal, usePersonal } from '../api/use-personal';
import { camposDeErrorPersonal, datosDePersonal, type DatosPersonal } from '../model/personal-mapper';
import { NuevoPersonalPage } from './NuevoPersonalPage';

interface Props {
  /** Persona que se edita; sin ella, el formulario da de alta una nueva. */
  persona?: Personal;
  /** Vuelve a la lista con el id guardado, para mostrarlo primero y resaltado. */
  onTerminar: (aviso: string, id: string) => void;
  onCancelar: () => void;
}

/** Conecta el formulario de personal con el API: guarda, reparte los errores del servidor por campo y vuelve a la lista. */
export function PersonalFormulario({ persona, onTerminar, onCancelar }: Props) {
  const lista = usePersonal();
  const crear = useCrearPersonal();
  const actualizar = useActualizarPersonal();
  const mutacion = persona ? actualizar : crear;
  const errores = mutacion.error ? camposDeErrorPersonal(mutacion.error) : null;
  const otros = (lista.data ?? []).filter((p) => p.id !== persona?.id);

  async function guardar(datos: DatosPersonal) {
    let id: string;
    try {
      if (persona) {
        await actualizar.mutateAsync({ id: persona.id, datos });
        id = persona.id;
      } else {
        id = (await crear.mutateAsync(datos)).id;
      }
    } catch {
      // El error queda en el formulario (junto al campo o en el resumen): no se repite en un toast.
      return;
    }
    const aviso = persona ? 'Datos de la persona actualizados.' : 'Persona registrada.';
    toast.exito(aviso);
    onTerminar(aviso, id);
  }

  return (
    <NuevoPersonalPage
      inicial={persona ? datosDePersonal(persona) : undefined}
      existentes={{ dnis: otros.map((p) => p.dni), usuarios: otros.flatMap((p) => (p.usuario ? [p.usuario] : [])) }}
      enviando={mutacion.isPending}
      erroresServidor={errores?.campos}
      errorGeneral={errores?.general}
      onRegistrar={(datos) => void guardar(datos)}
      onCancelar={onCancelar}
    />
  );
}
