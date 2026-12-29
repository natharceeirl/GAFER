import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { Chip } from '../../../../shared/ui';
import { OPCIONES_VISIBLES, filtrarOpciones, opcionesVisibles } from '../../model/catalogos-texto';

export interface SelectorCatalogoTextoProps {
  /** Texto del encabezado (por ejemplo, "Hallazgos observados"). */
  titulo: string;
  /** Identificador para los testID (por ejemplo, "hallazgos"). */
  clave: string;
  opciones: readonly string[];
  marcados: readonly string[];
  onAlternar: (texto: string) => void;
}

/**
 * Selección rápida de textos de un catálogo: las primeras opciones como chips (≥ 48 dp) y, si hay más,
 * "Ver todos (N)" abre una hoja con búsqueda. Tocar una opción la marca o la desmarca.
 */
export const SelectorCatalogoTexto: React.FC<SelectorCatalogoTextoProps> = ({ titulo, clave, opciones, marcados, onAlternar }) => {
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState('');
  const visibles = opcionesVisibles(opciones, marcados);
  const coincidencias = filtrarOpciones(opciones, consulta);

  const cerrar = () => {
    setAbierto(false);
    setConsulta('');
  };

  return (
    <View testID={`catalogo-${clave}`}>
      <Text style={estilos.etiqueta}>{titulo}</Text>
      <View style={estilos.chips}>
        {visibles.map((texto) => {
          const activo = marcados.includes(texto);
          return (
            <Chip
              key={texto}
              rol="checkbox"
              testID={`catalogo-${clave}-chip`}
              etiqueta={texto}
              seleccionado={activo}
              onPress={() => onAlternar(texto)}
            />
          );
        })}
        {opciones.length > OPCIONES_VISIBLES ? (
          <Chip
            rol="button"
            testID={`catalogo-${clave}-ver-todos`}
            etiqueta={`Ver todos (${opciones.length})`}
            accesibleEtiqueta={`Ver todos los ${opciones.length} de ${titulo}`}
            onPress={() => setAbierto(true)}
          />
        ) : null}
      </View>

      <Modal visible={abierto} transparent animationType="fade" onRequestClose={cerrar}>
        <View style={estilos.fondo}>
          <View testID={`catalogo-${clave}-hoja`} style={estilos.hoja} accessibilityViewIsModal>
            <Text style={estilos.tituloHoja} accessibilityRole="header">
              {titulo}
            </Text>
            <TextInput
              testID={`catalogo-${clave}-buscar`}
              style={estilos.buscador}
              value={consulta}
              onChangeText={setConsulta}
              placeholder="Buscar"
              placeholderTextColor={TOKENS.placeholder}
              accessibilityLabel={`Buscar en ${titulo}`}
              autoCorrect={false}
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              {coincidencias.length === 0 ? <Text style={estilos.vacio}>Sin coincidencias</Text> : null}
              {coincidencias.map((texto) => {
                const activo = marcados.includes(texto);
                return (
                  <Chip
                    key={texto}
                    rol="checkbox"
                    testID={`catalogo-${clave}-fila`}
                    etiqueta={texto}
                    seleccionado={activo}
                    onPress={() => onAlternar(texto)}
                    style={estilos.fila}
                  />
                );
              })}
            </ScrollView>
            <Pressable
              testID={`catalogo-${clave}-cerrar`}
              onPress={cerrar}
              style={estilos.cerrar}
              accessibilityRole="button"
              accessibilityLabel="Listo"
            >
              <Text style={estilos.textoCerrar}>Listo</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const estilos = StyleSheet.create({
  etiqueta: { fontSize: TOKENS.fs.cuerpo, ...fuente('800'), color: TOKENS.inkSoft, marginTop: 8, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  fondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  hoja: { backgroundColor: TOKENS.sobreColor, borderRadius: TOKENS.radius, padding: 16, maxHeight: '85%', width: '100%', maxWidth: 640, alignSelf: 'center' },
  tituloHoja: { fontSize: TOKENS.fs.cuerpo, ...fuente('800'), color: TOKENS.ink, marginBottom: 8 },
  buscador: {
    minHeight: TOKENS.toque,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 12,
    marginBottom: 8,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  fila: { marginBottom: 6 },
  vacio: { fontSize: TOKENS.fs.cuerpo, color: TOKENS.inkSoft, paddingVertical: 12 },
  cerrar: {
    minHeight: TOKENS.toquePrincipal,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
    marginTop: 8,
  },
  textoCerrar: { fontSize: TOKENS.fs.cuerpo, ...fuente('700'), color: TOKENS.sobreColor },
});
