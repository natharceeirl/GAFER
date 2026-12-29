import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { Icono } from './Icono';

export interface ChipProps {
  testID?: string;
  etiqueta: string;
  /** Segunda línea, más pequeña. */
  descripcion?: string;
  seleccionado?: boolean;
  /** La opción se puede elegir pero tiene un problema (por ejemplo un lote vencido): borde, icono y detalle en rojo. */
  alerta?: boolean;
  deshabilitado?: boolean;
  onPress: () => void;
  /** Una de varias (radio), varias a la vez (checkbox) o un atajo que ejecuta una acción (button). */
  rol?: 'radio' | 'checkbox' | 'button';
  accesibleEtiqueta?: string;
  /** Relleno al elegirlo, si la opción tiene un color con significado (por ejemplo el estado de una estación). */
  relleno?: string;
  /** Texto sobre ese relleno; blanco si no se indica. */
  tintaRelleno?: string;
  /** Máximo de líneas de la etiqueta. */
  lineas?: number;
  /** Solo disposición (ancho, crecimiento); los colores y el alto son los mismos en toda la app. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Opción elegible de la app: la única forma de dibujar un chip. Mide 48 dp como mínimo y, elegida, lleva relleno y una
 * marca de verificación, así que no depende solo del color.
 */
export function Chip({
  testID,
  etiqueta,
  descripcion,
  seleccionado = false,
  alerta = false,
  deshabilitado = false,
  onPress,
  rol = 'radio',
  accesibleEtiqueta,
  relleno,
  tintaRelleno = TOKENS.sobreColor,
  lineas,
  style,
}: ChipProps): React.ReactElement {
  const tinta = seleccionado ? { color: tintaRelleno } : null;
  return (
    <Pressable
      testID={testID}
      disabled={deshabilitado}
      onPress={onPress}
      accessibilityRole={rol}
      accessibilityLabel={accesibleEtiqueta ?? (descripcion ? `${etiqueta}. ${descripcion}` : etiqueta)}
      accessibilityState={{ checked: seleccionado, selected: seleccionado, disabled: deshabilitado }}
      style={({ pressed }) => [
        styles.chip,
        seleccionado ? styles.elegido : styles.libre,
        alerta && !seleccionado ? styles.enAlerta : null,
        seleccionado && relleno ? { backgroundColor: relleno, borderColor: TOKENS.ink } : null,
        pressed && !deshabilitado ? styles.presionado : null,
        pressed && !deshabilitado && !relleno ? (seleccionado ? styles.elegidoPresionado : styles.librePresionado) : null,
        deshabilitado ? styles.inactivo : null,
        style,
      ]}
    >
      <View style={styles.fila}>
        {seleccionado ? <Icono nombre="confirmar" tamano="sm" color={tintaRelleno} /> : null}
        {alerta && !seleccionado ? <Icono nombre="advertencia" tamano="sm" color={TOKENS.rojo} /> : null}
        <Text style={[styles.etiqueta, tinta]} numberOfLines={lineas} ellipsizeMode="clip">
          {etiqueta}
        </Text>
      </View>
      {descripcion ? <Text style={[styles.descripcion, alerta ? styles.descripcionAlerta : null, tinta]}>{descripcion}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    maxWidth: '100%',
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: TOKENS.esp.sm,
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  libre: { backgroundColor: TOKENS.panelRaised, borderColor: TOKENS.ruleStrong },
  librePresionado: { backgroundColor: TOKENS.panel, borderColor: TOKENS.ink },
  enAlerta: { borderColor: TOKENS.rojo },
  elegido: { backgroundColor: TOKENS.marca, borderColor: TOKENS.marcaBorde },
  elegidoPresionado: { backgroundColor: TOKENS.marcaBorde },
  presionado: { transform: [{ scale: 0.97 }], opacity: 0.94 },
  inactivo: { opacity: 0.5 },
  etiqueta: { flexShrink: 1, ...fuente('700'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.ink },
  descripcion: { ...fuente('400'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.inkSoft, marginTop: 2 },
  descripcionAlerta: { ...fuente('700'), color: TOKENS.rojo },
});
