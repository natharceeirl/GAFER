import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { EspecieRoedorDrt, EspecieRoedorDrtSchema } from '@gafer/contracts';
import { Icono, estiloFilaIcono } from '../../../../../shared/ui';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { LABELS_ROEDOR, pasosDrtStyles as styles } from './constantes';

export interface PasoEspeciesDrtProps {
  roedoresDetectados: readonly EspecieRoedorDrt[];
  bloqueada: boolean;
  onToggleEspecie: (especie: EspecieRoedorDrt) => void;
}

export const PasoEspeciesDrt: React.FC<PasoEspeciesDrtProps> = ({
  roedoresDetectados,
  bloqueada,
  onToggleEspecie,
}) => (
  <View style={styles.pasoCuerpo}>
    <Text style={styles.instruccionTexto}>
      Seleccione las especies identificadas durante la inspección.
    </Text>
    <View style={styles.chipsContenedor}>
      {EspecieRoedorDrtSchema.options.map((esp) => {
        const marcada = roedoresDetectados.includes(esp);
        return (
          <TouchableOpacity
            key={`esp-${esp}`}
            testID={`chip-especie-${esp}`}
            disabled={bloqueada}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: marcada, disabled: bloqueada }}
            style={[styles.chip, marcada && styles.chipActivo, bloqueada && styles.controlBloqueado]}
            onPress={() => onToggleEspecie(esp)}
          >
            <View style={estiloFilaIcono}>
              <Icono nombre={marcada ? 'confirmar' : 'mas'} tamano="sm" color={marcada ? TOKENS.sobreColor : TOKENS.ink} />
              <Text style={[styles.chipTexto, marcada && styles.chipTextoActivo]}>{LABELS_ROEDOR[esp]}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
);
