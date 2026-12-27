import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { abrirSelectorSistema } from './selector-sistema';
import { ajustarFecha, dateAFecha, esFechaValida, fechaADate, fechaHoy, fechaLegible } from './tiempo';

export interface SelectorFechaProps {
  label: string;
  /** Fecha "AAAA-MM-DD"; vacía si todavía no se eligió. */
  valor: string | undefined;
  onCambio: (fecha: string) => void;
  /** Si se da, aparece "Quitar" para dejar la fecha sin elegir (campos opcionales). */
  onQuitar?: () => void;
  /** Muestra "Hoy" y "Ayer" (por defecto sí). Los campos de vencimiento existentes usan false. */
  mostrarHoy?: boolean;
  /** Muestra los atajos de vencimiento. Por defecto se muestran cuando mostrarHoy es false. */
  atajosFuturos?: boolean;
  error?: string | null;
  deshabilitado?: boolean;
  testID?: string;
}

/** Suma años a la fecha local de hoy. El 29 de febrero se ajusta al último día del mes. */
function fechaEnAnios(anios: number): string {
  const hoy = new Date();
  const anio = hoy.getFullYear() + anios;
  const mes = hoy.getMonth();
  const ultimoDia = new Date(anio, mes + 1, 0).getDate();
  return dateAFecha(new Date(anio, mes, Math.min(hoy.getDate(), ultimoDia)));
}

/** Abre el calendario del sistema y ofrece atajos que devuelven la misma fecha local ISO. */
export const SelectorFecha: React.FC<SelectorFechaProps> = ({
  label,
  valor,
  onCambio,
  onQuitar,
  mostrarHoy = true,
  atajosFuturos = !mostrarHoy,
  error,
  deshabilitado,
  testID,
}) => {
  const tiene = esFechaValida(valor);
  const atajos = [
    ...(mostrarHoy ? [
      { id: 'hoy', texto: 'Hoy', fecha: fechaHoy },
      { id: 'ayer', texto: 'Ayer', fecha: () => ajustarFecha(undefined, -1) },
    ] : []),
    ...(atajosFuturos ? [
      { id: 'mas-1-anio', texto: '+1 año', fecha: () => fechaEnAnios(1) },
      { id: 'mas-2-anios', texto: '+2 años', fecha: () => fechaEnAnios(2) },
    ] : []),
  ];
  const abrir = () => {
    const abierto = abrirSelectorSistema('date', fechaADate(valor), (d) => onCambio(dateAFecha(d)));
    if (!abierto) {
      Alert.alert('No se pudo abrir el selector', 'Intente de nuevo. Si sigue fallando, reinicie la app.');
    }
  };
  const id = (sufijo: string) => (testID ? `${testID}-${sufijo}` : undefined);

  return (
    <View style={styles.contenedor}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.fila}>
        <TouchableOpacity
          testID={id('abrir')}
          disabled={deshabilitado}
          style={[styles.campo, error ? styles.campoError : null, deshabilitado && styles.inactivo]}
          onPress={abrir}
          accessibilityRole="button"
          accessibilityLabel={`${label}: elegir fecha`}
        >
          <Text testID={id('valor')} style={[styles.valor, !tiene && styles.valorVacio]}>
            {tiene ? fechaLegible(valor) : 'Elegir fecha'}
          </Text>
        </TouchableOpacity>
        {atajos.map((atajo) => (
          <TouchableOpacity
            key={atajo.id}
            testID={id(atajo.id)}
            disabled={deshabilitado}
            style={[styles.atajo, deshabilitado && styles.inactivo]}
            onPress={() => onCambio(atajo.fecha())}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${atajo.texto}`}
          >
            <Text style={styles.atajoTexto}>{atajo.texto}</Text>
          </TouchableOpacity>
        ))}
        {onQuitar && tiene ? (
          <TouchableOpacity
            testID={id('quitar')}
            disabled={deshabilitado}
            style={[styles.atajoSecundario, deshabilitado && styles.inactivo]}
            onPress={onQuitar}
            accessibilityRole="button"
            accessibilityLabel={`${label}: quitar la fecha`}
          >
            <Text style={styles.atajoSecundarioTexto}>Quitar</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  contenedor: { marginVertical: 4 },
  label: { fontSize: TOKENS.fs.etiqueta, ...fuente('700'), color: TOKENS.inkSoft, marginBottom: 3 },
  fila: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  campo: {
    flex: 1,
    minWidth: 128,
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
  campoError: { borderColor: TOKENS.rojo, borderWidth: 2 },
  valor: { fontSize: 16, ...fuente('700'), color: TOKENS.ink },
  valorVacio: { color: TOKENS.inkFaint, ...fuente('500') },
  atajo: {
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
  },
  atajoTexto: { color: TOKENS.marcaInk, ...fuente('700'), fontSize: TOKENS.fs.cuerpo },
  atajoSecundario: {
    minHeight: TOKENS.toque,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.rule,
    borderRadius: TOKENS.radius,
  },
  atajoSecundarioTexto: { color: TOKENS.ink, ...fuente('700'), fontSize: TOKENS.fs.cuerpo },
  inactivo: { opacity: 0.5 },
  error: { ...fuente('400'), color: TOKENS.rojo, fontSize: TOKENS.fs.etiqueta, marginTop: 3 },
});
