import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TipoTrampaDrt, TipoTrampaDrtSchema } from '@gafer/contracts';
import { enteroOVacio, LABELS_TRAMPA, pasosDrtStyles as styles, textoNumero } from './constantes';

export interface PasoTrampasDrtProps {
  tipoTrampa: TipoTrampaDrt | undefined;
  trampasInstaladas: number | undefined;
  trampasActivadas: number | undefined;
  bloqueada: boolean;
  errorDe: (campo: string) => string | null;
  onCambiarTipoTrampa: (tipo: TipoTrampaDrt) => void;
  onCambiarTrampasInstaladas: (valor: number | undefined) => void;
  onCambiarTrampasActivadas: (valor: number | undefined) => void;
}

export const PasoTrampasDrt: React.FC<PasoTrampasDrtProps> = ({
  tipoTrampa,
  trampasInstaladas,
  trampasActivadas,
  bloqueada,
  errorDe,
  onCambiarTipoTrampa,
  onCambiarTrampasInstaladas,
  onCambiarTrampasActivadas,
}) => (
  <View style={styles.pasoCuerpo}>
    <Text style={styles.campoEtiqueta}>Tipo de trampa</Text>
    <View style={[styles.chipsContenedor, errorDe('tipoTrampa') ? styles.grupoConError : null]}>
      {TipoTrampaDrtSchema.options.map((tt) => {
        const seleccionado = tipoTrampa === tt;
        return (
          <TouchableOpacity
            key={`trampa-${tt}`}
            testID={`chip-trampa-${tt}`}
            disabled={bloqueada}
            accessibilityRole="radio"
            accessibilityState={{ selected: seleccionado, disabled: bloqueada }}
            style={[styles.chip, seleccionado && styles.chipActivo, bloqueada && styles.controlBloqueado]}
            onPress={() => onCambiarTipoTrampa(tt)}
          >
            <Text style={[styles.chipTexto, seleccionado && styles.chipTextoActivo]}>
              {LABELS_TRAMPA[tt]}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
    {errorDe('tipoTrampa') ? <Text style={styles.textoErrorCampo}>{errorDe('tipoTrampa')}</Text> : null}

    <View style={styles.filaInputs}>
      <View style={styles.columnaInput}>
        <Text style={styles.campoEtiqueta}>Trampas instaladas</Text>
        <TextInput
          testID="input-trampas-instaladas"
          style={[
            styles.inputTexto,
            bloqueada && styles.inputBloqueado,
            errorDe('trampasInstaladas') ? styles.inputConError : null,
          ]}
          editable={!bloqueada}
          value={textoNumero(trampasInstaladas)}
          keyboardType="number-pad"
          onChangeText={(t) => onCambiarTrampasInstaladas(enteroOVacio(t))}
        />
        {errorDe('trampasInstaladas') ? (
          <Text style={styles.textoErrorCampo}>{errorDe('trampasInstaladas')}</Text>
        ) : null}
      </View>
      <View style={styles.columnaInput}>
        <Text style={styles.campoEtiqueta}>Trampas activadas</Text>
        <TextInput
          testID="input-trampas-activadas"
          style={[
            styles.inputTexto,
            bloqueada && styles.inputBloqueado,
            errorDe('trampasActivadas') ? styles.inputConError : null,
          ]}
          editable={!bloqueada}
          value={textoNumero(trampasActivadas)}
          keyboardType="number-pad"
          onChangeText={(t) => onCambiarTrampasActivadas(enteroOVacio(t))}
        />
        {errorDe('trampasActivadas') ? (
          <Text style={styles.textoErrorCampo}>{errorDe('trampasActivadas')}</Text>
        ) : null}
      </View>
    </View>
  </View>
);
