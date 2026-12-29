import React from 'react';
import { StyleSheet, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { Chip } from './Chip';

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
          <Chip
            key={opcion.valor}
            testID={testIDPrefix ? `${testIDPrefix}-${opcion.valor}` : undefined}
            etiqueta={opcion.etiqueta}
            descripcion={opcion.descripcion}
            seleccionado={elegido}
            deshabilitado={deshabilitado}
            rol={multiple ? 'checkbox' : 'radio'}
            onPress={() => alTocar(opcion.valor)}
          />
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
});
