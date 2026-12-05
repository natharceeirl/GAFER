import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import type { ColorAura, EstadoVisitaEstacion, TipoDispositivo } from '@gafer/contracts';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import { COLOR_ARO_PENDIENTE, COLOR_AURA } from '../mapa-dibujo';
import { ALTO_PRINCIPAL, TEXTO_CAMPO } from './PanelEstacion';

const ESTADOS: readonly EstadoVisitaEstacion[] = ['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION', 'CAMBIO_CEBO'];
const TIPOS: readonly TipoDispositivo[] = ['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR'];
const AURAS: readonly { clave: ColorAura; texto: string }[] = [
  { clave: 'SIN_COLOR', texto: 'Sin aura' },
  { clave: 'VERDE', texto: 'Verde' },
  { clave: 'AMARILLO', texto: 'Amarillo' },
  { clave: 'NARANJA', texto: 'Naranja' },
  { clave: 'ROJO', texto: 'Rojo' },
];

export interface LeyendaMapaModalProps {
  visible: boolean;
  onCerrar: () => void;
}

const Fila: React.FC<{ testID: string; muestra: React.ReactNode; texto: string; detalle?: string }> = ({ testID, muestra, texto, detalle }) => (
  <View testID={testID} style={estilos.fila} accessible accessibilityLabel={detalle ? `${texto}. ${detalle}` : texto}>
    <View style={estilos.muestra} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {muestra}
    </View>
    <View style={estilos.textos}>
      <Text style={estilos.texto}>{texto}</Text>
      {detalle ? <Text style={estilos.detalle}>{detalle}</Text> : null}
    </View>
  </View>
);

/** Leyenda de GAFER del mapa (la misma de la web y del PDF): círculo = estado, triángulo = dispositivo, aura = tendencia. */
export const LeyendaMapaModal: React.FC<LeyendaMapaModalProps> = ({ visible, onCerrar }) => (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={onCerrar}>
    <View style={estilos.fondo}>
      <View testID="leyenda-mapa" style={estilos.hoja} accessibilityViewIsModal>
        <Text style={estilos.titulo} accessibilityRole="header">
          Leyenda del mapa
        </Text>
        <ScrollView contentContainerStyle={estilos.contenido}>
          <Text style={estilos.grupo}>Círculo · estado en esta visita</Text>
          {ESTADOS.map((e) => (
            <Fila
              key={e}
              testID={`leyenda-estado-${e}`}
              muestra={<View style={[estilos.circulo, { backgroundColor: LEYENDA_ESTADO_VISITA[e].color }]} />}
              texto={LEYENDA_ESTADO_VISITA[e].texto}
            />
          ))}
          <Fila
            testID="leyenda-pendiente"
            muestra={<View style={[estilos.circulo, estilos.circuloPendiente]} />}
            texto="Aún no revisada en esta visita"
            detalle="se ve atenuada, con aro gris"
          />

          <Text style={estilos.grupo}>Triángulo · tipo de dispositivo</Text>
          {TIPOS.map((t) => (
            <Fila
              key={t}
              testID={`leyenda-tipo-${t}`}
              muestra={<Text style={[estilos.triangulo, { color: LEYENDA_TIPO_DISPOSITIVO[t].color }]}>▲</Text>}
              texto={LEYENDA_TIPO_DISPOSITIVO[t].texto}
              detalle={t === 'TRAMPA_SIN_ESPECIFICAR' ? 'registrada antes como otra trampa' : undefined}
            />
          ))}

          <Text style={estilos.grupo}>Aura · tendencia de las últimas 4 inspecciones</Text>
          <Text style={estilos.detalle}>Sube o baja un nivel por visita y se cuenta desde la visita siguiente a la instalación.</Text>
          {AURAS.map((a) => (
            <Fila
              key={a.clave}
              testID={`leyenda-aura-${a.clave}`}
              muestra={<View style={[estilos.aura, { backgroundColor: COLOR_AURA[a.clave] ?? 'transparent' }]} />}
              texto={a.texto}
            />
          ))}

          <Text style={estilos.grupo}>Selección</Text>
          <Fila
            testID="leyenda-seleccionada"
            muestra={<View style={[estilos.circulo, estilos.circuloSeleccion]} />}
            texto="Estación elegida"
            detalle="anillo amarillo con borde oscuro"
          />
        </ScrollView>
        <Pressable
          testID="leyenda-cerrar"
          onPress={onCerrar}
          accessibilityRole="button"
          accessibilityLabel="Cerrar la leyenda"
          style={({ pressed }) => [estilos.cerrar, pressed ? estilos.presionado : null]}
        >
          <Text style={estilos.cerrarTexto}>Cerrar</Text>
        </Pressable>
      </View>
    </View>
  </Modal>
);

const estilos = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(15, 17, 16, 0.55)', justifyContent: 'flex-end' },
  hoja: {
    maxHeight: '85%',
    backgroundColor: TOKENS.panelRaised,
    borderTopWidth: 3,
    borderColor: TOKENS.ink,
    padding: TOKENS.esp.lg,
    gap: TOKENS.esp.md,
  },
  titulo: { ...fuente('700'), fontSize: TOKENS.fs.titulo, color: TOKENS.ink },
  contenido: { gap: TOKENS.esp.sm, paddingBottom: TOKENS.esp.md },
  grupo: { ...fuente('700'), fontSize: 17, color: TOKENS.ink, marginTop: TOKENS.esp.md },
  fila: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.md, minHeight: 40 },
  muestra: { width: 40, alignItems: 'center', justifyContent: 'center' },
  textos: { flex: 1 },
  texto: { ...fuente('700'), fontSize: TEXTO_CAMPO, color: TOKENS.ink },
  detalle: { ...fuente('400'), fontSize: TEXTO_CAMPO, color: TOKENS.inkSoft },
  circulo: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#1c1c1c' },
  circuloPendiente: { backgroundColor: 'rgba(46, 157, 79, 0.42)', borderColor: COLOR_ARO_PENDIENTE, borderWidth: 3 },
  circuloSeleccion: { backgroundColor: '#ffd400', borderColor: '#0f1110', borderWidth: 3 },
  triangulo: { fontSize: 28, lineHeight: 32 },
  aura: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: TOKENS.ruleStrong },
  cerrar: {
    minHeight: ALTO_PRINCIPAL,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
  },
  cerrarTexto: { ...fuente('700'), fontSize: 18, color: TOKENS.marcaInk },
  presionado: { opacity: 0.75 },
});
