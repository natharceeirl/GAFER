import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { Icono } from './Icono';
import { usePantallaBaja } from './pantalla-baja';

export interface ScreenHeaderProps {
  titulo: string;
  subtitulo?: string;
  /** Si se da, aparece el botón "Volver" a la izquierda. */
  onVolver?: () => void;
  /** Contenido a la derecha (por ejemplo un distintivo o un botón de acción). */
  derecha?: React.ReactNode;
  testID?: string;
}

/**
 * Cabecera verde única para todas las pantallas: respeta el área segura superior, botón "Volver" de al menos
 * 48 dp, título de una línea y subtítulo opcional. En un celular girado ocupa solo el alto del botón, que va sin texto.
 */
export const ScreenHeader: React.FC<ScreenHeaderProps> = ({ titulo, subtitulo, onVolver, derecha, testID }) => {
  const baja = usePantallaBaja();
  return (
  <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe} testID={testID}>
    <View style={[styles.fila, baja ? styles.filaBaja : null]}>
      {onVolver ? (
        <Pressable
          testID={testID ? `${testID}-volver` : undefined}
          onPress={onVolver}
          style={({ pressed }) => [styles.volver, pressed ? styles.volverPresionado : null]}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          hitSlop={TOKENS.hitSlop}
        >
          <Icono nombre="anterior" color={TOKENS.marcaInk} />
          {baja ? null : <Text style={styles.volverTexto}>Volver</Text>}
        </Pressable>
      ) : null}
      <View style={[styles.textos, baja ? styles.textosBaja : null]}>
        <Text style={[styles.titulo, baja ? styles.textoFlexible : null]} numberOfLines={1} accessibilityRole="header">
          {titulo}
        </Text>
        {subtitulo ? (
          <Text style={[styles.subtitulo, baja ? styles.textoFlexible : null]} numberOfLines={1}>
            {subtitulo}
          </Text>
        ) : null}
      </View>
      {derecha ? <View style={styles.derecha}>{derecha}</View> : null}
    </View>
  </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    backgroundColor: TOKENS.marca,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.md,
    paddingHorizontal: TOKENS.esp.lg,
    paddingVertical: TOKENS.esp.sm,
    minHeight: TOKENS.toquePrincipal,
  },
  filaBaja: { minHeight: TOKENS.toque, paddingVertical: 0 },
  textosBaja: { flexDirection: 'row', alignItems: 'baseline', gap: TOKENS.esp.sm },
  textoFlexible: { flexShrink: 1 },
  volver: {
    minWidth: TOKENS.toque,
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
    borderColor: TOKENS.marcaInkSoft,
  },
  volverPresionado: {
    backgroundColor: TOKENS.marcaBorde,
  },
  volverTexto: {
    ...fuente('700'),
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.marcaInk,
  },
  textos: {
    flex: 1,
  },
  titulo: {
    ...fuente('700'),
    fontSize: TOKENS.fs.destacado,
    color: TOKENS.marcaInk,
  },
  subtitulo: {
    ...fuente('400'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.marcaInkSoft,
  },
  derecha: {
    alignItems: 'flex-end',
  },
});
