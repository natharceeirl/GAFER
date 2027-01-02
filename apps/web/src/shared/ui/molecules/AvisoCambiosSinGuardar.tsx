import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { registrarAviso, type SalidaPedida } from '../../lib/cambios-sin-guardar';
import { ConfirmDialog } from './ConfirmDialog';

/** El único aviso de cambios sin guardar de la web: lo abre `confirmarSalida`. Se monta una vez, en el armazón. */
export function AvisoCambiosSinGuardar() {
  const [salida, setSalida] = useState<SalidaPedida | null>(null);
  useEffect(() => registrarAviso(setSalida), []);

  return (
    <ConfirmDialog
      abierto={salida !== null}
      titulo="Hay cambios sin guardar"
      mensaje={salida?.mensaje ?? 'Si sale de esta pantalla se perderá lo que escribió.'}
      etiquetaConfirmar="Descartar cambios"
      etiquetaCancelar="Seguir editando"
      variante="peligro"
      onCancelar={() => setSalida(null)}
      onConfirmar={() => {
        // Primero se cierra el aviso, que devuelve el foco; después sale, y la pantalla lo lleva a donde corresponda.
        flushSync(() => setSalida(null));
        salida?.continuar();
      }}
    />
  );
}
