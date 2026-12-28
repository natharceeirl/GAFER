import { useRef, useState, type ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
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
  const campo = useRef<HTMLInputElement>(null);
  const [rechazo, setRechazo] = useState<string | null>(null);
  const texto = tieneImagen ? 'Reemplazar imagen' : 'Subir imagen';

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
    <>
      <Button type="button" variant="secondary" onClick={() => campo.current?.click()} disabled={subir.isPending}>
        <Upload size={16} aria-hidden="true" />
        {subir.isPending ? 'Subiendo imagen…' : texto}
      </Button>
      <input
        ref={campo}
        type="file"
        accept="image/png,image/jpeg"
        aria-label={`${texto} del plano`}
        onChange={elegir}
        disabled={subir.isPending}
        hidden
      />
      {error ? (
        <div className="mapa-aviso mapa-aviso--error mapa-barra__error" role="alert">
          <p>{error}</p>
        </div>
      ) : null}
    </>
  );
}
