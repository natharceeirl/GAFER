import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { generarPngFirmaBase64 } from '../model/firma-png';
import {
  PuntoFirma,
  tieneTrazosValidos,
  TrazoFirma,
} from '../model/firma-svg';
import { TOKENS } from '../../../shared/theme/tokens';
import { fuente } from '../../../shared/theme/tipografia';

export interface ResultadoFirma {
  firmaBase64: string | null;
  responsableNoDisponible: boolean;
  motivoNoDisponible?: string;
}

export interface FirmaPadModalProps {
  visible: boolean;
  // API FormularioCampoScreen (captura simple de firma SVG Base64)
  firmanteNombre?: string;
  firmanteCargo?: string;
  onCancelar?: () => void;
  onConfirmar?: (firmaDataUri: string) => void;
  // API FormularioDrtScreen (con opción de responsable no disponible)
  onCerrar?: () => void;
  onGuardar?: (resultado: ResultadoFirma) => void | Promise<void>;
  nombreContactoInicial?: string;
  cargoContactoInicial?: string;
  responsableNoDisponibleInicial?: boolean;
  motivoNoDisponibleInicial?: string;
  /** Título del modal; por defecto la firma de conformidad del cliente. */
  titulo?: string;
  /** Permite alternar "Responsable no disponible" dentro del modal. Por defecto true cuando se usa `onGuardar`. */
  permitirNoDisponible?: boolean;
}

const ANCHO_LIENZO_DEFECTO = 320;
const ALTO_LIENZO = 220;
const ALTO_LIENZO_MAX = 300;
/** Botones del modal: al menos 56 dp para firmar con guantes o con prisa. */
const ALTO_BOTON = 56;

/** Lienzo más alto en pantallas grandes (tablet), sin pasar de 300 dp. */
export function altoLienzoPara(altoPantalla: number): number {
  return Math.max(ALTO_LIENZO, Math.min(ALTO_LIENZO_MAX, Math.round(altoPantalla * 0.28)));
}

interface SegmentoTrazo {
  key: string;
  left: number;
  top: number;
  width: number;
  angleDeg: number;
}

function construirSegmentos(trazos: TrazoFirma[]): SegmentoTrazo[] {
  const segmentos: SegmentoTrazo[] = [];
  trazos.forEach((trazo, tIdx) => {
    for (let i = 1; i < trazo.length; i += 1) {
      const a = trazo[i - 1];
      const b = trazo[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.5) continue;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      segmentos.push({
        key: `${tIdx}-${i}`,
        left: midX - dist / 2,
        top: midY - 1.25,
        width: dist,
        angleDeg,
      });
    }
  });
  return segmentos;
}

function limitarPunto(x: number, y: number, ancho: number, alto: number): PuntoFirma {
  return {
    x: Math.max(0, Math.min(ancho, x)),
    y: Math.max(0, Math.min(alto, y)),
  };
}

/**
 * Modal táctil unificado de captura de firma de conformidad en campo (GAF-34/GAF-36).
 * Soporta tanto la interfaz directa (`onConfirmar`/`onCancelar` de FormularioCampoScreen)
 * como la interfaz con opción de ausencia (`onGuardar`/`onCerrar` de FormularioDrtScreen).
 * Serializa trazos reales a un PNG `data:image/png;base64,...` sin usar el global Node `Buffer`.
 */
export const FirmaPadModal: React.FC<FirmaPadModalProps> = ({
  visible,
  firmanteNombre,
  firmanteCargo,
  onCancelar,
  onConfirmar,
  onCerrar,
  onGuardar,
  nombreContactoInicial,
  cargoContactoInicial,
  responsableNoDisponibleInicial = false,
  motivoNoDisponibleInicial = '',
  permitirNoDisponible,
  titulo = 'Firma de conformidad del cliente',
}) => {
  const { height: altoPantalla } = useWindowDimensions();
  const altoLienzo = altoLienzoPara(altoPantalla);
  const mostrarOpcionNoDisponible = permitirNoDisponible ?? Boolean(onGuardar);

  const [trazos, setTrazos] = useState<TrazoFirma[]>([]);
  const [errorTrazo, setErrorTrazo] = useState<string | null>(null);
  const [tamanoLienzo, setTamanoLienzo] = useState({
    ancho: ANCHO_LIENZO_DEFECTO,
    alto: altoLienzo,
  });
  const [noDisponible, setNoDisponible] = useState<boolean>(
    mostrarOpcionNoDisponible ? responsableNoDisponibleInicial : false,
  );
  const [motivo, setMotivo] = useState<string>(motivoNoDisponibleInicial);

  const trazoActivoRef = useRef<TrazoFirma>([]);
  const tamanoLienzoRef = useRef(tamanoLienzo);
  tamanoLienzoRef.current = tamanoLienzo;
  const noDisponibleRef = useRef<boolean>(noDisponible);
  noDisponibleRef.current = mostrarOpcionNoDisponible ? noDisponible : false;

  const handleLayoutLienzo = (evt: LayoutChangeEvent) => {
    const ancho = Math.round(evt.nativeEvent.layout.width);
    const alto = Math.round(evt.nativeEvent.layout.height);
    if (ancho > 0 && alto > 0) {
      const siguiente = { ancho, alto };
      tamanoLienzoRef.current = siguiente;
      setTamanoLienzo((prev) =>
        prev.ancho === ancho && prev.alto === alto ? prev : siguiente,
      );
    }
  };

  // Resincronizar estado local al abrir el modal o cuando cambian las props iniciales (F4)
  useEffect(() => {
    if (visible) {
      setNoDisponible(mostrarOpcionNoDisponible ? responsableNoDisponibleInicial : false);
      setMotivo(motivoNoDisponibleInicial);
      trazoActivoRef.current = [];
      setTrazos([]);
      setErrorTrazo(null);
    }
  }, [
    visible,
    mostrarOpcionNoDisponible,
    responsableNoDisponibleInicial,
    motivoNoDisponibleInicial,
  ]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !noDisponibleRef.current,
        onMoveShouldSetPanResponder: () => !noDisponibleRef.current,
        onPanResponderGrant: (evt) => {
          if (noDisponibleRef.current) return;
          const { ancho, alto } = tamanoLienzoRef.current;
          const punto = limitarPunto(evt.nativeEvent.locationX, evt.nativeEvent.locationY, ancho, alto);
          trazoActivoRef.current = [punto];
          setErrorTrazo(null);
          setTrazos((prev) => [...prev, [punto]]);
        },
        onPanResponderMove: (evt) => {
          if (noDisponibleRef.current) return;
          const { ancho, alto } = tamanoLienzoRef.current;
          const punto = limitarPunto(evt.nativeEvent.locationX, evt.nativeEvent.locationY, ancho, alto);
          trazoActivoRef.current = [...trazoActivoRef.current, punto];
          setTrazos((prev) => {
            if (prev.length === 0) return [[punto]];
            const copia = prev.slice(0, -1);
            return [...copia, [...prev[prev.length - 1], punto]];
          });
        },
        onPanResponderRelease: () => {
          if (noDisponibleRef.current) return;
          trazoActivoRef.current = [];
        },
        onPanResponderTerminate: () => {
          trazoActivoRef.current = [];
        },
      }),
    [],
  );

  const segmentos = useMemo(() => construirSegmentos(trazos), [trazos]);
  const hayFirma = tieneTrazosValidos(trazos);

  const cerrarModal = () => {
    if (onCerrar) {
      onCerrar();
    } else if (onCancelar) {
      onCancelar();
    }
  };

  const handleLimpiar = () => {
    trazoActivoRef.current = [];
    setTrazos([]);
    setErrorTrazo(null);
  };

  const handleCancelar = () => {
    handleLimpiar();
    cerrarModal();
  };

  const handleToggleNoDisponible = () => {
    setErrorTrazo(null);
    setNoDisponible((prev) => !prev);
  };

  const handleConfirmar = async () => {
    if (mostrarOpcionNoDisponible && noDisponible) {
      await onGuardar?.({
        firmaBase64: null,
        responsableNoDisponible: true,
        motivoNoDisponible:
          motivo.trim() || 'Responsable del cliente no estuvo disponible durante la visita',
      });
      handleLimpiar();
      cerrarModal();
      return;
    }

    if (!hayFirma) {
      setErrorTrazo('Dibuje la firma del responsable en el recuadro antes de confirmar.');
      return;
    }

    try {
      const { ancho, alto } = tamanoLienzoRef.current;
      const firmaDataUri = generarPngFirmaBase64(trazos, ancho, alto);
      if (onGuardar) {
        await onGuardar({
          firmaBase64: firmaDataUri,
          responsableNoDisponible: false,
        });
        handleLimpiar();
        cerrarModal();
      } else if (onConfirmar) {
        handleLimpiar();
        onConfirmar(firmaDataUri);
      }
    } catch (err: unknown) {
      setErrorTrazo(
        err instanceof Error ? err.message : 'No se pudo procesar la firma capturada.',
      );
    }
  };

  const nombreMostrado = firmanteNombre ?? nombreContactoInicial ?? '';
  const cargoMostrado = firmanteCargo ?? cargoContactoInicial ?? '';

  const esAusencia = mostrarOpcionNoDisponible && noDisponible;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleCancelar}>
      <KeyboardAvoidingView style={styles.overlay} behavior="padding">
        <View style={styles.tarjeta} testID="modal-firma-pad">
          {/* El lienzo va fuera del ScrollView para que el desplazamiento no le robe los trazos. */}
          <ScrollView
            style={styles.scrollSuperior}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.titulo} accessibilityRole="header">
              {titulo}
            </Text>
            {nombreMostrado || cargoMostrado ? (
              <Text style={styles.subtitulo}>
                {[nombreMostrado, cargoMostrado].filter(Boolean).join(' · ')}
              </Text>
            ) : (
              <Text style={styles.subtituloSecundario}>Firma en pantalla, sin necesidad de conexión</Text>
            )}

            {mostrarOpcionNoDisponible ? (
              <TouchableOpacity
                testID="toggle-modal-responsable-no-disponible"
                style={[
                  styles.tarjetaNoDisponible,
                  noDisponible && styles.tarjetaNoDisponibleActiva,
                ]}
                onPress={handleToggleNoDisponible}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: noDisponible }}
                accessibilityLabel="El responsable del cliente no estuvo disponible"
              >
                <View style={styles.checkbox}>
                  <Text style={styles.checkboxTexto}>{noDisponible ? '✓' : ''}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.textoNoDisponible}>
                    El responsable del cliente no estuvo disponible
                  </Text>
                  <Text style={styles.subtextoNoDisponible}>
                    Marque esta opción si no hubo personal administrativo para firmar.
                  </Text>
                </View>
              </TouchableOpacity>
            ) : null}

            {esAusencia ? (
              <View style={styles.contenedorMotivo}>
                <Text style={styles.etiquetaMotivo}>Motivo por el que no estuvo disponible</Text>
                <TextInput
                  testID="input-modal-motivo-no-disponible"
                  style={styles.inputMotivo}
                  placeholder="Ej. Visita realizada fuera de horario administrativo..."
                  placeholderTextColor={TOKENS.placeholder}
                  value={motivo}
                  onChangeText={setMotivo}
                  multiline
                  accessibilityLabel="Motivo por el que no estuvo disponible"
                />
              </View>
            ) : null}
          </ScrollView>

          {!esAusencia ? (
            <View>
              <Text style={styles.instruccion}>
                Firme con el dedo dentro del recuadro blanco para registrar su conformidad:
              </Text>

              <View
                testID="lienzo-firma"
                style={[styles.lienzo, { height: altoLienzo }]}
                onLayout={handleLayoutLienzo}
                accessibilityLabel="Recuadro de firma"
                {...panResponder.panHandlers}
              >
                {segmentos.length === 0 ? (
                  <Text style={styles.placeholderLienzo}>Firme aquí</Text>
                ) : (
                  segmentos.map((seg) => (
                    <View
                      key={seg.key}
                      pointerEvents="none"
                      style={[
                        styles.segmentoTrazo,
                        {
                          left: seg.left,
                          top: seg.top,
                          width: seg.width,
                          transform: [{ rotate: `${seg.angleDeg}deg` }],
                        },
                      ]}
                    />
                  ))
                )}
              </View>
            </View>
          ) : null}

          {errorTrazo ? (
            <Text testID="error-firma-pad" style={styles.textoError}>
              {errorTrazo}
            </Text>
          ) : null}

          <View style={styles.acciones}>
            <View style={styles.filaSecundarios}>
              {!esAusencia ? (
                <TouchableOpacity
                  testID="boton-limpiar-trazo-firma"
                  onPress={handleLimpiar}
                  style={styles.botonSecundario}
                  accessibilityRole="button"
                  accessibilityLabel="Limpiar firma"
                >
                  <Text style={styles.textoSecundario}>Limpiar firma</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                testID="boton-cancelar-firma"
                onPress={handleCancelar}
                style={styles.botonSecundario}
                accessibilityRole="button"
                accessibilityLabel="Cancelar"
              >
                <Text style={styles.textoSecundario}>Cancelar</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              testID="boton-confirmar-firma"
              onPress={handleConfirmar}
              style={[styles.botonPrimario, !esAusencia && !hayFirma && styles.botonDeshabilitado]}
              accessibilityRole="button"
              accessibilityLabel={esAusencia ? 'Confirmar ausencia' : 'Guardar firma'}
              accessibilityState={{ disabled: !esAusencia && !hayFirma }}
            >
              <Text style={styles.textoPrimario}>
                {esAusencia ? 'Confirmar ausencia' : 'Guardar firma'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 17, 16, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  tarjeta: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '100%',
    backgroundColor: TOKENS.panel,
    borderRadius: TOKENS.radiusMd,
    padding: 16,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
  },
  scrollSuperior: {
    flexGrow: 0,
    flexShrink: 1,
  },
  titulo: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.ink,
    marginBottom: 4,
  },
  subtitulo: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.marca,
    marginBottom: 8,
  },
  subtituloSecundario: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    marginBottom: 8,
  },
  tarjetaNoDisponible: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: TOKENS.toque,
    backgroundColor: TOKENS.panelRaised,
    borderColor: TOKENS.rule,
    borderWidth: 1,
    borderRadius: TOKENS.radiusMd,
    padding: 10,
    marginBottom: 10,
  },
  tarjetaNoDisponibleActiva: {
    backgroundColor: TOKENS.naranjaInk,
    borderColor: TOKENS.naranja,
  },
  checkbox: {
    width: 28,
    height: 28,
    borderWidth: 2,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: TOKENS.panelRaised,
  },
  checkboxTexto: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('900'),
    color: TOKENS.naranja,
  },
  textoNoDisponible: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  subtextoNoDisponible: {
    fontSize: TOKENS.fs.nota,
    ...fuente('400'),
    color: TOKENS.inkFaint,
  },
  contenedorMotivo: {
    gap: 4,
    marginBottom: 6,
  },
  etiquetaMotivo: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.inkSoft,
  },
  inputMotivo: {
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusMd,
    padding: 10,
    fontSize: 16,
    ...fuente('400'),
    color: TOKENS.ink,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  instruccion: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    marginBottom: 10,
  },
  lienzo: {
    width: '100%',
    height: ALTO_LIENZO,
    backgroundColor: TOKENS.sobreColor,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radiusMd,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  placeholderLienzo: {
    fontSize: TOKENS.fs.destacado,
    color: TOKENS.inkFaint,
    ...fuente('600'),
  },
  segmentoTrazo: {
    position: 'absolute',
    height: 2.5,
    backgroundColor: TOKENS.ink,
    borderRadius: 2,
  },
  textoError: {
    fontSize: TOKENS.fs.etiqueta,
    ...fuente('700'),
    color: TOKENS.rojo,
    marginTop: 8,
  },
  acciones: {
    gap: 8,
    marginTop: 14,
  },
  filaSecundarios: {
    flexDirection: 'row',
    gap: 8,
  },
  botonSecundario: {
    flex: 1,
    minHeight: ALTO_BOTON,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 10,
  },
  textoSecundario: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    color: TOKENS.ink,
  },
  botonPrimario: {
    minHeight: ALTO_BOTON,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: TOKENS.marca,
    borderRadius: TOKENS.radius,
    paddingHorizontal: 12,
  },
  botonDeshabilitado: {
    opacity: 0.55,
  },
  textoPrimario: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('800'),
    color: TOKENS.marcaInk,
  },
});
