import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { avisar } from './AvisoBreve';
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
  /** Fecha mínima "AAAA-MM-DD" (p. ej. un vencimiento no puede ser pasado). */
  minimo?: string;
  /** Fecha máxima "AAAA-MM-DD" (p. ej. la fecha del servicio no puede ser futura). */
  maximo?: string;
  testID?: string;
}

/** Mensaje si la fecha queda fuera de los límites; null si está dentro o no hay límites. */
export function fueraDeRango(fecha: string | undefined, minimo?: string, maximo?: string): string | null {
  if (!esFechaValida(fecha)) return null;
  if (esFechaValida(minimo) && fecha! < minimo!) return `La fecha no puede ser anterior al ${fechaLegible(minimo)}.`;
  if (esFechaValida(maximo) && fecha! > maximo!) return `La fecha no puede ser posterior al ${fechaLegible(maximo)}.`;
  return null;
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
  minimo,
  maximo,
  testID,
}) => {
  const [rechazo, setRechazo] = useState<string | null>(null);
  const tiene = esFechaValida(valor);
  const elegir = (fecha: string) => {
    const problema = fueraDeRango(fecha, minimo, maximo);
    setRechazo(problema);
    if (!problema) onCambio(fecha);
  };
  const atajos = [
    ...(mostrarHoy ? [
      { id: 'hoy', texto: 'Hoy', fecha: fechaHoy },
      { id: 'ayer', texto: 'Ayer', fecha: () => ajustarFecha(undefined, -1) },
    ] : []),
    ...(atajosFuturos ? [
      { id: 'mas-1-anio', texto: '+1 año', fecha: () => fechaEnAnios(1) },
      { id: 'mas-2-anios', texto: '+2 años', fecha: () => fechaEnAnios(2) },
    ] : []),
  ].filter((atajo) => !fueraDeRango(atajo.fecha(), minimo, maximo));
  const abrir = () => {
    const limites = {
      ...(esFechaValida(minimo) ? { minimo: fechaADate(minimo) } : {}),
      ...(esFechaValida(maximo) ? { maximo: fechaADate(maximo) } : {}),
    };
    const abierto = abrirSelectorSistema('date', fechaADate(valor), (d) => elegir(dateAFecha(d)), limites);
    if (!abierto) {
      avisar('No se pudo abrir el selector. Intente de nuevo; si sigue fallando, reinicie la app.', { tipo: 'error' });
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
            onPress={() => elegir(atajo.fecha())}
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
      {!error && (rechazo ?? fueraDeRango(valor, minimo, maximo)) ? (
        <Text testID={id('fuera-de-rango')} style={styles.error}>{rechazo ?? fueraDeRango(valor, minimo, maximo)}</Text>
      ) : null}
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
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 2,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
  },
  atajoTexto: { color: TOKENS.ink, ...fuente('700'), fontSize: TOKENS.fs.cuerpo },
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
