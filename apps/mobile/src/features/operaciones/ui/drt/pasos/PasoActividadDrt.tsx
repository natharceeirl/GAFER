import React from 'react';
import { Text, View } from 'react-native';
import { Chip } from '../../../../../shared/ui';
import { ActividadDrt, ActividadDrtSchema } from '@gafer/contracts';
import { LABELS_ACTIVIDAD, pasosDrtStyles as styles } from './constantes';

/** Qué se espera en el paso Estaciones según la actividad: lo mismo que ese paso muestra y exige. */
const AYUDA_ACTIVIDAD: Record<ActividadDrt, string> = {
  INSTALACION: 'Coloque las estaciones nuevas en el plano. Las que ya estaban se inspeccionan o se dejan sin inspección.',
  MONITOREO: 'Revise todas las estaciones instaladas: consumo, reposición y estado físico.',
  EVALUACION: 'Diagnóstico: registre lo encontrado. No propone reposición y puede cerrarse sin estaciones.',
  EMERGENCIA: 'Revise las estaciones del aviso; las demás se dejan sin inspección de una sola vez.',
};

export interface PasoActividadDrtProps {
  actividad: ActividadDrt | undefined;
  bloqueada: boolean;
  error?: string | null;
  onCambiarActividad: (actividad: ActividadDrt) => void;
}

export const PasoActividadDrt: React.FC<PasoActividadDrtProps> = ({
  actividad,
  bloqueada,
  error,
  onCambiarActividad,
}) => (
  <View style={styles.pasoCuerpo}>
    <View style={[styles.chipsContenedor, error ? styles.grupoConError : null]}>
      {ActividadDrtSchema.options.map((act) => {
        const seleccionado = actividad === act;
        return (
          <Chip
            key={`act-${act}`}
            testID={`chip-actividad-${act}`}
            etiqueta={LABELS_ACTIVIDAD[act]}
            seleccionado={seleccionado}
            deshabilitado={bloqueada}
            onPress={() => onCambiarActividad(act)}
          />
        );
      })}
    </View>
    {actividad ? <Text testID="ayuda-actividad" style={styles.instruccionTexto}>{AYUDA_ACTIVIDAD[actividad]}</Text> : null}
    {error ? <Text style={styles.textoErrorCampo}>{error}</Text> : null}
  </View>
);
