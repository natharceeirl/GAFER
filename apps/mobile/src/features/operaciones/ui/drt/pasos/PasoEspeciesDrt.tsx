import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { CapturaEspecieDrt, EspecieRoedorDrt, EspecieRoedorDrtSchema } from '@gafer/contracts';
import { Chip } from '../../../../../shared/ui';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { LABELS_ROEDOR, pasosDrtStyles as styles } from './constantes';

export interface PasoEspeciesDrtProps {
  roedoresDetectados: readonly EspecieRoedorDrt[];
  /** Cantidad capturada por especie (requisito 10). */
  capturas?: readonly CapturaEspecieDrt[];
  bloqueada: boolean;
  onToggleEspecie: (especie: EspecieRoedorDrt) => void;
  /** Sin él no se pide la cantidad (solo se marcan las especies). */
  onCambiarCaptura?: (especie: EspecieRoedorDrt, cantidad: number) => void;
}

export const PasoEspeciesDrt: React.FC<PasoEspeciesDrtProps> = ({
  roedoresDetectados,
  capturas,
  bloqueada,
  onToggleEspecie,
  onCambiarCaptura,
}) => (
  <View style={styles.pasoCuerpo}>
    <Text style={styles.instruccionTexto}>
      Seleccione las especies identificadas durante la inspección.
    </Text>
    <View style={styles.chipsContenedor}>
      {EspecieRoedorDrtSchema.options.map((esp) => {
        const marcada = roedoresDetectados.includes(esp);
        return (
          <Chip
            key={`esp-${esp}`}
            testID={`chip-especie-${esp}`}
            etiqueta={LABELS_ROEDOR[esp]}
            seleccionado={marcada}
            deshabilitado={bloqueada}
            rol="checkbox"
            onPress={() => onToggleEspecie(esp)}
          />
        );
      })}
    </View>
    {onCambiarCaptura
      ? roedoresDetectados.map((esp) => {
          const cantidad = capturas?.find((c) => c.especie === esp)?.cantidad;
          return (
            <View key={`captura-${esp}`} style={local.filaCaptura}>
              <Text style={[styles.campoEtiqueta, local.etiquetaCaptura]}>{`Capturados: ${LABELS_ROEDOR[esp]}`}</Text>
              <TextInput
                testID={`input-captura-${esp}`}
                style={[styles.inputTexto, local.inputCaptura]}
                editable={!bloqueada}
                keyboardType="number-pad"
                value={cantidad !== undefined ? String(cantidad) : ''}
                placeholder="0"
                placeholderTextColor={TOKENS.placeholder}
                accessibilityLabel={`Cantidad capturada de ${LABELS_ROEDOR[esp]}`}
                onChangeText={(t) => onCambiarCaptura(esp, Number(t.replace(/\D/g, '')) || 0)}
              />
            </View>
          );
        })
      : null}
  </View>
);

const local = StyleSheet.create({
  filaCaptura: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.sm },
  etiquetaCaptura: { flex: 1 },
  inputCaptura: { width: 88, textAlign: 'center' },
});
