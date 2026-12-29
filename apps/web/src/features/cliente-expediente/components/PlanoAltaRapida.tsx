import { useEffect, useState } from 'react';
import { AltaFormLayout } from './AltaForm';
import { PasosAltaRapida } from './PasosAltaRapida';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { SelectorArchivo } from '../../../shared/ui/molecules/SelectorArchivo';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { useCrearPlano, useSubirImagenPlano } from '../../mapa-murino/api/use-mapa';
import type { PlanoVista } from '../../mapa-murino/model/mapa-mapper';
import { erroresDelPlano, NOMBRE_PLANO_INICIAL } from '../model/alta-rapida';
import './pasos-alta-rapida.css';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  codigoCliente: string;
  proyectoId: string;
  nombreSede: string;
  /** Plano guardado (con el aviso para el resumen) u omitido (`null`). */
  onListo: (aviso: string | null) => void;
  onVolverLista: () => void;
  onVerExpediente: () => void;
}

/** Los 400 traen un mensaje por campo; el resto un único mensaje listo para mostrar. */
function mensajesDe(error: unknown): string {
  return error instanceof ErrorApi ? error.mensajes.join(' ') : mensajeDeError(error);
}

/**
 * Paso opcional tras registrar un servicio de desratización: el plano del local (imagen PNG o JPEG) que sirve de fondo del mapa
 * murino. Se crea el plano y se sube su imagen con el mismo flujo de Mapa murino, donde se puede cambiar después.
 */
export function PlanoAltaRapida({ codigoCliente, proyectoId, nombreSede, onListo, onVolverLista, onVerExpediente }: Props) {
  const crear = useCrearPlano();
  const subir = useSubirImagenPlano();
  const [nombre, setNombre] = useState(NOMBRE_PLANO_INICIAL);
  const [archivo, setArchivo] = useState<File | null>(null);
  useCambiosSinGuardar([nombre, archivo?.name]);
  const [miniatura, setMiniatura] = useState<string | null>(null);
  const [intentado, setIntentado] = useState(false);
  /** Plano ya creado: si la subida de la imagen falla, reintentar no crea otro plano. */
  const [plano, setPlano] = useState<PlanoVista | null>(null);

  useEffect(() => {
    if (!archivo || typeof URL.createObjectURL !== 'function') {
      setMiniatura(null);
      return;
    }
    const url = URL.createObjectURL(archivo);
    setMiniatura(url);
    return () => URL.revokeObjectURL(url);
  }, [archivo]);

  const errores = erroresDelPlano(nombre, archivo);
  const visibles = intentado ? errores : {};
  const enviando = crear.isPending || subir.isPending;
  const errorServidor = crear.isError ? mensajesDe(crear.error) : subir.isError ? mensajesDe(subir.error) : null;

  async function guardar() {
    setIntentado(true);
    if (enviando || Object.keys(errores).length > 0 || !archivo) return;
    try {
      const destino = plano ?? (await crear.mutateAsync({ proyectoId, datos: { nombre, puntos: [], cerrado: false } }));
      setPlano(destino);
      await subir.mutateAsync({ proyectoId, planoId: destino.id, archivo });
      onListo(`Plano ${destino.nombre} registrado con su imagen. Puede cambiarlo después en Mapa murino.`);
    } catch {
      // El error queda en la mutación y se muestra arriba del formulario.
    }
  }

  const formulario = (
    <AltaFormLayout
      code={`PLANO DEL LOCAL · ${codigoCliente} · ${nombreSede}`}
      title="Plano del local"
      meta="Desratización · la imagen es el fondo del mapa murino; se carga una vez y se puede cambiar después en Mapa murino"
      textoConfirmar="Guardar plano"
      textoCancelar="Omitir, lo cargaré después"
      mostrarVolver={false}
      cantidadErrores={Object.keys(errores).length}
      mostrarErrores={intentado}
      enviando={enviando}
      errorGeneral={errorServidor}
      onSubmit={() => void guardar()}
      onCancelar={() => onListo(null)}
    >
      <Bloque titulo="Plano">
        <Campo id="alta-plano-nombre" label="Nombre del plano" error={visibles.nombre} ancho="completo">
          <input
            {...ariaError('alta-plano-nombre', visibles.nombre)}
            type="text"
            maxLength={100}
            value={nombre}
            disabled={plano !== null}
            onChange={(e) => setNombre(e.target.value)}
          />
        </Campo>
        <Campo
          id="alta-plano-imagen"
          label="Imagen del plano"
          error={visibles.archivo}
          ayuda="PNG o JPEG, hasta 10 MB: un plano exportado de Office o una captura satelital."
          ancho="completo"
        >
          <SelectorArchivo
            {...ariaError('alta-plano-imagen', visibles.archivo)}
            accept="image/png,image/jpeg"
            disabled={enviando}
            tieneArchivo={archivo !== null}
            nombreActual={archivo?.name ?? null}
            textoElegir="Elegir imagen"
            textoReemplazar="Reemplazar imagen"
            textoVacio="Sin imagen elegida"
            onElegir={setArchivo}
            vistaPrevia={miniatura ? <img className="sa__miniatura" src={miniatura} alt="Vista previa de la imagen del plano" /> : null}
          />
        </Campo>
      </Bloque>
    </AltaFormLayout>
  );

  return (
    <PasosAltaRapida paso="plano" onVolverLista={onVolverLista} onVerExpediente={onVerExpediente} enviando={enviando}>
      {formulario}
    </PasosAltaRapida>
  );
}
