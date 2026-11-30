import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi } from '../../../shared/api/errores';

/** Aviso de que una consulta del mapa está en curso. */
export function CargandoMapa({ mensaje }: { mensaje: string }) {
  return (
    <p className="mapa-aviso" role="status">
      {mensaje}
    </p>
  );
}

interface ErrorLecturaMapaProps {
  error: unknown;
  /** Lo que no se pudo leer, con su artículo ("los planos"): completa el aviso de permiso. */
  recurso: string;
  onReintentar: () => void;
}

/** Error de lectura: un 403 no se arregla reintentando, así que solo se explica; el resto ofrece reintentar. */
export function ErrorLecturaMapa({ error, recurso, onReintentar }: ErrorLecturaMapaProps) {
  if (error instanceof ErrorApi && error.tipo === 'prohibido') {
    return (
      <p className="mapa-aviso mapa-aviso--error" role="alert">
        No tiene permiso para ver {recurso}. Si lo necesita, pídalo al Administrador.
      </p>
    );
  }
  return (
    <div className="mapa-aviso mapa-aviso--error" role="alert">
      <p>{error instanceof ErrorApi ? error.message : 'No se pudo cargar la información.'}</p>
      <Button type="button" variant="secondary" onClick={onReintentar}>
        Reintentar
      </Button>
    </div>
  );
}
