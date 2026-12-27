import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import { Button } from '../../../shared/ui';
import { PreferenciasTecnicoRepository } from '../../operaciones/model/preferencias-tecnico.repository';
import { FirmaPadModal, type ResultadoFirma } from '../../operaciones/ui/FirmaPadModal';

export interface PerfilTecnicoModalProps {
  visible: boolean;
  tecnicoId: string;
  nombreCompleto: string;
  onCerrar: () => void;
  preferenciasRepo?: PreferenciasTecnicoRepository;
}

export function PerfilTecnicoModal({ visible, ...props }: PerfilTecnicoModalProps) {
  return visible ? <PerfilTecnicoAbierto key={props.tecnicoId} {...props} /> : null;
}

function PerfilTecnicoAbierto({
  tecnicoId,
  nombreCompleto,
  onCerrar,
  preferenciasRepo,
}: Omit<PerfilTecnicoModalProps, 'visible'>) {
  const repo = useMemo(() => preferenciasRepo ?? new PreferenciasTecnicoRepository(), [preferenciasRepo]);
  const [carga, setCarga] = useState<'cargando' | 'lista' | 'error'>('cargando');
  const [dni, setDni] = useState('');
  const [cargo, setCargo] = useState('');
  const [firmaDataUri, setFirmaDataUri] = useState<string>();
  const [firmaVisible, setFirmaVisible] = useState(false);
  const [validarDni, setValidarDni] = useState(false);
  const [guardandoDatos, setGuardandoDatos] = useState(false);
  const [avisoDatos, setAvisoDatos] = useState<{ texto: string; error?: boolean } | null>(null);
  const [quitandoFirma, setQuitandoFirma] = useState(false);
  const [errorFirma, setErrorFirma] = useState(false);
  const dniInvalido = dni !== '' && !/^\d{8}$/.test(dni);
  const mostrarErrorDni = validarDni && dniInvalido;

  useEffect(() => {
    let vigente = true;
    setCarga('cargando');
    repo.obtener(tecnicoId).then((preferencias) => {
      if (!vigente) return;
      setDni(preferencias.dni ?? '');
      setCargo(preferencias.cargo ?? '');
      setFirmaDataUri(preferencias.firmaDataUri);
      setCarga('lista');
    }).catch(() => {
      if (vigente) setCarga('error');
    });
    return () => { vigente = false; };
  }, [repo, tecnicoId]);

  const guardarDatos = async () => {
    setValidarDni(true);
    setAvisoDatos(null);
    if (dniInvalido) return;

    setGuardandoDatos(true);
    try {
      await repo.guardar(tecnicoId, { dni, cargo });
      setAvisoDatos({ texto: 'Datos guardados.' });
    } catch {
      setAvisoDatos({ texto: 'No se pudieron guardar los datos. Inténtelo de nuevo.', error: true });
    } finally {
      setGuardandoDatos(false);
    }
  };

  const guardarFirma = async ({ firmaBase64 }: ResultadoFirma) => {
    if (!firmaBase64) return;
    try {
      await repo.guardarFirmaHabitual(tecnicoId, firmaBase64);
      setFirmaDataUri(firmaBase64);
      setErrorFirma(false);
    } catch {
      throw new Error('No se pudo guardar la firma habitual. Inténtelo de nuevo.');
    }
  };

  const quitarFirma = async () => {
    setQuitandoFirma(true);
    setErrorFirma(false);
    try {
      await repo.eliminarFirmaHabitual(tecnicoId);
      setFirmaDataUri(undefined);
    } catch {
      setErrorFirma(true);
    } finally {
      setQuitandoFirma(false);
    }
  };

  const confirmarQuitarFirma = () => {
    Alert.alert('¿Quitar la firma habitual?', 'Dejará de estar disponible para reutilizarla al cerrar visitas.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar firma', style: 'destructive', onPress: quitarFirma },
    ]);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onCerrar}>
      <SafeAreaView style={styles.pantalla}>
        <View style={styles.cabecera}>
          <Text style={styles.titulo} accessibilityRole="header">Mi perfil y firma habitual</Text>
          <Button titulo="Cerrar" variante="secundario" onPress={onCerrar} accessibilityLabel="Cerrar perfil" />
        </View>

        <KeyboardAvoidingView style={styles.pantalla} behavior="padding">
          <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
            <View style={styles.campo}>
              <Text style={styles.etiqueta}>Nombre completo</Text>
              <Text style={styles.nombre}>{nombreCompleto}</Text>
            </View>

            {carga === 'cargando' && <ActivityIndicator color={TOKENS.marca} accessibilityLabel="Cargando perfil" />}
            {carga === 'error' && (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                No se pudieron cargar los datos. Cierre el perfil y vuelva a abrirlo.
              </Text>
            )}
            {carga === 'lista' && (
              <View style={styles.cuerpo}>
                <View style={styles.campo}>
                  <Text style={styles.etiqueta}>DNI</Text>
                  <TextInput
                    testID="perfil-input-dni"
                    accessibilityLabel="DNI"
                    style={[styles.input, mostrarErrorDni && styles.inputInvalido]}
                    value={dni}
                    onChangeText={(texto) => { setDni(texto); setAvisoDatos(null); }}
                    maxLength={8}
                    keyboardType="number-pad"
                    editable={!guardandoDatos}
                  />
                  {mostrarErrorDni && (
                    <Text testID="perfil-error-dni" style={styles.error} accessibilityLiveRegion="polite">
                      El DNI debe tener exactamente 8 dígitos.
                    </Text>
                  )}
                </View>
                <View style={styles.campo}>
                  <Text style={styles.etiqueta}>Cargo</Text>
                  <TextInput
                    testID="perfil-input-cargo"
                    accessibilityLabel="Cargo"
                    style={styles.input}
                    value={cargo}
                    onChangeText={(texto) => { setCargo(texto); setAvisoDatos(null); }}
                    maxLength={80}
                    editable={!guardandoDatos}
                  />
                </View>
                <Button testID="perfil-btn-guardar" titulo="Guardar datos" onPress={guardarDatos} cargando={guardandoDatos} />
                {avisoDatos && (
                  <Text style={avisoDatos.error ? styles.error : styles.confirmacion} accessibilityLiveRegion="polite">
                    {avisoDatos.texto}
                  </Text>
                )}

                <View style={styles.seccionFirma}>
                  <Text style={styles.subtitulo} accessibilityRole="header">Firma habitual</Text>
                  {firmaDataUri ? (
                    <Image
                      testID="perfil-vista-previa-firma"
                      accessibilityLabel="Vista previa de la firma habitual"
                      source={{ uri: firmaDataUri }}
                      style={styles.vistaPrevia}
                      resizeMode="contain"
                    />
                  ) : (
                    <Text style={styles.ayuda}>Guarde su firma para reutilizarla al cerrar visitas.</Text>
                  )}
                  <Button
                    testID="perfil-btn-firma"
                    titulo={firmaDataUri ? 'Cambiar firma' : 'Registrar firma habitual'}
                    variante="secundario"
                    onPress={() => setFirmaVisible(true)}
                    deshabilitado={quitandoFirma}
                  />
                  {firmaDataUri && (
                    <Button
                      testID="perfil-btn-quitar-firma"
                      titulo="Quitar firma"
                      variante="peligro"
                      onPress={confirmarQuitarFirma}
                      cargando={quitandoFirma}
                    />
                  )}
                  {errorFirma && (
                    <Text style={styles.error} accessibilityLiveRegion="polite">
                      No se pudo quitar la firma habitual. Inténtelo de nuevo.
                    </Text>
                  )}
                </View>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>

        <FirmaPadModal
          visible={firmaVisible}
          titulo="Firma habitual"
          firmanteNombre={nombreCompleto}
          onCerrar={() => setFirmaVisible(false)}
          onGuardar={guardarFirma}
          permitirNoDisponible={false}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: TOKENS.panel },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.sm,
    paddingHorizontal: TOKENS.esp.lg,
    backgroundColor: TOKENS.marca,
  },
  titulo: { flex: 1, color: TOKENS.marcaInk, fontSize: TOKENS.fs.titulo, ...fuente('800') },
  contenido: { padding: TOKENS.esp.lg, gap: TOKENS.esp.md },
  cuerpo: { gap: TOKENS.esp.md },
  campo: { gap: TOKENS.esp.xs },
  etiqueta: { color: TOKENS.inkSoft, fontSize: TOKENS.fs.etiqueta, ...fuente('700') },
  nombre: { color: TOKENS.ink, fontSize: TOKENS.fs.destacado, ...fuente('800') },
  input: {
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
    color: TOKENS.ink,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
  },
  inputInvalido: { borderColor: TOKENS.rojo },
  error: { color: TOKENS.rojo, fontSize: TOKENS.fs.cuerpo, ...fuente('700') },
  confirmacion: { color: TOKENS.verde, fontSize: TOKENS.fs.cuerpo, ...fuente('700') },
  seccionFirma: {
    marginTop: TOKENS.esp.sm,
    paddingTop: TOKENS.esp.lg,
    borderTopWidth: 1,
    borderTopColor: TOKENS.rule,
    gap: TOKENS.esp.xs,
  },
  subtitulo: { color: TOKENS.ink, fontSize: TOKENS.fs.destacado, ...fuente('800') },
  ayuda: { color: TOKENS.inkSoft, fontSize: TOKENS.fs.cuerpo, ...fuente('400') },
  vistaPrevia: {
    width: '100%',
    height: 112,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
});
