import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icono } from '../../../../shared/ui';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { estadoAvancePaso } from '../../model/formulario-campo';
import { disposicionRecorrido } from '../../model/recorrido-estaciones';
import { ETIQUETA_AVANCE, type ResumenPaso } from './tipos';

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

interface BarraPasosNavegacionProps {
  pasoActual: number;
  pasos: readonly ResumenPaso[];
  intentoFinalizar: boolean;
  onIrAlPaso: (numero: number) => void;
}

export const BarraPasos: React.FC<BarraPasosProps | BarraPasosNavegacionProps> = (props) =>
  'pasos' in props ? <BarraNavegacion {...props} /> : <BarraAcciones {...props} />;

const BarraNavegacion: React.FC<BarraPasosNavegacionProps> = ({
  pasoActual,
  pasos,
  intentoFinalizar,
  onIrAlPaso,
}) => (
  <View style={styles.pasos}>
    {pasos.map((paso) => {
      const actual = paso.numero === pasoActual;
      const estado = estadoAvancePaso(paso);
      const etiqueta = ETIQUETA_AVANCE[estado];
      return (
        <Pressable
          key={paso.numero}
          testID={`segmento-paso-${paso.numero}`}
          onPress={() => onIrAlPaso(paso.numero)}
          accessibilityRole="button"
          accessibilityLabel={`Paso ${paso.numero}, ${paso.titulo}, ${etiqueta.texto}`}
          accessibilityState={{ selected: actual }}
          style={({ pressed }) => [styles.paso, pressed && styles.pasoPresionado, actual && styles.pasoActual]}
        >
          <Text style={styles.numeroPaso}>{paso.numero}</Text>
          <Text style={[styles.estadoPaso, estilosEstado[estado], intentoFinalizar && estado === 'pendiente' && styles.pasoConFaltantes]}>
            {etiqueta.abreviado}
          </Text>
        </Pressable>
      );
    })}
  </View>
);

/**
 * Barra inferior ergonómica para formularios por pasos en campo:
 * - Reserva el espacio izquierdo para "Anterior" para que "Siguiente" no salte bajo el pulgar.
 * - Diferencia visualmente "Finalizar servicio" de "Siguiente" para evitar cierres accidentales.
 * - Separa el spinner de "Guardar borrador" del de "Finalizar".
 * - Se colapsa a una tira compacta "Listo · ocultar teclado" mientras se escribe.
 * - Celular: una sola fila de 56 dp [Anterior] [Guardar] [Siguiente | Finalizar]; el aviso de guardado flota sobre la
 *   barra unos segundos (el "Paso X de N" ya figura en la barra de pasos de arriba). Tablet: dos filas, como antes.
 */
const BarraAcciones: React.FC<BarraPasosProps> = ({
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
  etiquetaIrAFaltante = 'Ir al siguiente',
  onIrAlSiguienteFaltante,
}) => {
  const [tecladoAbierto, setTecladoAbierto] = useState(false);
  const { width, height } = useWindowDimensions();
  const celular = disposicionRecorrido(width, height) === 'celular';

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

  const botonSiguiente = !esUltimoPaso ? (
    <Button
      testID="boton-paso-siguiente"
      titulo="Siguiente"
      icono="siguiente"
      iconoAlFinal
      onPress={onSiguiente}
      variante="primario"
      style={celular ? styles.celularSiguiente : styles.botonSiguiente}
    />
  ) : (
    <Button
      testID={testIdFinalizar}
      // Celular: tres botones en una fila; el título completo se cortaría ("Finalizar s…"), así que va abreviado.
      titulo={totalFaltantes > 0 ? `Revisar (${faltantesTexto})` : celular ? 'Finalizar' : tituloFinalizar}
      icono={totalFaltantes > 0 ? undefined : 'confirmar'}
      accessibilityLabel={totalFaltantes > 0 ? undefined : tituloFinalizar}
      onPress={onFinalizar}
      deshabilitado={ocupado}
      cargando={finalizando}
      variante="primario"
      style={
        celular
          ? totalFaltantes > 0
            ? styles.celularFinalizarPendiente
            : styles.celularFinalizar
          : totalFaltantes > 0
            ? styles.botonFinalizarPendiente
            : styles.botonFinalizar
      }
    />
  );

  const botonAnterior =
    pasoActual > 1 ? (
      <Button
        testID="boton-paso-anterior"
        titulo="Anterior"
        icono="anterior"
        onPress={onAnterior}
        variante="secundario"
        style={celular ? styles.celularAnterior : styles.botonAnterior}
      />
    ) : (
      <View style={celular ? styles.celularAnterior : styles.espacioAnterior} />
    );

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.barraSegura}>
      {celular && mensajeGuardado ? (
        <View pointerEvents="none" style={styles.toqueGuardado}>
          <Icono nombre="confirmar" tamano="sm" color={TOKENS.verdeInk} />
          <Text
            testID="confirmacion-borrador-guardado"
            style={styles.toqueGuardadoTexto}
            numberOfLines={1}
            accessibilityLiveRegion="polite"
          >
            {mensajeGuardado}
          </Text>
        </View>
      ) : null}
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
          <Icono nombre="siguiente" tamano="sm" color={TOKENS.rojo} />
        </TouchableOpacity>
      ) : null}

      {celular ? (
        <View testID="barra-pasos-una-fila" style={styles.filaCelular}>
          {botonAnterior}
          <TouchableOpacity
            testID="boton-guardar-borrador"
            style={[styles.celularGuardar, ocupado && styles.botonDeshabilitado]}
            onPress={onGuardarBorrador}
            disabled={ocupado}
            accessibilityRole="button"
            accessibilityLabel="Guardar borrador en el teléfono"
          >
            {guardandoBorrador ? null : <Icono nombre="guardar" tamano="sm" color={TOKENS.inkSoft} />}
            <Text style={styles.textoBotonBorrador} numberOfLines={1}>
              {guardandoBorrador ? 'Guardando…' : 'Guardar'}
            </Text>
          </TouchableOpacity>
          {botonSiguiente}
        </View>
      ) : (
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
            {guardandoBorrador ? null : <Icono nombre="guardar" tamano="sm" color={TOKENS.inkSoft} />}
            <Text style={styles.textoBotonBorrador} numberOfLines={1}>
              {guardandoBorrador ? 'Guardando…' : 'Guardar borrador'}
            </Text>
          </TouchableOpacity>
          {mensajeGuardado ? (
            <View style={styles.confirmacionGuardado}>
              <Icono nombre="confirmar" tamano="sm" color={TOKENS.verde} />
              <Text
                testID="confirmacion-borrador-guardado"
                style={styles.confirmacionGuardadoTexto}
                numberOfLines={1}
                accessibilityLiveRegion="polite"
              >
                {mensajeGuardado}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Fila principal de navegación / cierre */}
        <View style={styles.filaNavegacion}>
          {botonAnterior}
          {botonSiguiente}
        </View>
      </View>
      )}
    </SafeAreaView>
  );
};

const estilosEstado = StyleSheet.create({
  completo: { color: TOKENS.verde },
  prellenado: { color: TOKENS.info },
  pendiente: { color: TOKENS.inkSoft },
  opcional: { color: TOKENS.inkSoft },
});

const styles = StyleSheet.create({
  pasos: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: TOKENS.esp.xs,
    paddingHorizontal: TOKENS.esp.sm,
    paddingBottom: TOKENS.esp.sm,
  },
  paso: {
    minWidth: TOKENS.toque,
    minHeight: TOKENS.toque,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.xs,
    borderWidth: 2,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    backgroundColor: TOKENS.panelRaised,
  },
  pasoPresionado: { backgroundColor: TOKENS.bg },
  pasoActual: { borderColor: TOKENS.marca, backgroundColor: TOKENS.verdeInk },
  numeroPaso: { fontSize: TOKENS.fs.cuerpo, ...fuente('800'), color: TOKENS.ink },
  estadoPaso: { fontSize: TOKENS.fs.nota, ...fuente('700') },
  pasoConFaltantes: { color: TOKENS.rojo },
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  botonDeshabilitado: {
    opacity: 0.55,
  },
  textoBotonBorrador: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.inkSoft,
  },
  confirmacionGuardado: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  confirmacionGuardadoTexto: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('800'),
    color: TOKENS.verde,
    flexShrink: 1,
    textAlign: 'right',
  },
  filaCelular: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: TOKENS.esp.sm,
  },
  celularAnterior: { flex: 1, minHeight: 48, height: 48, marginVertical: 0 },
  celularSiguiente: { flex: 1.3, minHeight: 48, height: 48, marginVertical: 0 },
  celularGuardar: {
    flex: 1,
    height: 48,
    paddingHorizontal: 8,
    borderRadius: TOKENS.radiusSm,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    backgroundColor: TOKENS.panel,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  celularFinalizar: { flex: 1.3, minHeight: 48, height: 48, marginVertical: 0, backgroundColor: TOKENS.verde, borderColor: TOKENS.verde },
  celularFinalizarPendiente: { flex: 1.3, minHeight: 48, height: 48, marginVertical: 0, backgroundColor: TOKENS.naranja, borderColor: TOKENS.naranja },
  toqueGuardado: {
    position: 'absolute',
    bottom: '100%',
    alignSelf: 'center',
    marginBottom: 6,
    maxWidth: '92%',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: TOKENS.ink,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    elevation: 6,
    zIndex: 10,
  },
  toqueGuardadoTexto: { flexShrink: 1, fontSize: TOKENS.fs.etiqueta, ...fuente('800'), color: '#ffffff' },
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
