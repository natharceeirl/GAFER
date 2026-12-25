import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { HallazgoZona } from '@gafer/contracts';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { zonaDeHallazgo } from '../../model/campos-personalizados';

export interface ZonasHallazgosProps {
  /** Hallazgos marcados. */
  hallazgos: readonly string[];
  zonas: readonly HallazgoZona[] | undefined;
  onCambio: (hallazgo: string, zona: string) => void;
}

/** §4.12 — zona o área donde se observó cada hallazgo marcado (opcional). */
export const ZonasHallazgos: React.FC<ZonasHallazgosProps> = ({ hallazgos, zonas, onCambio }) => {
  if (hallazgos.length === 0) return null;
  return (
    <View testID="zonas-hallazgos" style={estilos.caja}>
      <Text style={estilos.titulo}>Zona de cada hallazgo</Text>
      {hallazgos.map((hallazgo, i) => (
        <View key={hallazgo} style={estilos.fila}>
          <Text style={estilos.hallazgo}>{hallazgo}</Text>
          <TextInput
            testID={`zona-hallazgo-${i}`}
            style={estilos.input}
            value={zonaDeHallazgo(zonas, hallazgo)}
            onChangeText={(t) => onCambio(hallazgo, t)}
            placeholder="Zona o área (opcional)"
            placeholderTextColor={TOKENS.placeholder}
            accessibilityLabel={`Zona del hallazgo ${hallazgo}`}
            maxLength={120}
          />
        </View>
      ))}
    </View>
  );
};

const estilos = StyleSheet.create({
  caja: { marginBottom: 8 },
  titulo: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.inkSoft, marginBottom: 4 },
  fila: { marginBottom: 8 },
  hallazgo: { fontSize: TOKENS.fs.cuerpo, ...fuente('400'), color: TOKENS.ink, marginBottom: 4 },
  input: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 10,
    minHeight: TOKENS.toque,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
});
