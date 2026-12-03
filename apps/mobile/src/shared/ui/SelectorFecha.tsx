import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { abrirSelectorSistema } from './selector-sistema';
import { dateAFecha, esFechaValida, fechaADate, fechaHoy, fechaLegible } from './tiempo';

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

/**
 * Una sola línea: al tocar la fecha se abre el calendario del sistema; "Hoy" pone la de hoy.
 * No se escribe a mano, así que no hay formatos inválidos (GAF-118, GAF-120).
 */
export const SelectorFecha: React.FC<SelectorFechaProps> = ({ label, valor, onCambio, onQuitar, error, deshabilitado, testID }) => {
  const tiene = esFechaValida(valor);
  const abrir = () => {
    const abierto = abrirSelectorSistema('date', fechaADate(valor), (d) => onCambio(dateAFecha(d)));
    if (!abierto) {
      Alert.alert('No se pudo abrir el selector', 'Intente de nuevo. Si sigue fallando, reinicie la app.');
    }
  };
  const id = (sufijo: string) => (testID ? `${testID}-${sufijo}` : undefined);

  return (
    <View style={styles.contenedor}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.fila}>
        <TouchableOpacity
          testID={id('abrir')}
          disabled={deshabilitado}
          style={[styles.campo, error ? styles.campoError : null, deshabilitado && styles.inactivo]}
          onPress={abrir}
          accessibilityRole="button"
          accessibilityLabel={`${label}: elegir fecha`}
        >
          <Text testID={id('valor')} style={[styles.valor, !tiene && styles.valorVacio]}>
            {tiene ? fechaLegible(valor) : 'Elegir fecha'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID={id('hoy')}
          disabled={deshabilitado}
          style={[styles.atajo, deshabilitado && styles.inactivo]}
          onPress={() => onCambio(fechaHoy())}
          accessibilityRole="button"
          accessibilityLabel={`${label}: usar la fecha de hoy`}
        >
          <Text style={styles.atajoTexto}>Hoy</Text>
        </TouchableOpacity>
        {onQuitar && tiene ? (
          <TouchableOpacity
            testID={id('quitar')}
            disabled={deshabilitado}
            style={[styles.atajoSecundario, deshabilitado && styles.inactivo]}
            onPress={onQuitar}
            accessibilityRole="button"
            accessibilityLabel={`${label}: quitar la fecha`}
          >
            <Text style={styles.atajoSecundarioTexto}>Quitar</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: { marginVertical: 4 },
  label: { fontSize: TOKENS.fs.etiqueta, fontWeight: '700', color: TOKENS.inkSoft, marginBottom: 3 },
  fila: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  campo: {
    flex: 1,
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
  campoError: { borderColor: TOKENS.rojo, borderWidth: 2 },
  valor: { fontSize: 16, fontWeight: '700', color: TOKENS.ink },
  valorVacio: { color: TOKENS.inkFaint, fontWeight: '500' },
  atajo: {
    minHeight: TOKENS.toque,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
  },
  atajoTexto: { color: TOKENS.marcaInk, fontWeight: '700', fontSize: TOKENS.fs.cuerpo },
  atajoSecundario: {
    minHeight: TOKENS.toque,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
  },
  atajoSecundarioTexto: { color: TOKENS.ink, fontWeight: '700', fontSize: TOKENS.fs.cuerpo },
  inactivo: { opacity: 0.5 },
  error: { color: TOKENS.rojo, fontSize: TOKENS.fs.etiqueta, marginTop: 3 },
});
