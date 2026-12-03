import { useState, type ChangeEvent } from 'react';
import { mensajeDeError } from '../../../shared/api/errores';
import { useSubirImagenPlano } from '../api/use-mapa';
import { errorDeImagenPlano } from '../model/imagen-plano';

interface Props {
  proyectoId: string;
  planoId: string;
  tieneImagen: boolean;
}

/**
 * Sube o reemplaza la imagen de fondo del plano (GAF-101): un plano dibujado en Office exportado como PNG o JPEG,
 * o una captura satelital, de hasta 10 MB. Reemplazarla no borra la anterior: las visitas pasadas la conservan.
 */
export function SubirImagenPlano({ proyectoId, planoId, tieneImagen }: Props) {
  const subir = useSubirImagenPlano();
  const [rechazo, setRechazo] = useState<string | null>(null);
  const texto = tieneImagen ? 'Reemplazar imagen del plano' : 'Subir imagen del plano';

  function elegir(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    const motivo = errorDeImagenPlano(archivo);
    setRechazo(motivo);
    if (motivo) return;
    subir.mutate({ proyectoId, planoId, archivo });
  }

  const error = rechazo ?? (subir.isError ? mensajeDeError(subir.error) : null);

  return (
    <div className="mapa-imagen">
      <label className="mapa-imagen__archivo">
        <span>{subir.isPending ? 'Subiendo imagen…' : texto}</span>
        <input type="file" accept="image/png,image/jpeg" aria-label={texto} onChange={elegir} disabled={subir.isPending} />
      </label>
      <span className="mapa-terreno__ayuda">PNG o JPEG, hasta 10 MB.</span>
      {error ? (
        <div className="mapa-aviso mapa-aviso--error" role="alert">
          <p>{error}</p>
        </div>
      ) : null}
    </div>
  );
}
