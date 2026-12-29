import React from 'react';
import {
  StyleSheet,
  Text,
  Pressable,
  View,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { Icono, NombreIcono } from './Icono';

export interface ButtonProps {
  titulo: string;
  /** Ícono decorativo junto al título (el nombre accesible sigue siendo el título). */
  icono?: NombreIcono;
  /** El ícono va después del texto (p. ej. "Siguiente" con flecha a la derecha). */
  iconoAlFinal?: boolean;
  onPress: () => void;
  variante?: 'primario' | 'secundario' | 'peligro';
  cargando?: boolean;
  deshabilitado?: boolean;
  style?: ViewStyle;
  textoStyle?: TextStyle;
  testID?: string;
  accessibilityLabel?: string;
}

export const Button: React.FC<ButtonProps> = ({
  titulo,
  icono,
  iconoAlFinal = false,
  onPress,
  variante = 'primario',
  cargando = false,
  deshabilitado = false,
  style,
  textoStyle,
  testID,
  accessibilityLabel,
}) => {
  const estaInactivo = deshabilitado || cargando;

  const getEstiloContenedor = () => {
    switch (variante) {
      case 'secundario':
        return styles.contenedorSecundario;
      case 'peligro':
        return styles.contenedorPeligro;
      case 'primario':
      default:
        return styles.contenedorPrimario;
    }
  };

  const getEstiloTexto = () => {
    switch (variante) {
      case 'secundario':
        return styles.textoSecundario;
      case 'peligro':
      case 'primario':
      default:
        return styles.textoPrimario;
    }
  };

  const colorTexto = variante === 'secundario' ? TOKENS.ink : TOKENS.marcaInk;

  const getEstiloPresionado = () => {
    switch (variante) {
      case 'secundario':
        return styles.presionadoSecundario;
      case 'peligro':
        return styles.presionadoPeligro;
      case 'primario':
      default:
        return styles.presionadoPrimario;
    }
  };

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={estaInactivo}
      style={({ pressed }) => [
        styles.base,
        getEstiloContenedor(),
        pressed && !estaInactivo ? getEstiloPresionado() : null,
        pressed && !estaInactivo && styles.presionado,
        estaInactivo && styles.deshabilitado,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? titulo}
      accessibilityState={{ disabled: estaInactivo, busy: cargando }}
    >
      {cargando ? (
        <ActivityIndicator
          size="small"
          color={variante === 'secundario' ? TOKENS.marca : TOKENS.marcaInk}
        />
      ) : (
        <View style={styles.contenido}>
          {icono && !iconoAlFinal ? <Icono nombre={icono} color={colorTexto} /> : null}
          <Text style={[styles.textoBase, getEstiloTexto(), textoStyle]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} ellipsizeMode="tail">
            {titulo}
          </Text>
          {icono && iconoAlFinal ? <Icono nombre={icono} color={colorTexto} /> : null}
        </View>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    height: TOKENS.toquePrincipal,
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    borderRadius: TOKENS.radius,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginVertical: 6,
    borderWidth: 1.5,
  },
  contenido: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  contenedorPrimario: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marcaBorde,
  },
  contenedorSecundario: {
    backgroundColor: TOKENS.panelRaised,
    borderColor: TOKENS.ruleStrong,
  },
  contenedorPeligro: {
    backgroundColor: TOKENS.rojo,
    borderColor: TOKENS.rojoBorde,
  },
  presionado: {
    transform: [{ scale: 0.97 }],
    opacity: 0.94,
  },
  presionadoPrimario: {
    backgroundColor: TOKENS.marcaBorde,
  },
  presionadoSecundario: {
    backgroundColor: TOKENS.panel,
    borderColor: TOKENS.ink,
  },
  presionadoPeligro: {
    backgroundColor: TOKENS.rojoBorde,
  },
  deshabilitado: {
    opacity: 0.55,
  },
  textoBase: {
    flexShrink: 1,
    fontSize: 16,
    ...fuente('700'),
  },
  textoPrimario: {
    color: TOKENS.marcaInk,
  },
  textoSecundario: {
    color: TOKENS.ink,
  },
});
