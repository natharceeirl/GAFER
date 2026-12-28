import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { Icono } from './Icono';

export interface OpcionChip<T extends string> {
  valor: T;
  etiqueta: string;
  descripcion?: string;
}

interface ChipGroupBaseProps<T extends string> {
  opciones: OpcionChip<T>[];
  /** Nombre del grupo para lectores de pantalla (por ejemplo "Estado de la estación"). */
  accesibleEtiqueta: string;
  /** Los chips tienen testID `${testIDPrefix}-${valor}`. */
  testIDPrefix?: string;
  deshabilitado?: boolean;
}

interface ChipGroupUnicoProps<T extends string> extends ChipGroupBaseProps<T> {
  multiple?: false;
  valor: T | undefined;
  onCambio: (valor: T) => void;
}

interface ChipGroupMultipleProps<T extends string> extends ChipGroupBaseProps<T> {
  multiple: true;
  valor: T[] | undefined;
  onCambio: (valores: T[]) => void;
}

export type ChipGroupProps<T extends string> = ChipGroupUnicoProps<T> | ChipGroupMultipleProps<T>;

/**
 * Opciones como chips grandes que se reparten en varias filas (sin menús desplegables).
 * Una sola elección (role radio) o varias (role checkbox). La opción elegida lleva relleno de marca y una
 * marca de verificación, así que no depende solo del color.
 */
export function ChipGroup<T extends string>(props: ChipGroupProps<T>): React.ReactElement {
  const { opciones, accesibleEtiqueta, testIDPrefix, deshabilitado = false } = props;
  const multiple = props.multiple === true;
  const elegidos: readonly T[] = Array.isArray(props.valor)
    ? props.valor
    : props.valor !== undefined
      ? [props.valor as T]
      : [];

  const alTocar = (valor: T) => {
    if (props.multiple === true) {
      const actuales = props.valor ?? [];
      props.onCambio(actuales.includes(valor) ? actuales.filter((v) => v !== valor) : [...actuales, valor]);
    } else {
      props.onCambio(valor);
    }
  };

  return (
    <View
      style={styles.grupo}
      accessibilityRole={multiple ? undefined : 'radiogroup'}
      accessibilityLabel={accesibleEtiqueta}
    >
      {opciones.map((opcion) => {
        const elegido = elegidos.includes(opcion.valor);
        return (
          <Pressable
            key={opcion.valor}
            testID={testIDPrefix ? `${testIDPrefix}-${opcion.valor}` : undefined}
            disabled={deshabilitado}
            onPress={() => alTocar(opcion.valor)}
            accessibilityRole={multiple ? 'checkbox' : 'radio'}
            accessibilityLabel={opcion.descripcion ? `${opcion.etiqueta}. ${opcion.descripcion}` : opcion.etiqueta}
            accessibilityState={{ checked: elegido, selected: elegido, disabled: deshabilitado }}
            style={({ pressed }) => [
              styles.chip,
              elegido ? styles.chipElegido : styles.chipLibre,
              pressed && !deshabilitado && styles.chipPresionado,
              pressed && !deshabilitado && (elegido ? styles.chipElegidoPresionado : styles.chipLibrePresionado),
              deshabilitado ? styles.chipInactivo : null,
            ]}
          >
            <View style={styles.filaEtiqueta}>
              {elegido ? <Icono nombre="confirmar" tamano="sm" color={TOKENS.marcaInk} /> : null}
              <Text style={[styles.etiqueta, styles.etiquetaFlexible, elegido ? styles.etiquetaElegida : styles.etiquetaLibre]}>
                {opcion.etiqueta}
              </Text>
            </View>
            {opcion.descripcion ? (
              <Text style={[styles.descripcion, elegido ? styles.etiquetaElegida : styles.descripcionLibre]}>
                {opcion.descripcion}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grupo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: TOKENS.esp.sm,
  },
  chip: {
    maxWidth: '100%',
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.lg,
    paddingVertical: TOKENS.esp.sm,
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
  },
  filaEtiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  etiquetaFlexible: {
    flexShrink: 1,
  },
  chipLibre: {
    backgroundColor: TOKENS.panelRaised,
    borderColor: TOKENS.ruleStrong,
  },
  chipPresionado: {
    transform: [{ scale: 0.97 }],
    opacity: 0.94,
  },
  chipLibrePresionado: {
    backgroundColor: TOKENS.panel,
    borderColor: TOKENS.ink,
  },
  chipElegido: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marcaBorde,
  },
  chipElegidoPresionado: {
    backgroundColor: TOKENS.marcaBorde,
  },
  chipInactivo: {
    opacity: 0.5,
  },
  etiqueta: {
    flexShrink: 1,
    ...fuente('700'),
    fontSize: TOKENS.fs.cuerpo,
  },
  etiquetaLibre: {
    color: TOKENS.ink,
  },
  etiquetaElegida: {
    color: TOKENS.sobreColor,
  },
  descripcion: {
    ...fuente('400'),
    fontSize: TOKENS.fs.nota,
    marginTop: 2,
  },
  descripcionLibre: {
    color: TOKENS.inkSoft,
  },
});
