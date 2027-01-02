import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { Icono, estiloFilaIcono } from '../../../../../shared/ui';
import type { OrigenImagenPlano } from '../../../model/captura-plano';
import { ALTO_PRINCIPAL, ALTO_TOQUE, TEXTO_CAMPO } from './PanelEstacion';

export interface ModalNuevoPlanoProps {
  visible: boolean;
  /** Crea el plano a partir de la foto; true si se creó (se cierra la hoja). */
  /** Por qué falló la cámara, la galería o el guardado: se muestra en la hoja, que tapa el resto de la pantalla (H-033). */
  error?: string | null;
  onCrear: (nombre: string, origen: OrigenImagenPlano) => Promise<boolean>;
  onCerrar: () => void;
}

/** Hoja para crear un plano nuevo: nombre y foto (cámara o galería). Funciona sin señal: queda en cola local. */
export const ModalNuevoPlano: React.FC<ModalNuevoPlanoProps> = ({ visible, error = null, onCrear, onCerrar }) => {
  const [nombre, setNombre] = useState('');
  const [creando, setCreando] = useState(false);
  /** Un error de una apertura anterior ya no aplica. */
  const [intentado, setIntentado] = useState(false);
  const inactivo = creando || !nombre.trim();

  const crear = async (origen: OrigenImagenPlano) => {
    if (inactivo) return;
    setCreando(true);
    setIntentado(true);
    try {
      if (await onCrear(nombre, origen)) setNombre('');
    } finally {
      setCreando(false);
    }
  };

  const cerrar = () => {
    setIntentado(false);
    onCerrar();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cerrar}>
      <View style={estilos.fondo}>
        <View testID="mapa-form-plano" style={estilos.hoja} accessibilityViewIsModal>
          <Text style={estilos.titulo} accessibilityRole="header">
            Tomar foto del plano
          </Text>
          <Text style={estilos.etiqueta}>Nombre del plano (por ejemplo, Almacén)</Text>
          <TextInput
            testID="mapa-nombre-plano"
            style={estilos.input}
            value={nombre}
            maxLength={100}
            accessibilityLabel="Nombre del plano"
            placeholder="Ej. Almacén"
            placeholderTextColor={TOKENS.placeholder}
            onChangeText={setNombre}
          />
          {error && intentado && !creando ? (
            <Text testID="mapa-form-plano-error" style={estilos.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">
              {error}
            </Text>
          ) : null}
          <View style={estilos.fila}>
            <Pressable
              testID="mapa-plano-camara"
              disabled={inactivo}
              onPress={() => void crear('camara')}
              accessibilityRole="button"
              accessibilityLabel="Tomar la foto del plano con la cámara"
              style={[estilos.boton, inactivo ? estilos.inactivo : null]}
            >
              <View style={estiloFilaIcono}>
                <Icono nombre="camara" color={TOKENS.marcaInk} />
                <Text style={estilos.botonTexto}>Cámara</Text>
              </View>
            </Pressable>
            <Pressable
              testID="mapa-plano-galeria"
              disabled={inactivo}
              onPress={() => void crear('galeria')}
              accessibilityRole="button"
              accessibilityLabel="Elegir la foto del plano de la galería"
              style={[estilos.boton, inactivo ? estilos.inactivo : null]}
            >
              <View style={estiloFilaIcono}>
                <Icono nombre="galeria" color={TOKENS.marcaInk} />
                <Text style={estilos.botonTexto}>Galería</Text>
              </View>
            </Pressable>
          </View>
          <Pressable testID="mapa-plano-cancelar" onPress={cerrar} accessibilityRole="button" accessibilityLabel="Cancelar" style={estilos.cancelar}>
            <Text style={estilos.cancelarTexto}>Cancelar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const estilos = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(15, 17, 16, 0.55)', justifyContent: 'center', padding: TOKENS.esp.lg },
  hoja: {
    gap: TOKENS.esp.md,
    padding: TOKENS.esp.lg,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 2,
    borderColor: TOKENS.ink,
    borderRadius: TOKENS.radius,
  },
  titulo: { ...fuente('700'), fontSize: TOKENS.fs.titulo, color: TOKENS.ink },
  etiqueta: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  input: {
    minHeight: ALTO_TOQUE,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: TOKENS.esp.md,
    fontSize: TEXTO_CAMPO,
    color: TOKENS.ink,
    backgroundColor: '#ffffff',
  },
  error: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.rojo },
  fila: { flexDirection: 'row', gap: TOKENS.esp.sm },
  boton: {
    flex: 1,
    minHeight: ALTO_PRINCIPAL,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
  },
  botonTexto: { ...fuente('700'), fontSize: 18, color: TOKENS.marcaInk },
  inactivo: { opacity: 0.45 },
  cancelar: {
    minHeight: ALTO_TOQUE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
  cancelarTexto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
});
