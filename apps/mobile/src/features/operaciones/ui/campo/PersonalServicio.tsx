import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  CARGOS_PERSONAL,
  limpiarDni,
  type IntegrantePersonal,
} from '../../model/personal-firmas';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';

/** Alto mínimo de los botones de esta sección: 56 dp. */
const ALTO_BOTON = 56;

export interface PersonalServicioProps {
  integrantes: readonly IntegrantePersonal[];
  bloqueado?: boolean;
  /** Mensaje de error de un campo ("personal", "personal.0.dni", "personal.0.cargo"); null si no hay. */
  errorCampo: (clave: string) => string | null;
  onCambiar: (siguientes: IntegrantePersonal[]) => void;
}

/** Personal que ejecutó el servicio: nombre, cargo (botones u otro texto) y DNI de 8 dígitos. */
export const PersonalServicio: React.FC<PersonalServicioProps> = ({
  integrantes,
  bloqueado = false,
  errorCampo,
  onCambiar,
}) => {
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [otroAbierto, setOtroAbierto] = useState<Record<number, boolean>>({});
  const [editandoIdx, setEditandoIdx] = useState<Record<number, boolean>>({});

  const actualizar = (idx: number, cambios: Partial<IntegrantePersonal>) => {
    onCambiar(integrantes.map((i, n) => (n === idx ? { ...i, ...cambios } : i)));
  };

  const quitar = (idx: number) => {
    const siguientes = integrantes.filter((_, n) => n !== idx);
    onCambiar(siguientes);
    setOtroAbierto({});
    setEditandoIdx((prev) => Object.fromEntries(
      siguientes.map((_, n) => [n, Boolean(prev[n < idx ? n : n + 1])]),
    ));
  };

  const agregar = () => {
    const nombre = nuevoNombre.trim();
    if (!nombre) return;
    if (!integrantes.some((i) => i.nombre === nombre)) {
      onCambiar([...integrantes, { nombre, cargo: '', dni: '' }]);
    }
    setNuevoNombre('');
  };

  return (
    <View testID="personal-servicio">
      <Text style={styles.subtitulo}>Personal que intervino (*)</Text>
      {errorCampo('personal') ? <Text style={styles.textoError}>{errorCampo('personal')}</Text> : null}

      {integrantes.map((integrante, idx) => {
        const esOtro = integrante.cargo.trim() !== '' && !CARGOS_PERSONAL.includes(integrante.cargo);
        const modoOtro = esOtro || Boolean(otroAbierto[idx]);
        const errorCargo = errorCampo(`personal.${idx}.cargo`);
        const errorDni = errorCampo(`personal.${idx}.dni`);
        const completo = integrante.cargo.trim() !== '' && /^\d{8}$/.test(integrante.dni) && !errorCargo && !errorDni;
        const compacto = completo && !editandoIdx[idx];
        return (
          <View key={`${integrante.nombre}-${idx}`} testID={`integrante-${idx}`} style={styles.tarjeta}>
            <View style={styles.cabecera}>
              <View style={styles.identidad}>
                <Text style={styles.nombre} numberOfLines={2}>
                  {integrante.nombre}
                </Text>
                {compacto ? (
                  <Text style={styles.resumen}>{`${integrante.cargo} · DNI ${integrante.dni}`}</Text>
                ) : null}
              </View>
              {compacto && !bloqueado ? (
                <TouchableOpacity
                  testID={`integrante-editar-${idx}`}
                  style={styles.botonDiscreto}
                  accessibilityRole="button"
                  accessibilityLabel={`Editar datos de ${integrante.nombre}`}
                  onPress={() => setEditandoIdx((prev) => ({ ...prev, [idx]: true }))}
                >
                  <Text style={styles.textoDiscreto}>Editar</Text>
                </TouchableOpacity>
              ) : null}
              {integrantes.length > 1 && !bloqueado ? (
                <TouchableOpacity
                  testID={`integrante-quitar-${idx}`}
                  onPress={() => quitar(idx)}
                  style={styles.botonQuitar}
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar a ${integrante.nombre}`}
                >
                  <Text style={styles.textoQuitar}>Quitar</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {!compacto ? (
              <View>
                <Text style={styles.etiqueta}>Cargo (*)</Text>
                <View style={[styles.chips, errorCargo ? styles.conError : null]}>
                  {CARGOS_PERSONAL.map((cargo) => {
                    const activo = !modoOtro && integrante.cargo === cargo;
                    return (
                      <TouchableOpacity
                        key={cargo}
                        testID={`integrante-${idx}-cargo-${cargo}`}
                        disabled={bloqueado}
                        onPress={() => {
                          setOtroAbierto((prev) => ({ ...prev, [idx]: false }));
                          actualizar(idx, { cargo });
                        }}
                        style={[styles.chip, activo && styles.chipActivo]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: activo }}
                        accessibilityLabel={`Cargo ${cargo}`}
                      >
                        <Text style={[styles.textoChip, activo && styles.textoChipActivo]}>{cargo}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    testID={`integrante-${idx}-cargo-otro`}
                    disabled={bloqueado}
                    onPress={() => {
                      setOtroAbierto((prev) => ({ ...prev, [idx]: true }));
                      if (CARGOS_PERSONAL.includes(integrante.cargo)) actualizar(idx, { cargo: '' });
                    }}
                    style={[styles.chip, modoOtro && styles.chipActivo]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: modoOtro }}
                    accessibilityLabel="Otro cargo"
                  >
                    <Text style={[styles.textoChip, modoOtro && styles.textoChipActivo]}>Otro</Text>
                  </TouchableOpacity>
                </View>
                {modoOtro ? (
                  <TextInput
                    testID={`integrante-${idx}-cargo-texto`}
                    style={[styles.input, errorCargo ? styles.inputConError : null]}
                    value={integrante.cargo}
                    editable={!bloqueado}
                    onChangeText={(t) => {
                      setEditandoIdx((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
                      actualizar(idx, { cargo: t });
                    }}
                    placeholder="Escriba el cargo"
                    placeholderTextColor={TOKENS.placeholder}
                    accessibilityLabel={`Cargo de ${integrante.nombre}`}
                    autoCapitalize="sentences"
                  />
                ) : null}
                {errorCargo ? <Text style={styles.textoError}>{errorCargo}</Text> : null}

                <Text style={styles.etiqueta}>DNI (*)</Text>
                <TextInput
                  testID={`integrante-${idx}-dni`}
                  style={[styles.input, errorDni ? styles.inputConError : null]}
                  value={integrante.dni}
                  editable={!bloqueado}
                  onChangeText={(t) => actualizar(idx, { dni: limpiarDni(t) })}
                  keyboardType="number-pad"
                  maxLength={8}
                  placeholder="8 dígitos"
                  placeholderTextColor={TOKENS.placeholder}
                  accessibilityLabel={`DNI de ${integrante.nombre}`}
                />
                {errorDni ? <Text style={styles.textoError}>{errorDni}</Text> : null}
                {completo && !bloqueado ? (
                  <TouchableOpacity
                    testID={`integrante-listo-${idx}`}
                    style={[styles.botonDiscreto, styles.botonListo]}
                    accessibilityRole="button"
                    accessibilityLabel={`Listo, cerrar edición de ${integrante.nombre}`}
                    onPress={() => setEditandoIdx((prev) => ({ ...prev, [idx]: false }))}
                  >
                    <Text style={styles.textoDiscreto}>Listo</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}

      {!bloqueado ? (
        <View style={styles.filaAgregar}>
          <TextInput
            testID="input-nuevo-integrante"
            style={[styles.input, styles.inputFlex]}
            value={nuevoNombre}
            onChangeText={setNuevoNombre}
            placeholder="Nombre del técnico de apoyo"
            placeholderTextColor={TOKENS.placeholder}
            accessibilityLabel="Nombre del técnico de apoyo"
          />
          <TouchableOpacity
            testID="boton-agregar-integrante"
            onPress={agregar}
            style={styles.botonAgregar}
            accessibilityRole="button"
            accessibilityLabel="Agregar técnico"
          >
            <Text style={styles.textoAgregar}>Agregar</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  subtitulo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.inkSoft,
    marginTop: 8,
    marginBottom: 6,
  },
  tarjeta: {
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    padding: 12,
    marginBottom: 10,
  },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  identidad: { flex: 1 },
  nombre: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  resumen: { fontSize: TOKENS.fs.etiqueta, ...fuente('400'), color: TOKENS.inkSoft },
  botonDiscreto: {
    minHeight: ALTO_BOTON,
    minWidth: ALTO_BOTON,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonListo: { alignSelf: 'flex-end' },
  textoDiscreto: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.marca },
  botonQuitar: {
    minHeight: ALTO_BOTON,
    minWidth: ALTO_BOTON,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoQuitar: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.rojo,
  },
  etiqueta: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkSoft,
    marginTop: 6,
    marginBottom: 4,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  conError: {
    borderColor: TOKENS.rojo,
    borderWidth: 1.5,
    borderRadius: TOKENS.radius,
    padding: 4,
    backgroundColor: TOKENS.rojoInk,
  },
  chip: {
    minHeight: ALTO_BOTON,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
  chipActivo: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marca,
  },
  textoChip: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
  textoChipActivo: {
    color: TOKENS.sobreColor,
  },
  input: {
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: ALTO_BOTON,
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.ink,
    marginTop: 4,
  },
  inputConError: {
    borderColor: TOKENS.rojo,
    borderWidth: 2,
  },
  inputFlex: {
    flex: 1,
  },
  textoError: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.rojo,
    marginTop: 4,
  },
  filaAgregar: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  botonAgregar: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    minHeight: ALTO_BOTON,
    paddingHorizontal: 16,
    justifyContent: 'center',
    marginTop: 4,
  },
  textoAgregar: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
});
