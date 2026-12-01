import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { ajustarHora, esHoraValida, horaAhora } from './tiempo';

export interface SelectorHoraProps {
  label: string;
  /** Hora "HH:MM" (24 h). */
  valor: string;
  onCambio: (hora: string) => void;
  error?: string | null;
  deshabilitado?: boolean;
  testID?: string;
}

/** La hora se elige con botones, no se escribe: sin teclado y sin formatos inválidos (GAF-118). */
export const SelectorHora: React.FC<SelectorHoraProps> = ({ label, valor, onCambio, error, deshabilitado, testID }) => {
  const mover = (minutos: number) => onCambio(ajustarHora(valor, minutos));
  const paso = (titulo: string, minutos: number, id: string) => (
    <TouchableOpacity
      testID={testID ? `${testID}-${id}` : undefined}
      disabled={deshabilitado}
      style={[styles.paso, deshabilitado && styles.inactivo]}
      onPress={() => mover(minutos)}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${titulo}`}
    >
      <Text style={styles.pasoTexto}>{titulo}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.contenedor}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.valorFila, error ? styles.valorError : null]}>
        <Text testID={testID ? `${testID}-valor` : undefined} style={[styles.valor, !esHoraValida(valor) && styles.valorVacio]}>
          {esHoraValida(valor) ? valor : '--:--'}
        </Text>
        <TouchableOpacity
          testID={testID ? `${testID}-ahora` : undefined}
          disabled={deshabilitado}
          style={[styles.ahora, deshabilitado && styles.inactivo]}
          onPress={() => onCambio(horaAhora())}
          accessibilityRole="button"
          accessibilityLabel={`${label}: usar la hora actual`}
        >
          <Text style={styles.ahoraTexto}>Ahora</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.pasos}>
        {paso('−1 h', -60, 'menos-hora')}
        {paso('+1 h', 60, 'mas-hora')}
        {paso('−5 min', -5, 'menos-min')}
        {paso('+5 min', 5, 'mas-min')}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: { marginVertical: 6 },
  label: { fontSize: 12, fontWeight: '700', color: TOKENS.inkSoft, marginBottom: 4 },
  valorFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  valorError: { borderColor: TOKENS.rojo },
  valor: { fontSize: 22, fontWeight: '700', color: TOKENS.ink },
  valorVacio: { color: TOKENS.inkFaint },
  ahora: { paddingVertical: 8, paddingHorizontal: 12, backgroundColor: TOKENS.marca, borderRadius: TOKENS.radius },
  ahoraTexto: { color: TOKENS.marcaInk, fontWeight: '700', fontSize: 13 },
  pasos: { flexDirection: 'row', gap: 6, marginTop: 6 },
  paso: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
  },
  pasoTexto: { fontSize: 13, fontWeight: '700', color: TOKENS.ink },
  inactivo: { opacity: 0.5 },
  error: { color: TOKENS.rojo, fontSize: 12, marginTop: 4 },
});
