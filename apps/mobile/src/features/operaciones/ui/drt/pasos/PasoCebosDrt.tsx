import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TipoCeboDrt, TipoCeboDrtSchema } from '@gafer/contracts';
import { enteroOVacio, LABELS_CEBO, pasosDrtStyles as styles, textoNumero } from './constantes';

export interface PasoCebosDrtProps {
  tipoCebo: TipoCeboDrt | undefined;
  cebosInstalados: number | undefined;
  cebosConsumidos: number | undefined;
  cebosRepuestos: number | undefined;
  bloqueada: boolean;
  conConsumoEstaciones: number;
  totalConsumoGramos: number;
  errorDe: (campo: string) => string | null;
  onCambiarTipoCebo: (tipo: TipoCeboDrt) => void;
  onCambiarCebosInstalados: (valor: number | undefined) => void;
  onCambiarCebosConsumidos: (valor: number | undefined) => void;
  onCambiarCebosRepuestos: (valor: number | undefined) => void;
  onActualizarDesdePlanilla: () => void;
}

export const PasoCebosDrt: React.FC<PasoCebosDrtProps> = ({
  tipoCebo,
  cebosInstalados,
  cebosConsumidos,
  cebosRepuestos,
  bloqueada,
  conConsumoEstaciones,
  totalConsumoGramos,
  errorDe,
  onCambiarTipoCebo,
  onCambiarCebosInstalados,
  onCambiarCebosConsumidos,
  onCambiarCebosRepuestos,
  onActualizarDesdePlanilla,
}) => (
  <View style={styles.pasoCuerpo}>
    <Text style={styles.campoEtiqueta}>Formulación de cebo</Text>
    <View style={[styles.chipsContenedor, errorDe('tipoCebo') ? styles.grupoConError : null]}>
      {TipoCeboDrtSchema.options.map((tc) => {
        const seleccionado = tipoCebo === tc;
        return (
          <TouchableOpacity
            key={`cebo-${tc}`}
            testID={`chip-cebo-${tc}`}
            disabled={bloqueada}
            accessibilityRole="radio"
            accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
            style={[styles.chip, seleccionado && styles.chipActivo, bloqueada && styles.controlBloqueado]}
            onPress={() => onCambiarTipoCebo(tc)}
          >
            <Text style={[styles.chipTexto, seleccionado && styles.chipTextoActivo]}>
              {LABELS_CEBO[tc]}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
    {errorDe('tipoCebo') ? <Text style={styles.textoErrorCampo}>{errorDe('tipoCebo')}</Text> : null}

    <View style={styles.filaInputs}>
      <View style={styles.columnaInput}>
        <Text style={styles.campoEtiqueta}>Instalados</Text>
        <TextInput
          testID="input-cebos-instalados"
          style={[
            styles.inputTexto,
            bloqueada && styles.inputBloqueado,
            errorDe('cebosInstalados') ? styles.inputConError : null,
          ]}
          editable={!bloqueada}
          value={textoNumero(cebosInstalados)}
          keyboardType="number-pad"
          onChangeText={(t) => onCambiarCebosInstalados(enteroOVacio(t))}
        />
        {errorDe('cebosInstalados') ? (
          <Text style={styles.textoErrorCampo}>{errorDe('cebosInstalados')}</Text>
        ) : null}
      </View>
      <View style={styles.columnaInput}>
        <Text style={styles.campoEtiqueta}>Consumidos</Text>
        <TextInput
          testID="input-cebos-consumidos"
          style={[
            styles.inputTexto,
            bloqueada && styles.inputBloqueado,
            errorDe('cebosConsumidos') ? styles.inputConError : null,
          ]}
          editable={!bloqueada}
          value={textoNumero(cebosConsumidos)}
          keyboardType="number-pad"
          onChangeText={(t) => onCambiarCebosConsumidos(enteroOVacio(t))}
        />
        {errorDe('cebosConsumidos') ? (
          <Text style={styles.textoErrorCampo}>{errorDe('cebosConsumidos')}</Text>
        ) : null}
      </View>
      <View style={styles.columnaInput}>
        <Text style={styles.campoEtiqueta}>Repuestos</Text>
        <TextInput
          testID="input-cebos-repuestos"
          style={[
            styles.inputTexto,
            bloqueada && styles.inputBloqueado,
            errorDe('cebosRepuestos') ? styles.inputConError : null,
          ]}
          editable={!bloqueada}
          value={textoNumero(cebosRepuestos)}
          keyboardType="number-pad"
          onChangeText={(t) => onCambiarCebosRepuestos(enteroOVacio(t))}
        />
        {errorDe('cebosRepuestos') ? (
          <Text style={styles.textoErrorCampo}>{errorDe('cebosRepuestos')}</Text>
        ) : null}
      </View>
    </View>
    {conConsumoEstaciones > 0 ? (
      <TouchableOpacity
        style={[styles.botonAutoSuma, bloqueada && styles.controlBloqueado]}
        disabled={bloqueada}
        accessibilityRole="button"
        accessibilityLabel="Actualizar conteo de cebos con la suma de la planilla"
        onPress={onActualizarDesdePlanilla}
      >
        <Text style={styles.textoAutoSuma}>
          Actualizar con suma de planilla ({conConsumoEstaciones} consumos / {totalConsumoGramos} g)
        </Text>
      </TouchableOpacity>
    ) : null}
  </View>
);
