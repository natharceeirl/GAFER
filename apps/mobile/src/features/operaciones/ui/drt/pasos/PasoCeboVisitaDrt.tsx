import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TipoCeboDrtSchema, type TipoCeboDrt } from '@gafer/contracts';
import { Icono, SelectorFecha, estiloFilaIcono } from '../../../../../shared/ui';
import { TOKENS } from '../../../../../shared/theme/tokens';
import { fuente } from '../../../../../shared/theme/tipografia';
import type { CeboVisita } from '../../../model/drt-visita';
import { CampoDecimal } from '../CampoDecimal';
import { LABELS_CEBO, pasosDrtStyles as styles } from './constantes';

export interface PasoCeboVisitaDrtProps {
  cebo: CeboVisita;
  bloqueada: boolean;
  errorDe: (campo: string) => string | null;
  onCambiar: (cambios: Partial<CeboVisita>) => void;
}

/**
 * Control químico de la visita: el cebo se registra una vez (con un segundo lote opcional) y es el valor por
 * defecto de todas las estaciones de cebo.
 */
export const PasoCeboVisitaDrt: React.FC<PasoCeboVisitaDrtProps> = ({ cebo, bloqueada, errorDe, onCambiar }) => {
  const estiloInput = [styles.inputTexto, local.texto16, bloqueada && styles.inputBloqueado];
  return (
    <View style={styles.pasoCuerpo}>
      <Text style={styles.instruccionTexto}>
        Registre el cebo una sola vez. Cada estación de cebo lo usa por defecto; solo se cambia en la estación que
        tenga otro.
      </Text>

      <Text style={[styles.campoEtiqueta, local.texto16]}>Formulación del cebo (obligatorio)</Text>
      <View style={[styles.chipsContenedor, errorDe('tipoCebo') ? styles.grupoConError : null]}>
        {TipoCeboDrtSchema.options.map((tc: TipoCeboDrt) => {
          const seleccionado = cebo.tipoCebo === tc;
          return (
            <TouchableOpacity
              key={`cebo-${tc}`}
              testID={`chip-cebo-${tc}`}
              disabled={bloqueada}
              accessibilityRole="radio"
              accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
              style={[styles.chip, local.chipGrande, seleccionado && styles.chipActivo, bloqueada && styles.controlBloqueado]}
              onPress={() => onCambiar({ tipoCebo: tc })}
            >
              <Text style={[styles.chipTexto, local.texto16, seleccionado && styles.chipTextoActivo]}>
                {LABELS_CEBO[tc]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {errorDe('tipoCebo') ? <Text style={styles.textoErrorCampo}>{errorDe('tipoCebo')}</Text> : null}

      {cebo.tipoCebo === 'OTRO' ? (
        <>
          <Text style={[styles.campoEtiqueta, local.texto16]}>¿Qué cebo es?</Text>
          <TextInput
            testID="input-cebo-visita-otro"
            style={estiloInput}
            editable={!bloqueada}
            value={cebo.tipoCeboOtro ?? ''}
            placeholder="Ej. Gel raticida"
            placeholderTextColor={TOKENS.placeholder}
            onChangeText={(t) => onCambiar({ tipoCeboOtro: t })}
          />
        </>
      ) : null}

      <Text style={[styles.campoEtiqueta, local.texto16]}>Componente activo</Text>
      <TextInput
        testID="input-cebo-visita-componente"
        style={estiloInput}
        editable={!bloqueada}
        value={cebo.componenteActivo ?? ''}
        placeholder="Ej. Brodifacoum"
        placeholderTextColor={TOKENS.placeholder}
        onChangeText={(t) => onCambiar({ componenteActivo: t })}
      />

      <Text style={[styles.campoEtiqueta, local.texto16]}>Gramos por estación</Text>
      <CampoDecimal
        testID="input-cebo-visita-gramos"
        style={estiloInput}
        editable={!bloqueada}
        valor={cebo.cantidadGramos}
        placeholder="Ej. 20"
        placeholderTextColor={TOKENS.placeholder}
        onCambio={(g) => onCambiar({ cantidadGramos: g })}
      />

      <Text style={[styles.campoEtiqueta, local.texto16]}>Lote</Text>
      <TextInput
        testID="input-cebo-visita-lote"
        style={estiloInput}
        editable={!bloqueada}
        value={cebo.lote}
        placeholder="Ej. L-2026-01"
        placeholderTextColor={TOKENS.placeholder}
        onChangeText={(t) => onCambiar({ lote: t })}
      />
      <SelectorFecha
        testID="selector-cebo-visita-vencimiento"
        label="Vencimiento"
        valor={cebo.vencimiento}
        mostrarHoy={false}
        deshabilitado={bloqueada}
        onCambio={(f) => onCambiar({ vencimiento: f })}
        onQuitar={() => onCambiar({ vencimiento: undefined })}
      />

      {cebo.segundoLote ? (
        <View style={local.bloqueSegundoLote}>
          <Text style={[styles.campoEtiqueta, local.texto16]}>Segundo lote</Text>
          <TextInput
            testID="input-cebo-visita-lote2"
            style={estiloInput}
            editable={!bloqueada}
            value={cebo.lote2}
            placeholder="Ej. L-2026-02"
            placeholderTextColor={TOKENS.placeholder}
            onChangeText={(t) => onCambiar({ lote2: t })}
          />
          <SelectorFecha
            testID="selector-cebo-visita-vencimiento2"
            label="Vencimiento del segundo lote"
            valor={cebo.vencimiento2}
            mostrarHoy={false}
            deshabilitado={bloqueada}
            onCambio={(f) => onCambiar({ vencimiento2: f })}
            onQuitar={() => onCambiar({ vencimiento2: undefined })}
          />
          <TouchableOpacity
            testID="boton-quitar-segundo-lote"
            disabled={bloqueada}
            accessibilityRole="button"
            style={[local.botonSecundario, bloqueada && styles.controlBloqueado]}
            onPress={() => onCambiar({ segundoLote: false, lote2: '', vencimiento2: undefined })}
          >
            <Text style={local.textoBotonSecundario}>Quitar el segundo lote</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          testID="boton-agregar-segundo-lote"
          disabled={bloqueada}
          accessibilityRole="button"
          style={[local.botonSecundario, bloqueada && styles.controlBloqueado]}
          onPress={() => onCambiar({ segundoLote: true })}
        >
          <View style={estiloFilaIcono}>
            <Icono nombre="mas" color={TOKENS.info} />
            <Text style={local.textoBotonSecundario}>Agregar segundo lote</Text>
          </View>
        </TouchableOpacity>
      )}
    </View>
  );
};

const local = StyleSheet.create({
  texto16: {
    fontSize: 16,
  },
  chipGrande: {
    minHeight: TOKENS.toquePrincipal,
    paddingHorizontal: TOKENS.esp.lg,
  },
  bloqueSegundoLote: {
    gap: TOKENS.esp.xs,
    borderTopWidth: 1,
    borderTopColor: TOKENS.rule,
    paddingTop: TOKENS.esp.sm,
  },
  botonSecundario: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.info,
    backgroundColor: TOKENS.infoInk,
    paddingHorizontal: TOKENS.esp.md,
    marginTop: TOKENS.esp.sm,
  },
  textoBotonSecundario: {
    ...fuente('800'),
    fontSize: 16,
    color: TOKENS.info,
  },
});
