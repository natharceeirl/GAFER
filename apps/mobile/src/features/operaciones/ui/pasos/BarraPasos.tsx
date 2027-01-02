import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, esPantallaBaja, Icono, usePantallaBaja } from '../../../../shared/ui';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { estadoAvancePaso } from '../../model/formulario-campo';
import { disposicionRecorrido } from '../../model/recorrido-estaciones';
import { cabeEstadoCompleto, ETIQUETA_AVANCE, type ResumenPaso } from './tipos';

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

const ESTADO_VISUAL = {
  completo: { icono: 'confirmar', color: TOKENS.verde },
  prellenado: { icono: 'editar', color: TOKENS.info },
  pendiente: { icono: 'advertencia', color: TOKENS.inkSoft },
  opcional: { icono: 'circulo', color: TOKENS.inkSoft },
} as const;

const BarraNavegacion: React.FC<BarraPasosNavegacionProps> = ({
  pasoActual,
  pasos,
  intentoFinalizar,
  onIrAlPaso,
}) => {
  const { width, fontScale } = useWindowDimensions();
  const baja = usePantallaBaja();
  const completo = cabeEstadoCompleto(width, pasos.length, fontScale);
  return (
    <View style={[styles.pasos, baja ? styles.pasosBajos : null]}>
      {pasos.map((paso) => {
        const actual = paso.numero === pasoActual;
        const estado = estadoAvancePaso(paso);
        const etiqueta = ETIQUETA_AVANCE[estado];
        const { icono, color } = ESTADO_VISUAL[estado];
        const colorEstado = intentoFinalizar && estado === 'pendiente' ? TOKENS.rojo : color;
        return (
          <Pressable
            key={paso.numero}
            testID={`segmento-paso-${paso.numero}`}
            onPress={() => onIrAlPaso(paso.numero)}
            accessibilityRole="button"
            accessibilityLabel={`Paso ${paso.numero}, ${paso.titulo}, ${etiqueta.texto}`}
            accessibilityState={{ selected: actual }}
            style={({ pressed }) => [
              styles.paso,
              pressed && styles.pasoPresionado,
              actual && styles.pasoActual,
              pressed && styles.controlPresionado,
            ]}
          >
            <View style={styles.filaNumeroPaso}>
              <Text style={styles.numeroPaso}>{paso.numero}</Text>
              <Icono nombre={icono} tamano="sm" color={colorEstado} />
            </View>
            {/* En un celular girado queda el ícono de color; el nombre accesible siempre dice el estado. */}
            {baja ? null : <Text style={[styles.estadoPaso, { color: colorEstado }]}>{completo ? etiqueta.texto : etiqueta.abreviado}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
};

/**
 * Barra inferior ergonómica para formularios por pasos en campo:
 * - Reserva el espacio izquierdo para "Anterior" para que "Siguiente" no salte bajo el pulgar.
 * - Diferencia visualmente "Finalizar servicio" de "Siguiente" para evitar cierres accidentales.
 * - Separa el spinner de "Guardar borrador" del de "Finalizar".
 * - Se colapsa a una tira compacta "Listo · ocultar teclado" mientras se escribe.
 * - Celular: una sola fila de 56 dp [Anterior] [Guardar] [Siguiente | Finalizar]; el aviso de guardado flota sobre la
 *   barra unos segundos (el "Paso X de N" ya figura en la barra de pasos de arriba). Girado, la misma fila más baja y
 *   con el aviso de datos faltantes dentro de ella. Tablet: dos filas, como antes.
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
  const baja = esPantallaBaja(width, height);
  const unaFila = celular || baja;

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
        <Pressable
          testID="boton-ocultar-teclado"
          style={({ pressed }) => [styles.botonOcultarTeclado, pressed && styles.controlPresionado]}
          onPress={() => Keyboard.dismiss()}
          accessibilityRole="button"
          accessibilityLabel="Ocultar teclado"
        >
          <Text style={styles.textoOcultarTeclado}>Listo · ocultar teclado</Text>
        </Pressable>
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
      style={unaFila ? styles.celularSiguiente : styles.botonSiguiente}
    />
  ) : (
    <Button
      testID={testIdFinalizar}
      // Celular: tres botones en una fila; el título completo se cortaría ("Finalizar s…"), así que va abreviado.
      titulo={totalFaltantes > 0 ? `Revisar (${faltantesTexto})` : celular ? 'Finalizar' : tituloFinalizar}
      icono={totalFaltantes > 0 ? 'advertencia' : 'confirmar'}
      accessibilityLabel={totalFaltantes > 0 ? undefined : tituloFinalizar}
      onPress={onFinalizar}
      deshabilitado={ocupado}
      cargando={finalizando}
      variante="primario"
      style={
        unaFila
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
        titulo={celular ? 'Atrás' : 'Anterior'}
        accessibilityLabel="Paso anterior"
        icono="anterior"
        onPress={onAnterior}
        variante="secundario"
        style={unaFila ? styles.celularAnterior : styles.botonAnterior}
      />
    ) : (
      <View style={unaFila ? styles.celularAnterior : styles.espacioAnterior} />
    );

  const tiraFaltantes =
    totalFaltantes > 0 && onIrAlSiguienteFaltante ? (
      <Pressable
        testID="tira-faltantes"
        style={({ pressed }) => [styles.tiraFaltantes, baja && styles.tiraEnFila, pressed && styles.controlPresionado]}
        onPress={onIrAlSiguienteFaltante}
        accessibilityRole="button"
        accessibilityLabel={`${totalFaltantes === 1 ? 'Falta 1 dato' : `Faltan ${faltantesTexto} datos`}. Ir al siguiente campo faltante`}
      >
        <Text style={styles.textoTiraFaltantes} numberOfLines={1}>
          {totalFaltantes === 1 ? 'Falta 1 dato por completar' : `Faltan ${faltantesTexto} datos por completar`}
        </Text>
        <Text style={styles.accionTiraFaltantes} numberOfLines={1}>{etiquetaIrAFaltante}</Text>
        <Icono nombre="siguiente" tamano="sm" color={TOKENS.rojo} />
      </Pressable>
    ) : null;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.barraSegura}>
      {unaFila && mensajeGuardado ? (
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
      {baja ? null : tiraFaltantes}

      {unaFila ? (
        <View testID="barra-pasos-una-fila" style={baja ? [styles.filaCelular, styles.filaBaja] : styles.filaCelular}>
          {botonAnterior}
          {baja ? tiraFaltantes : null}
          <Pressable
            testID="boton-guardar-borrador"
            style={({ pressed }) => [
              styles.celularGuardar,
              pressed && !ocupado && styles.controlPresionado,
              ocupado && styles.botonDeshabilitado,
            ]}
            onPress={onGuardarBorrador}
            disabled={ocupado}
            accessibilityRole="button"
            accessibilityLabel="Guardar borrador en el teléfono"
          >
            {guardandoBorrador ? null : <Icono nombre="guardar" tamano="sm" color={TOKENS.inkSoft} />}
            <Text style={styles.textoBotonBorrador} numberOfLines={1}>
              {guardandoBorrador ? 'Guardando…' : 'Guardar'}
            </Text>
          </Pressable>
          {botonSiguiente}
        </View>
      ) : (
      <View style={styles.barraAccionesFija}>
        {/* Sub-fila compacta de guardado de borrador */}
        <View style={styles.filaBorrador}>
          <Pressable
            testID="boton-guardar-borrador"
            style={({ pressed }) => [
              styles.botonBorradorCompacto,
              pressed && !ocupado && styles.controlPresionado,
              ocupado && styles.botonDeshabilitado,
            ]}
            onPress={onGuardarBorrador}
            disabled={ocupado}
            accessibilityRole="button"
            accessibilityLabel="Guardar borrador en el teléfono"
          >
            {guardandoBorrador ? null : <Icono nombre="guardar" tamano="sm" color={TOKENS.inkSoft} />}
            <Text style={styles.textoBotonBorrador} numberOfLines={1}>
              {guardandoBorrador ? 'Guardando…' : 'Guardar borrador'}
            </Text>
          </Pressable>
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
  filaNumeroPaso: { flexDirection: 'row', alignItems: 'center', gap: TOKENS.esp.xs },
  numeroPaso: { fontSize: TOKENS.fs.cuerpo, ...fuente('800'), color: TOKENS.ink },
  estadoPaso: { fontSize: TOKENS.fs.nota, ...fuente('700') },
  controlPresionado: { transform: [{ scale: 0.97 }], opacity: 0.94 },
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
    minHeight: TOKENS.toque,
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
    minHeight: TOKENS.toque,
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
  // Tableta: guardar y navegar en una sola fila, alineada con el ancho del formulario.
  barraAccionesFija: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    paddingHorizontal: TOKENS.esp.md,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  filaBorrador: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  botonBorradorCompacto: {
    flexShrink: 0,
    minHeight: TOKENS.toque,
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
  pasosBajos: { flexWrap: 'nowrap', paddingBottom: 0, paddingVertical: 2 },
  filaBaja: { height: 52 },
  tiraEnFila: { flex: 1.6, paddingVertical: 0, borderBottomWidth: 0, borderRadius: TOKENS.radiusSm },
  filaCelular: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: TOKENS.esp.sm,
  },
  celularAnterior: { flex: 1, minHeight: TOKENS.toque, height: TOKENS.toque, marginVertical: 0 },
  celularSiguiente: { flex: 1.3, minHeight: TOKENS.toque, height: TOKENS.toque, marginVertical: 0 },
  celularGuardar: {
    flex: 1,
    minHeight: TOKENS.toque,
    minWidth: TOKENS.toque,
    height: TOKENS.toque,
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
  celularFinalizar: { flex: 1.3, minHeight: TOKENS.toque, height: TOKENS.toque, marginVertical: 0, backgroundColor: TOKENS.verde, borderColor: TOKENS.verde },
  celularFinalizarPendiente: { flex: 1.3, minHeight: TOKENS.toque, height: TOKENS.toque, marginVertical: 0, paddingHorizontal: TOKENS.esp.xs, backgroundColor: TOKENS.naranja, borderColor: TOKENS.naranja },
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
    flex: 1.6,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  espacioAnterior: {
    flex: 0.85,
  },
  botonAnterior: {
    flex: 0.9,
    minHeight: TOKENS.toque,
    height: 54,
    marginVertical: 0,
  },
  botonSiguiente: {
    flex: 1.45,
    minHeight: TOKENS.toque,
    height: 54,
    marginVertical: 0,
  },
  botonFinalizar: {
    flex: 1.45,
    minHeight: TOKENS.toque,
    height: 54,
    marginVertical: 0,
    backgroundColor: TOKENS.verde,
    borderColor: TOKENS.verde,
  },
  botonFinalizarPendiente: {
    flex: 1.45,
    minHeight: TOKENS.toque,
    height: 54,
    marginVertical: 0,
    backgroundColor: TOKENS.naranja,
    borderColor: TOKENS.naranja,
  },
});
