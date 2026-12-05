import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { ActividadDrt, ActividadDrtSchema } from '@gafer/contracts';
import { LABELS_ACTIVIDAD, pasosDrtStyles as styles } from './constantes';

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
          <TouchableOpacity
            key={`act-${act}`}
            testID={`chip-actividad-${act}`}
            disabled={bloqueada}
            accessibilityRole="radio"
            accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
            style={[styles.chip, grande.chip, seleccionado && styles.chipActivo, bloqueada && styles.controlBloqueado]}
            onPress={() => onCambiarActividad(act)}
          >
            <Text style={[styles.chipTexto, grande.texto, seleccionado && styles.chipTextoActivo]}>
              {LABELS_ACTIVIDAD[act]}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
    {error ? <Text style={styles.textoErrorCampo}>{error}</Text> : null}
  </View>
);

// Chips grandes: la Actividad es lo primero que elige el técnico en campo.
const grande = StyleSheet.create({
  chip: { minHeight: TOKENS.toquePrincipal, paddingHorizontal: TOKENS.esp.lg },
  texto: { fontSize: 16 },
});
