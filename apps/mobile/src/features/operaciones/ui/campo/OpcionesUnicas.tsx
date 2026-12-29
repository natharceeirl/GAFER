import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Chip } from '../../../../shared/ui';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';

export interface OpcionesUnicasProps {
  etiqueta: string;
  /** Prefijo de los testID de cada opción (`${prefijo}-${opcion}`). */
  prefijo: string;
  /** Opciones del catálogo vigente (§13). */
  opciones: readonly string[];
  valor: string | undefined;
  onCambio: (valor: string) => void;
  /** Tocar la opción elegida la desmarca (valor vacío). */
  opcional?: boolean;
  error?: string;
}

/**
 * Elección de una opción de un catálogo editable (estado general, nivel o tipo de infestación). Un valor ya elegido que
 * el administrador quitó del catálogo se sigue mostrando, para no perderlo.
 */
export const OpcionesUnicas: React.FC<OpcionesUnicasProps> = ({ etiqueta, prefijo, opciones, valor, onCambio, opcional, error }) => {
  const lista = valor && !opciones.includes(valor) ? [...opciones, valor] : [...opciones];
  return (
    <View>
      <Text style={estilos.etiqueta}>{etiqueta}</Text>
      <View style={[estilos.fila, error ? estilos.conError : null]}>
        {lista.map((opcion) => {
          const activa = valor === opcion;
          return (
            <Chip
              key={opcion}
              testID={`${prefijo}-${opcion}`}
              etiqueta={opcion}
              accesibleEtiqueta={`${etiqueta.replace(/\s*\(\*\)$/, '')}: ${opcion}`}
              seleccionado={activa}
              onPress={() => onCambio(opcional && activa ? '' : opcion)}
            />
          );
        })}
      </View>
      {error ? <Text style={estilos.error}>{error}</Text> : null}
    </View>
  );
};

const estilos = StyleSheet.create({
  etiqueta: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.inkSoft, marginBottom: 4 },
  fila: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  conError: { borderWidth: 1, borderColor: TOKENS.rojo, borderRadius: TOKENS.radius, padding: 4 },
  error: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.rojo, marginTop: -6, marginBottom: 8 },
});
