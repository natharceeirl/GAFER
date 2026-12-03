import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  TouchableOpacity,
  TextInputProps,
  ViewStyle,
} from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';

export interface InputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  valor: string;
  onCambio: (texto: string) => void;
  error?: string | null;
  ayuda?: string;
  esClave?: boolean;
  deshabilitado?: boolean;
  contenedorStyle?: ViewStyle;
  /** Referencia al campo de texto, para pasar el foco al siguiente campo desde el teclado. */
  inputRef?: React.Ref<TextInput>;
}

export const Input: React.FC<InputProps> = ({
  label,
  valor,
  onCambio,
  error,
  ayuda,
  esClave = false,
  contenedorStyle,
  placeholder,
  deshabilitado,
  autoCapitalize = 'none',
  keyboardType = 'default',
  testID,
  inputRef,
  ...resto
}) => {
  const [claveVisible, setClaveVisible] = useState(false);

  const tieneError = Boolean(error);

  return (
    <View style={[styles.contenedor, contenedorStyle]}>
      <Text style={styles.label}>{label}</Text>

      <View style={[styles.campoContenedor, tieneError && styles.campoError]}>
        <TextInput
          ref={inputRef}
          testID={testID}
          style={styles.input}
          value={valor}
          onChangeText={onCambio}
          placeholder={placeholder}
          placeholderTextColor={TOKENS.placeholder}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          secureTextEntry={esClave && !claveVisible}
          editable={!deshabilitado}
          {...resto}
        />

        {esClave ? (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setClaveVisible(!claveVisible)}
            style={styles.botonVisibilidad}
            accessibilityLabel={claveVisible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            accessibilityRole="button"
          >
            <Text style={styles.textoVisibilidad}>
              {claveVisible ? 'Ocultar' : 'Ver'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {tieneError ? (
        <Text style={styles.textoError} accessibilityRole="alert">
          {error}
        </Text>
      ) : ayuda ? (
        <Text style={styles.textoAyuda}>{ayuda}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: {
    marginVertical: 6,
    width: '100%',
  },
  label: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginBottom: 5,
  },
  campoContenedor: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOKENS.toque,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 12,
  },
  campoError: {
    borderColor: TOKENS.rojo,
    backgroundColor: TOKENS.rojoInk,
  },
  input: {
    flex: 1,
    alignSelf: 'stretch',
    fontSize: 16,
    minHeight: TOKENS.toque,
    color: TOKENS.ink,
    ...fuente('500'),
  },
  botonVisibilidad: {
    paddingHorizontal: 8,
    minWidth: TOKENS.toque,
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoVisibilidad: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.marca,
  },
  textoError: {
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.rojo,
    marginTop: 4,
    ...fuente('600'),
  },
  textoAyuda: {
    ...fuente('400'),
    fontSize: TOKENS.fs.nota,
    color: TOKENS.inkFaint,
    marginTop: 4,
  },
});
