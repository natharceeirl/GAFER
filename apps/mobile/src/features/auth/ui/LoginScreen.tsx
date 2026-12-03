import React, { useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuthStore } from '../model/use-auth-store';
import { validarFormularioLogin } from '../model/login-validation';
import { Button, Input, AlertBanner } from '../../../shared/ui';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';

export interface LoginScreenProps {
  onLoginExitoso?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginExitoso }) => {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [errorUsuario, setErrorUsuario] = useState<string | null>(null);
  const [errorClave, setErrorClave] = useState<string | null>(null);
  const claveRef = useRef<TextInput>(null);

  const { estado, error: errorAuth, iniciarSesion, limpiarError } = useAuthStore();
  const estaCargando = estado === 'CARGANDO';

  const handleSubmit = async () => {
    limpiarError();
    const validacion = validarFormularioLogin(usuario, clave);

    setErrorUsuario(validacion.errorUsuario);
    setErrorClave(validacion.errorClave);

    if (!validacion.esValido) {
      return;
    }

    const exito = await iniciarSesion(usuario, clave);
    if (exito && onLoginExitoso) {
      onLoginExitoso();
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style="dark" />
      {/* 'padding' también en Android: con la arquitectura nueva de Expo el sistema ya no reduce la pantalla
          solo, y sin esto el teclado tapaba la contraseña y el botón (GAF-116). */}
      <KeyboardAvoidingView style={styles.keyboardContainer} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* Cabecera de Garita de Control Industrial */}
          <View style={styles.header}>
            <View style={styles.placaMarca}>
              <Text style={styles.placaTexto}>GAFER Saneamiento Ambiental</Text>
            </View>
            <Text style={styles.titulo}>Operaciones de campo</Text>
            <Text style={styles.subtitulo}>Registro de servicios en campo, con o sin señal</Text>
          </View>

          {/* Compartimento técnico */}
          <View style={styles.compartimento}>
            <View style={styles.compartimentoHeader}>
              <Text style={styles.compartimentoTitulo}>Ingreso de técnicos</Text>
            </View>

            {errorAuth ? (
              <AlertBanner
                tipo="error"
                mensaje={errorAuth}
                onCerrar={limpiarError}
                style={styles.alerta}
              />
            ) : null}

            <Input
              testID="input-usuario"
              label="Usuario"
              placeholder="Su usuario"
              valor={usuario}
              onCambio={(texto) => {
                setUsuario(texto);
                if (errorUsuario) setErrorUsuario(null);
              }}
              error={errorUsuario}
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => claveRef.current?.focus()}
              deshabilitado={estaCargando}
            />

            <Input
              testID="input-clave"
              label="Contraseña"
              placeholder="Su contraseña"
              valor={clave}
              onCambio={(texto) => {
                setClave(texto);
                if (errorClave) setErrorClave(null);
              }}
              error={errorClave}
              esClave
              inputRef={claveRef}
              returnKeyType="go"
              onSubmitEditing={handleSubmit}
              deshabilitado={estaCargando}
            />

            <Button
              testID="boton-ingresar"
              titulo={estaCargando ? 'Ingresando…' : 'Ingresar'}
              onPress={handleSubmit}
              cargando={estaCargando}
              deshabilitado={estaCargando}
              variante="primario"
              style={styles.botonAcceso}
            />

            <View style={styles.pieCompartimento}>
              <Text style={styles.pieTexto}>
                Solo para técnicos de GAFER. Lo que registre se guarda en el teléfono y se envía cuando hay señal.
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: TOKENS.bg,
  },
  keyboardContainer: {
    flex: 1,
    backgroundColor: TOKENS.bg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 16,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  placaMarca: {
    backgroundColor: TOKENS.marca,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: TOKENS.radiusSm,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: TOKENS.marcaBorde,
  },
  placaTexto: {
    color: TOKENS.marcaInk,
    ...fuente('800'),
    fontSize: TOKENS.fs.nota,
  },
  titulo: {
    fontSize: 22,
    ...fuente('900'),
    color: TOKENS.ink,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  subtitulo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
    lineHeight: 21,
  },
  compartimento: {
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radius,
    padding: 18,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
  },
  compartimentoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    paddingBottom: 8,
    borderBottomWidth: 1.5,
    borderBottomColor: TOKENS.rule,
  },
  compartimentoTitulo: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.inkSoft,
  },
  alerta: {
    marginBottom: 12,
  },
  botonAcceso: {
    marginTop: 14,
  },
  pieCompartimento: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: TOKENS.rule,
  },
  pieTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkFaint,
    textAlign: 'center',
    lineHeight: 18,
  },
});
