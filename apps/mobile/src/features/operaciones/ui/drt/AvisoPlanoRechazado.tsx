import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import type { PlanoMapa } from '../../model/mapa-murino.service';

export const TEXTO_PLANO_RECHAZADO = 'No se pudo subir el plano';
export const TEXTO_PLANO_RECHAZADO_ESPERA =
  'Las estaciones de este plano no se envían hasta corregirlo: cambie el nombre si ya existe otro igual y reintente.';

export interface AvisoPlanoRechazadoProps {
  plano: PlanoMapa;
  /** Sin él solo se muestra el motivo (sin acción). */
  onReintentar?: (planoId: string, nombre: string) => Promise<void>;
}

/**
 * Plano creado en el teléfono que el servidor rechazó: muestra el motivo y permite cambiarle el nombre y reintentar.
 * Mientras tanto las inspecciones que lo usan quedan guardadas en el teléfono (no se envían en silencio).
 */
export const AvisoPlanoRechazado: React.FC<AvisoPlanoRechazadoProps> = ({ plano, onReintentar }) => {
  const local = plano.local;
  const [nombre, setNombre] = useState(local?.nombre ?? plano.nombre);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setNombre(local?.nombre ?? plano.nombre);
  }, [local?.nombre, plano.nombre]);

  if (local?.estado !== 'ERROR_DEFINITIVO') return null;

  const reintentar = async () => {
    if (!onReintentar || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      await onReintentar(plano.id, nombre);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo reintentar el plano.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View testID="mapa-plano-rechazado" style={styles.zona}>
      <Text testID="mapa-plano-error" style={styles.error}>
        {TEXTO_PLANO_RECHAZADO}: {local.ultimoError ?? 'el servidor lo rechazó'}
      </Text>
      {onReintentar ? (
        <View style={styles.zona}>
          <Text style={styles.nota}>{TEXTO_PLANO_RECHAZADO_ESPERA}</Text>
          <TextInput
            testID="mapa-plano-renombrar"
            accessibilityLabel="Nombre del plano"
            style={styles.input}
            value={nombre}
            maxLength={100}
            onChangeText={setNombre}
          />
          <Pressable
            testID="mapa-plano-reintentar"
            accessibilityRole="button"
            disabled={enviando || !nombre.trim()}
            style={[styles.boton, (enviando || !nombre.trim()) && styles.inactivo]}
            onPress={reintentar}
          >
            <Text style={styles.botonTexto}>Renombrar y reintentar</Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  zona: { gap: TOKENS.esp.sm },
  error: { ...fuente('700'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.rojo },
  nota: { ...fuente('500'), fontSize: TOKENS.fs.etiqueta, color: TOKENS.ink },
  input: {
    minHeight: TOKENS.toque,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusSm,
    paddingHorizontal: TOKENS.esp.md,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
    backgroundColor: '#ffffff',
  },
  boton: {
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radiusSm,
  },
  botonTexto: { ...fuente('800'), fontSize: TOKENS.fs.cuerpo, color: TOKENS.marcaInk },
  inactivo: { opacity: 0.45 },
});
