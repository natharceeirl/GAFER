import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../../../shared/ui';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';

export interface BarraPasosProps {
  pasoActual: number;
  totalPasos: number;
  onAnterior: () => void;
  onSiguiente: () => void;
  onFinalizar: () => void;
  onGuardarBorrador: () => void;
  testIdFinalizar?: string;
  tituloFinalizar?: string;
  guardandoBorrador?: boolean;
  finalizando?: boolean;
  deshabilitado?: boolean;
  mensajeGuardado?: string | null;
  totalFaltantes?: number;
  etiquetaIrAFaltante?: string;
  onIrAlSiguienteFaltante?: () => void;
}

/**
 * Barra inferior ergonómica para formularios por pasos en campo:
 * - Reserva el espacio izquierdo para "Anterior" para que "Siguiente" no salte bajo el pulgar.
 * - Diferencia visualmente "Finalizar servicio" de "Siguiente" para evitar cierres accidentales.
 * - Separa el spinner de "Guardar borrador" del de "Finalizar".
 * - Se colapsa a una tira compacta "Listo · ocultar teclado" mientras se escribe.
 */
export const BarraPasos: React.FC<BarraPasosProps> = ({
  pasoActual,
  totalPasos,
  onAnterior,
  onSiguiente,
  onFinalizar,
  onGuardarBorrador,
  testIdFinalizar = 'boton-cerrar-inspeccion',
  tituloFinalizar = 'Finalizar servicio',
  guardandoBorrador = false,
  finalizando = false,
  deshabilitado = false,
  mensajeGuardado = null,
  totalFaltantes = 0,
  etiquetaIrAFaltante = 'Ir al siguiente ›',
  onIrAlSiguienteFaltante,
}) => {
  const [tecladoAbierto, setTecladoAbierto] = useState(false);

  useEffect(() => {
    const subShow = Keyboard?.addListener?.('keyboardDidShow', () => setTecladoAbierto(true));
    const subHide = Keyboard?.addListener?.('keyboardDidHide', () => setTecladoAbierto(false));
    return () => {
      subShow?.remove?.();
      subHide?.remove?.();
    };
  }, []);

  const esUltimoPaso = pasoActual >= totalPasos;
  const faltantesTexto = totalFaltantes > 99 ? '99+' : String(totalFaltantes);
  const ocupado = guardandoBorrador || finalizando || deshabilitado;

  if (tecladoAbierto) {
    return (
      <View style={styles.barraTeclado}>
        <TouchableOpacity
          testID="boton-ocultar-teclado"
          style={styles.botonOcultarTeclado}
          onPress={() => Keyboard.dismiss()}
          accessibilityRole="button"
          accessibilityLabel="Ocultar teclado"
        >
          <Text style={styles.textoOcultarTeclado}>Listo · ocultar teclado</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.barraSegura}>
      {totalFaltantes > 0 && onIrAlSiguienteFaltante ? (
        <TouchableOpacity
          testID="tira-faltantes"
          style={styles.tiraFaltantes}
          onPress={onIrAlSiguienteFaltante}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Faltan ${faltantesTexto} datos. Ir al siguiente campo faltante`}
        >
          <Text style={styles.textoTiraFaltantes} numberOfLines={1}>
            {totalFaltantes === 1 ? 'Falta 1 dato por completar' : `Faltan ${faltantesTexto} datos por completar`}
          </Text>
          <Text style={styles.accionTiraFaltantes} numberOfLines={1}>{etiquetaIrAFaltante}</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.barraAccionesFija}>
        {/* Sub-fila compacta de guardado de borrador */}
        <View style={styles.filaBorrador}>
          <TouchableOpacity
            testID="boton-guardar-borrador"
            style={[styles.botonBorradorCompacto, ocupado && styles.botonDeshabilitado]}
            onPress={onGuardarBorrador}
            disabled={ocupado}
            accessibilityRole="button"
            accessibilityLabel="Guardar borrador en el teléfono"
          >
            <Text style={styles.textoBotonBorrador} numberOfLines={1}>
              {guardandoBorrador ? 'Guardando…' : 'Guardar borrador'}
            </Text>
          </TouchableOpacity>
          {mensajeGuardado ? (
            <Text
              testID="confirmacion-borrador-guardado"
              style={styles.confirmacionGuardadoTexto}
              numberOfLines={1}
              accessibilityLiveRegion="polite"
            >
              ✓ {mensajeGuardado}
            </Text>
          ) : (
            <Text style={styles.textoAutoguardado} numberOfLines={1}>
              Paso {pasoActual} de {totalPasos}
            </Text>
          )}
        </View>

        {/* Fila principal de navegación / cierre */}
        <View style={styles.filaNavegacion}>
          {pasoActual > 1 ? (
            <Button
              testID="boton-paso-anterior"
              titulo="‹ Anterior"
              onPress={onAnterior}
              variante="secundario"
              style={styles.botonAnterior}
            />
          ) : (
            <View style={styles.espacioAnterior} />
          )}

          {!esUltimoPaso ? (
            <Button
              testID="boton-paso-siguiente"
              titulo="Siguiente ›"
              onPress={onSiguiente}
              variante="primario"
              style={styles.botonSiguiente}
            />
          ) : (
            <Button
              testID={testIdFinalizar}
              titulo={
                totalFaltantes > 0
                  ? `Revisar (${faltantesTexto})`
                  : `✓ ${tituloFinalizar}`
              }
              onPress={onFinalizar}
              deshabilitado={ocupado}
              cargando={finalizando}
              variante="primario"
              style={
                totalFaltantes > 0 ? styles.botonFinalizarPendiente : styles.botonFinalizar
              }
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  barraSegura: {
    backgroundColor: TOKENS.panelRaised,
    borderTopWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
  },
  barraTeclado: {
    backgroundColor: TOKENS.panelRaised,
    borderTopWidth: 1,
    borderColor: TOKENS.ruleStrong,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: 6,
    alignItems: 'flex-end',
  },
  botonOcultarTeclado: {
    minHeight: 40,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: TOKENS.radiusSm,
    backgroundColor: TOKENS.panel,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
  },
  textoOcultarTeclado: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.marca,
  },
  tiraFaltantes: {
    backgroundColor: TOKENS.rojoInk,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.rojo,
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  textoTiraFaltantes: {
    flex: 1,
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.rojo,
  },
  accionTiraFaltantes: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('900'),
    color: TOKENS.rojo,
  },
  barraAccionesFija: {
    paddingHorizontal: TOKENS.esp.md,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  filaBorrador: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  botonBorradorCompacto: {
    flexShrink: 0,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonDeshabilitado: {
    opacity: 0.55,
  },
  textoBotonBorrador: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.inkSoft,
  },
  confirmacionGuardadoTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.verde,
    flex: 1,
    textAlign: 'right',
  },
  textoAutoguardado: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkFaint,
    flex: 1,
    textAlign: 'right',
  },
  filaNavegacion: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  espacioAnterior: {
    flex: 0.85,
  },
  botonAnterior: {
    flex: 0.9,
    minHeight: 54,
    height: 54,
    marginVertical: 0,
  },
  botonSiguiente: {
    flex: 1.45,
    minHeight: 54,
    height: 54,
    marginVertical: 0,
  },
  botonFinalizar: {
    flex: 1.45,
    minHeight: 54,
    height: 54,
    marginVertical: 0,
    backgroundColor: TOKENS.verde,
    borderColor: TOKENS.verde,
  },
  botonFinalizarPendiente: {
    flex: 1.45,
    minHeight: 54,
    height: 54,
    marginVertical: 0,
    backgroundColor: TOKENS.naranja,
    borderColor: TOKENS.naranja,
  },
});
