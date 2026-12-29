import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';
import { Button, mostrarDialogo } from '../../../shared/ui';
import { PreferenciasTecnicoRepository } from '../../operaciones/model/preferencias-tecnico.repository';
import { FirmaPadModal, type ResultadoFirma } from '../../operaciones/ui/FirmaPadModal';

const ETIQUETA_CARGO: Record<string, string> = {
  ADMINISTRADOR: 'Administrador',
  SUPERVISOR: 'Supervisor',
  TECNICO_OPERADOR: 'Técnico operador',
  DIRECTOR_TECNICO: 'Director técnico',
};

function formatearCargo(cargo: string | undefined): string {
  if (!cargo?.trim()) return '—';
  return ETIQUETA_CARGO[cargo.trim().toUpperCase()] ?? cargo.trim();
}

export interface PerfilTecnicoModalProps {
  visible: boolean;
  tecnicoId: string;
  nombreCompleto: string;
  usuarioNombre?: string;
  dni?: string;
  cargo?: string;
  onCerrar: () => void;
  preferenciasRepo?: PreferenciasTecnicoRepository;
}

export function PerfilTecnicoModal({ visible, ...props }: PerfilTecnicoModalProps) {
  return visible ? <PerfilTecnicoAbierto key={props.tecnicoId} {...props} /> : null;
}

function PerfilTecnicoAbierto({
  tecnicoId,
  nombreCompleto,
  usuarioNombre,
  dni,
  cargo,
  onCerrar,
  preferenciasRepo,
}: Omit<PerfilTecnicoModalProps, 'visible'>) {
  const repo = useMemo(() => preferenciasRepo ?? new PreferenciasTecnicoRepository(), [preferenciasRepo]);
  const [carga, setCarga] = useState<'cargando' | 'lista' | 'error'>('cargando');
  const [firmaDataUri, setFirmaDataUri] = useState<string>();
  const [firmaVisible, setFirmaVisible] = useState(false);
  const [quitandoFirma, setQuitandoFirma] = useState(false);
  const [errorFirma, setErrorFirma] = useState(false);

  useEffect(() => {
    let vigente = true;
    setCarga('cargando');
    repo.obtener(tecnicoId).then((preferencias) => {
      if (!vigente) return;
      setFirmaDataUri(preferencias.firmaDataUri);
      setCarga('lista');
    }).catch(() => {
      if (vigente) setCarga('error');
    });
    return () => { vigente = false; };
  }, [repo, tecnicoId]);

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
    mostrarDialogo('¿Quitar la firma habitual?', 'Dejará de estar disponible para reutilizarla al cerrar visitas.', [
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

        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <View style={styles.tarjeta}>
            <View style={styles.campo}>
              <Text style={styles.etiqueta}>Nombre completo</Text>
              <Text testID="perfil-nombre" style={styles.nombre}>{nombreCompleto}</Text>
            </View>
            <View style={styles.filaDatos}>
              <View style={styles.datoCol}>
                <Text style={styles.etiqueta}>Usuario</Text>
                <Text testID="perfil-usuario" style={styles.valorDato}>{usuarioNombre || '—'}</Text>
              </View>
              <View style={styles.datoCol}>
                <Text style={styles.etiqueta}>DNI</Text>
                <Text testID="perfil-dni" style={styles.valorDato}>{dni || '—'}</Text>
              </View>
            </View>
            <View style={styles.campo}>
              <Text style={styles.etiqueta}>Cargo</Text>
              <Text testID="perfil-cargo" style={styles.valorDato}>{formatearCargo(cargo)}</Text>
            </View>
            <Text style={styles.notaAdmin}>
              Para cambiar su contraseña o actualizar sus datos personales, solicítelo al Administrador.
            </Text>
          </View>

          <View style={styles.seccionFirma}>
            <Text style={styles.subtitulo} accessibilityRole="header">Firma habitual</Text>
            {carga === 'cargando' ? (
              <ActivityIndicator color={TOKENS.marca} accessibilityLabel="Cargando firma habitual" />
            ) : null}
            {carga === 'error' ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                No se pudo cargar la firma habitual. Cierre el perfil y vuelva a abrirlo.
              </Text>
            ) : null}
            {carga === 'lista' ? (
              <View style={styles.cuerpoFirma}>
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
                  icono="editar"
                  onPress={() => setFirmaVisible(true)}
                  deshabilitado={quitandoFirma}
                />
                {firmaDataUri ? (
                  <Button
                    testID="perfil-btn-quitar-firma"
                    titulo="Quitar firma"
                    variante="peligro"
                    icono="eliminar"
                    onPress={confirmarQuitarFirma}
                    cargando={quitandoFirma}
                  />
                ) : null}
                {errorFirma ? (
                  <Text style={styles.error} accessibilityLiveRegion="polite">
                    No se pudo quitar la firma habitual. Inténtelo de nuevo.
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>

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
  tarjeta: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    padding: TOKENS.esp.md,
    gap: TOKENS.esp.sm,
  },
  campo: { gap: TOKENS.esp.xs },
  filaDatos: { flexDirection: 'row', gap: TOKENS.esp.md },
  datoCol: { flex: 1, gap: TOKENS.esp.xs },
  etiqueta: { color: TOKENS.inkSoft, fontSize: TOKENS.fs.etiqueta, ...fuente('700') },
  nombre: { color: TOKENS.ink, fontSize: TOKENS.fs.destacado, ...fuente('800') },
  valorDato: { color: TOKENS.ink, fontSize: TOKENS.fs.cuerpo, ...fuente('600') },
  notaAdmin: {
    marginTop: TOKENS.esp.xs,
    paddingTop: TOKENS.esp.sm,
    borderTopWidth: 1,
    borderTopColor: TOKENS.rule,
    color: TOKENS.inkSoft,
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
  },
  error: { color: TOKENS.rojo, fontSize: TOKENS.fs.cuerpo, ...fuente('700') },
  seccionFirma: {
    paddingTop: TOKENS.esp.sm,
    gap: TOKENS.esp.sm,
  },
  cuerpoFirma: { gap: TOKENS.esp.sm },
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
