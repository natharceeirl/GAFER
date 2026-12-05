import React from 'react';
import { LayoutChangeEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { Icono } from './Icono';

export interface SeccionPlegableProps {
  titulo: string;
  abierta: boolean;
  onAlternar: () => void;
  /** Campos que faltan en la sección; si es 0 se muestra como completa. undefined = no se sabe. */
  pendientes?: number;
  /** Línea corta bajo el título cuando está cerrada (por ejemplo "Hora 08:30 – 10:00"). */
  resumen?: string;
  onLayout?: (evento: LayoutChangeEvent) => void;
  testID?: string;
  children?: React.ReactNode;
}

/**
 * Sección del acta que se abre y se cierra. Cerrada sigue montada (display none): lo escrito no se pierde y el
 * guardado automático no cambia (GAF-119).
 */
export const SeccionPlegable: React.FC<SeccionPlegableProps> = ({
  titulo,
  abierta,
  onAlternar,
  pendientes,
  resumen,
  onLayout,
  testID,
  children,
}) => {
  const conPendientes = (pendientes ?? 0) > 0;
  return (
    <View style={[styles.tarjeta, conPendientes && styles.tarjetaPendiente]} onLayout={onLayout} testID={testID}>
      <TouchableOpacity
        testID={testID ? `${testID}-cabecera` : undefined}
        style={styles.cabecera}
        onPress={onAlternar}
        accessibilityRole="button"
        accessibilityState={{ expanded: abierta }}
        accessibilityLabel={titulo}
      >
        <View style={styles.cabeceraTextos}>
          <Text style={styles.titulo} numberOfLines={2}>{titulo}</Text>
          {!abierta && resumen ? <Text style={styles.resumen} numberOfLines={1}>{resumen}</Text> : null}
        </View>
        {pendientes === undefined ? null : conPendientes ? (
          <View testID={testID ? `${testID}-pendientes` : undefined} style={styles.badgePendiente}>
            <Text style={styles.badgePendienteTexto} numberOfLines={1}>
              {pendientes === 1 ? 'Falta 1' : `Faltan ${pendientes > 99 ? '99+' : pendientes}`}
            </Text>
          </View>
        ) : (
          <View style={styles.badgeCompleta}>
            <Icono nombre="confirmar" tamano="sm" color={TOKENS.verdeInk} />
          </View>
        )}
        <View style={styles.flecha}>
          <Icono nombre={abierta ? 'plegar' : 'desplegar'} color={TOKENS.inkSoft} />
        </View>
      </TouchableOpacity>
      <View style={abierta ? styles.contenido : styles.contenidoOculto}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radiusMd,
    marginBottom: 12,
    overflow: 'hidden',
  },
  tarjetaPendiente: { borderColor: TOKENS.rojo },
  cabecera: { flexDirection: 'row', alignItems: 'center', padding: 14, minHeight: TOKENS.toque, gap: 8 },
  cabeceraTextos: { flex: 1, flexShrink: 1 },
  titulo: { fontSize: TOKENS.fs.destacado, ...fuente('800'), color: TOKENS.ink },
  resumen: { ...fuente('400'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.inkFaint, marginTop: 2 },
  badgePendiente: { backgroundColor: TOKENS.rojo, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  badgePendienteTexto: { color: TOKENS.rojoInk, fontSize: TOKENS.fs.nota, ...fuente('800') },
  badgeCompleta: { backgroundColor: TOKENS.verde, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  flecha: { width: 24, alignItems: 'center', justifyContent: 'center' },
  contenido: { paddingHorizontal: 14, paddingBottom: 14 },
  contenidoOculto: { display: 'none' },
});
