import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';

export type TonoStatusBadge = 'ok' | 'espera' | 'error' | 'neutro' | 'info';

export interface StatusBadgeProps {
  tono: TonoStatusBadge;
  texto: string;
  testID?: string;
}

/** Distintivo compacto de estado. Cada tono usa un par fondo/texto con contraste >= 4.5:1 (ver tokens). */
export const StatusBadge: React.FC<StatusBadgeProps> = ({ tono, texto, testID }) => (
  <View testID={testID} style={[styles.base, ESTILO_TONO[tono].contenedor]}>
    <Text style={[styles.texto, ESTILO_TONO[tono].texto]} numberOfLines={1}>
      {texto}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    justifyContent: 'center',
    minHeight: 24,
    paddingHorizontal: TOKENS.esp.sm,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
  },
  texto: {
    ...fuente('700'),
    fontSize: TOKENS.fs.nota,
  },
  contenedorOk: { backgroundColor: TOKENS.verdeInk, borderColor: TOKENS.verde },
  textoOk: { color: TOKENS.verde },
  contenedorEspera: { backgroundColor: TOKENS.amarilloInk, borderColor: TOKENS.amarillo },
  textoEspera: { color: TOKENS.amarillo },
  contenedorError: { backgroundColor: TOKENS.rojoInk, borderColor: TOKENS.rojo },
  textoError: { color: TOKENS.rojo },
  contenedorNeutro: { backgroundColor: TOKENS.panel, borderColor: TOKENS.ruleStrong },
  textoNeutro: { color: TOKENS.inkSoft },
  contenedorInfo: { backgroundColor: TOKENS.infoInk, borderColor: TOKENS.info },
  textoInfo: { color: TOKENS.info },
});

const ESTILO_TONO = {
  ok: { contenedor: styles.contenedorOk, texto: styles.textoOk },
  espera: { contenedor: styles.contenedorEspera, texto: styles.textoEspera },
  error: { contenedor: styles.contenedorError, texto: styles.textoError },
  neutro: { contenedor: styles.contenedorNeutro, texto: styles.textoNeutro },
  info: { contenedor: styles.contenedorInfo, texto: styles.textoInfo },
} as const;
