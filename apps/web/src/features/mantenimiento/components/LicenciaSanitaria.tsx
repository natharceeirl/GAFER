import { useState, type FormEvent } from 'react';
import { mensajeDeError } from '../../../shared/api/errores';
import { Button } from '../../../shared/ui/atoms/Button';
import { Bloque } from '../../../shared/ui/molecules/FormFields';
import { useActualizarConfiguracion } from '../api/use-configuracion';
import { CampoPdf } from './CampoPdf';
import { toast } from '../../../shared/lib/toast';
import { useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

export function LicenciaSanitaria({ claveGuardada }: { claveGuardada: string }) {
  const [cambio, setCambio] = useState<string>();
  const [subiendo, setSubiendo] = useState(false);
  const guardar = useActualizarConfiguracion();
  const clave = cambio ?? claveGuardada;
  const hayCambios = clave !== claveGuardada;
  useAvisarCambios(hayCambios);
  const ocupado = subiendo || guardar.isPending;

  function cambiarClave(nueva?: string) {
    setCambio(nueva);
    guardar.reset();
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado || !hayCambios) return;
    guardar.mutate({ parametros: { empresa: { resolucionSanitariaKey: clave || null } } }, {
      onSuccess: () => {
        toast.exito(clave ? 'Licencia sanitaria guardada.' : 'Licencia sanitaria retirada.');
        setCambio(undefined);
      },
    });
  }

  return (
    <form className="mant-director" onSubmit={enviar} aria-label="Licencia sanitaria">
      <Bloque titulo="Licencia sanitaria">
        <CampoPdf
          id="licencia-sanitaria-pdf"
          etiqueta="PDF de la licencia sanitaria (máximo 10 MB)"
          carpeta="resolucion-sanitaria"
          clave={clave}
          claveGuardada={claveGuardada}
          onCambiar={cambiarClave}
          onSubiendoCambio={setSubiendo}
          nombreDescarga="resolucion-sanitaria.pdf"
          deshabilitado={guardar.isPending}
        />
        {hayCambios && !clave && (
          <p className="ff-campo--completo" role="status">
            Guarde el cambio para retirar la licencia.
          </p>
        )}
      </Bloque>
      {guardar.isError && <p className="mant-aviso mant-aviso--error" role="alert">{mensajeDeError(guardar.error)}</p>}
      <div className="mant-director__acciones">
        {claveGuardada && clave && (
          <Button type="button" variant="secondary" disabled={ocupado} onClick={() => cambiarClave('')}>Quitar PDF</Button>
        )}
        {hayCambios && (
          <Button type="button" variant="secondary" disabled={ocupado} onClick={() => cambiarClave()}>Cancelar cambio</Button>
        )}
        <Button type="submit" variant="primary" disabled={ocupado || !hayCambios}>
          {guardar.isPending ? 'Guardando…' : 'Guardar licencia sanitaria'}
        </Button>
      </div>
    </form>
  );
}
