import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';

export interface FieldProps {
  etiqueta: string;
  /** Marca el campo como obligatorio con el texto "(obligatorio)" (no con asterisco). */
  requerido?: boolean;
  ayuda?: string;
  error?: string | null;
  children?: React.ReactNode;
  testID?: string;
}

/**
 * Envoltorio de un campo: etiqueta, control, ayuda y error. Con error, el contenedor lleva un borde rojo a la
 * izquierda y el mensaje se anuncia a lectores de pantalla sin interrumpir.
 */
export const Field: React.FC<FieldProps> = ({ etiqueta, requerido = false, ayuda, error, children, testID }) => {
  const tieneError = Boolean(error);
  return (
    <View testID={testID} style={[styles.contenedor, tieneError ? styles.contenedorError : null]}>
      <Text style={styles.etiqueta}>
        {etiqueta}
        {requerido ? <Text style={styles.requerido}> (obligatorio)</Text> : null}
      </Text>
      {children}
      {ayuda ? <Text style={styles.ayuda}>{ayuda}</Text> : null}
      {tieneError ? (
        <Text
          testID={testID ? `${testID}-error` : undefined}
          style={styles.error}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: {
    marginVertical: TOKENS.esp.sm,
  },
  contenedorError: {
    borderLeftWidth: 3,
    borderLeftColor: TOKENS.rojo,
    paddingLeft: TOKENS.esp.sm,
  },
  etiqueta: {
    ...fuente('700'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.ink,
    marginBottom: TOKENS.esp.xs,
  },
  requerido: {
    ...fuente('400'),
    color: TOKENS.inkSoft,
  },
  ayuda: {
    ...fuente('400'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.inkSoft,
    marginTop: TOKENS.esp.xs,
  },
  error: {
    ...fuente('700'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.rojo,
    marginTop: TOKENS.esp.xs,
  },
});
