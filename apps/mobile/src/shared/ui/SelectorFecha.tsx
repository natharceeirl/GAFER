import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { ajustarFecha, esFechaValida, fechaHoy, fechaLegible } from './tiempo';

export interface SelectorFechaProps {
  label: string;
  /** Fecha "AAAA-MM-DD"; vacía si todavía no se eligió. */
  valor: string | undefined;
  onCambio: (fecha: string) => void;
  /** Si se da, aparece "Quitar" para dejar la fecha sin elegir (campos opcionales). */
  onQuitar?: () => void;
  error?: string | null;
  deshabilitado?: boolean;
  testID?: string;
}

/** La fecha se elige con botones, no se escribe: sin teclado y sin formatos inválidos (GAF-118). */
export const SelectorFecha: React.FC<SelectorFechaProps> = ({ label, valor, onCambio, onQuitar, error, deshabilitado, testID }) => {
  const tiene = esFechaValida(valor);
  const boton = (titulo: string, onPress: () => void, id: string, ancho?: 'ancho') => (
    <TouchableOpacity
      testID={testID ? `${testID}-${id}` : undefined}
      disabled={deshabilitado}
      style={[styles.boton, ancho && styles.botonAncho, deshabilitado && styles.inactivo]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${titulo}`}
    >
      <Text style={styles.botonTexto}>{titulo}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.contenedor}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.fila}>
        {boton('◀', () => onCambio(ajustarFecha(valor, -1)), 'menos-dia')}
        <View style={[styles.valorCaja, error ? styles.valorError : null]}>
          <Text testID={testID ? `${testID}-valor` : undefined} style={[styles.valor, !tiene && styles.valorVacio]}>
            {tiene ? fechaLegible(valor) : 'Elegir fecha'}
          </Text>
        </View>
        {boton('▶', () => onCambio(ajustarFecha(valor, 1)), 'mas-dia')}
      </View>
      <View style={styles.fila}>
        {boton('Hoy', () => onCambio(fechaHoy()), 'hoy', 'ancho')}
        {boton('+1 semana', () => onCambio(ajustarFecha(valor, 7)), 'mas-semana', 'ancho')}
        {boton('+1 mes', () => onCambio(ajustarFecha(valor, 30)), 'mas-mes', 'ancho')}
        {onQuitar && tiene ? boton('Quitar', onQuitar, 'quitar', 'ancho') : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: { marginVertical: 6 },
  label: { fontSize: 12, fontWeight: '700', color: TOKENS.inkSoft, marginBottom: 4 },
  fila: { flexDirection: 'row', gap: 6, marginTop: 4, alignItems: 'center' },
  valorCaja: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
  valorError: { borderColor: TOKENS.rojo },
  valor: { fontSize: 17, fontWeight: '700', color: TOKENS.ink },
  valorVacio: { color: TOKENS.inkFaint, fontWeight: '500' },
  boton: {
    minWidth: 48,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 8,
  },
  botonAncho: { flex: 1 },
  botonTexto: { fontSize: 13, fontWeight: '700', color: TOKENS.ink },
  inactivo: { opacity: 0.5 },
  error: { color: TOKENS.rojo, fontSize: 12, marginTop: 4 },
});
