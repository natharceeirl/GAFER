import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { ValorCampo, ValorCampoPersonalizado } from '@gafer/contracts';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { OpcionesUnicas } from './OpcionesUnicas';

export interface CamposPersonalizadosPasoProps {
  /** Campos del paso, con la definición congelada en el borrador. */
  campos: readonly ValorCampoPersonalizado[];
  onCambio: (campoId: string, valor: ValorCampo) => void;
  /** Error visible de un campo (`personalizado.<id>`). */
  errorCampo: (clave: string) => string | undefined;
}

/** Un número escrito completo se guarda como número; mientras se escribe ("4.") queda como texto. */
function numeroDe(texto: string): ValorCampo {
  const limpio = texto.replace(',', '.').trim();
  if (limpio === '') return null;
  return /^-?\d+(\.\d+)?$/.test(limpio) ? Number(limpio) : limpio;
}

/** §4.5 — campos que el Administrador agregó al bloque; se responden sin señal y viajan con el registro de campo. */
export const CamposPersonalizadosPaso: React.FC<CamposPersonalizadosPasoProps> = ({ campos, onCambio, errorCampo }) => {
  if (campos.length === 0) return null;
  return (
    <View testID="campos-personalizados" style={estilos.caja}>
      {campos.map((c) => {
        const etiqueta = c.requerido ? `${c.etiqueta} (*)` : c.etiqueta;
        const error = errorCampo(`personalizado.${c.campoId}`);
        const id = `campo-personalizado-${c.campoId}`;
        if (c.tipo === 'SI_NO' || c.tipo === 'LISTA') {
          const opciones = c.tipo === 'SI_NO' ? ['Sí', 'No'] : (c.opciones ?? []);
          const valor = c.tipo === 'SI_NO' ? (c.valor === true ? 'Sí' : c.valor === false ? 'No' : undefined) : (typeof c.valor === 'string' ? c.valor : undefined);
          return (
            <OpcionesUnicas
              key={c.campoId}
              etiqueta={etiqueta}
              prefijo={id}
              opciones={opciones}
              valor={valor}
              opcional={!c.requerido}
              error={error}
              onCambio={(v) => onCambio(c.campoId, c.tipo === 'SI_NO' ? (v === '' ? null : v === 'Sí') : v || null)}
            />
          );
        }
        return (
          <View key={c.campoId} style={estilos.fila}>
            <Text style={estilos.etiqueta}>{etiqueta}</Text>
            <TextInput
              testID={id}
              style={[estilos.input, error ? estilos.inputError : null]}
              value={c.valor === null || c.valor === undefined ? '' : String(c.valor)}
              onChangeText={(t) => onCambio(c.campoId, c.tipo === 'NUMERO' ? numeroDe(t) : t)}
              keyboardType={c.tipo === 'NUMERO' ? 'decimal-pad' : 'default'}
              accessibilityLabel={c.etiqueta}
              placeholderTextColor={TOKENS.placeholder}
              maxLength={300}
            />
            {error ? <Text style={estilos.error}>{error}</Text> : null}
          </View>
        );
      })}
    </View>
  );
};

const estilos = StyleSheet.create({
  caja: { marginTop: 8 },
  fila: { marginBottom: 10 },
  etiqueta: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.inkSoft, marginBottom: 4 },
  input: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 10,
    minHeight: TOKENS.toque,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  inputError: { borderColor: TOKENS.rojo },
  error: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.rojo, marginTop: 4 },
});
