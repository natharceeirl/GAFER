import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { avisar } from './AvisoBreve';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { abrirSelectorSistema } from './selector-sistema';
import { dateAHora, esHoraValida, horaADate, horaAhora } from './tiempo';

export interface SelectorHoraProps {
  label: string;
  /** Hora "HH:MM" (24 h). */
  valor: string;
  onCambio: (hora: string) => void;
  error?: string | null;
  deshabilitado?: boolean;
  testID?: string;
}

/**
 * Una sola línea: al tocar la hora se abre el reloj del sistema; "Ahora" pone la hora actual.
 * No se escribe a mano, así que no hay formatos inválidos (GAF-118, GAF-120).
 */
export const SelectorHora: React.FC<SelectorHoraProps> = ({ label, valor, onCambio, error, deshabilitado, testID }) => {
  const abrir = () => {
    const abierto = abrirSelectorSistema('time', horaADate(valor), (d) => onCambio(dateAHora(d)));
    if (!abierto) {
      avisar('No se pudo abrir el selector. Intente de nuevo; si sigue fallando, reinicie la app.', { tipo: 'error' });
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
          accessibilityLabel={`${label}: elegir hora`}
        >
          <Text testID={id('valor')} style={[styles.valor, !esHoraValida(valor) && styles.valorVacio]}>
            {esHoraValida(valor) ? valor : '--:--'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID={id('ahora')}
          disabled={deshabilitado}
          style={[styles.atajo, deshabilitado && styles.inactivo]}
          onPress={() => onCambio(horaAhora())}
          accessibilityRole="button"
          accessibilityLabel={`${label}: usar la hora actual`}
        >
          <Text style={styles.atajoTexto}>Ahora</Text>
        </TouchableOpacity>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: { marginVertical: 4 },
  label: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.inkSoft, marginBottom: 3 },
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
  valor: { fontSize: 18, ...fuente('700'), color: TOKENS.ink },
  valorVacio: { color: TOKENS.inkFaint, ...fuente('500') },
  atajo: {
    minHeight: TOKENS.toque,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 2,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
  atajoTexto: { color: TOKENS.ink, ...fuente('700'), fontSize: TOKENS.fs.cuerpo },
  inactivo: { opacity: 0.5 },
  error: { ...fuente('400'), color: TOKENS.rojo, fontSize: TOKENS.fs.etiqueta, marginTop: 3 },
});
