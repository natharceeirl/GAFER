import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { StatusBadge, type TonoStatusBadge } from '../../../../shared/ui';
import { textoEstadoPaso, type EstadoPaso, type ResumenPaso } from './tipos';

export { textoEstadoPaso, type EstadoPaso, type ResumenPaso };

export interface ProgresoPasosProps {
  pasoActual: number;
  pasos: readonly ResumenPaso[];
  /** Tras intentar finalizar, los pasos con datos pendientes se marcan en rojo. */
  intentoFinalizar: boolean;
  listaAbierta: boolean;
  /** Título del modal con la lista de pasos. */
  tituloLista?: string;
  /** Acción secundaria opcional al pie de la lista de pasos (p. ej. abrir planilla DRT). */
  accionSecundaria?: React.ReactNode;
  onAbrirLista: () => void;
  onCerrarLista: () => void;
  onIrAlPaso: (numero: number) => void;
}

const TONO_ESTADO: Record<EstadoPaso, TonoStatusBadge> = {
  completo: 'ok',
  faltan: 'error',
  sinRevisar: 'neutro',
};

function colorSegmento(paso: ResumenPaso, actual: boolean, intentoFinalizar: boolean) {
  if (actual) return estilosSegmento.actual;
  if (paso.estado === 'completo') return estilosSegmento.completo;
  if (paso.estado === 'faltan' && intentoFinalizar) return estilosSegmento.error;
  return estilosSegmento.pendiente;
}

/**
 * Franja de progreso por pasos: "Paso N de M · Título" y un segmento por paso. Al tocarla se abre la lista
 * de pasos para saltar a cualquiera en cualquier orden.
 */
export const ProgresoPasos: React.FC<ProgresoPasosProps> = ({
  pasoActual,
  pasos,
  intentoFinalizar,
  listaAbierta,
  tituloLista = 'Pasos del formulario',
  accionSecundaria,
  onAbrirLista,
  onCerrarLista,
  onIrAlPaso,
}) => {
  const totalPasos = pasos.length;
  const tituloActual = pasos.find((p) => p.numero === pasoActual)?.titulo ?? '';

  return (
    <View>
      <Pressable
        testID="progreso-pasos"
        onPress={onAbrirLista}
        style={({ pressed }) => [styles.franja, pressed ? styles.franjaPresionada : null]}
        accessibilityRole="button"
        accessibilityLabel={`Paso ${pasoActual} de ${totalPasos}, ${tituloActual}. Abrir la lista de pasos`}
      >
        <View style={styles.franjaTextos}>
          <Text testID="progreso-pasos-texto" style={styles.franjaTexto} numberOfLines={1}>
            {`Paso ${pasoActual} de ${totalPasos} · ${tituloActual}`}
          </Text>
          <Text style={styles.franjaAccion}>Ver pasos</Text>
        </View>
        <View style={styles.segmentos}>
          {pasos.map((p) => {
            const actual = p.numero === pasoActual;
            return (
              <View
                key={p.numero}
                testID={`segmento-paso-${p.numero}`}
                style={[styles.segmento, actual ? styles.segmentoActual : null, colorSegmento(p, actual, intentoFinalizar)]}
              />
            );
          })}
        </View>
      </Pressable>

      <Modal visible={listaAbierta} transparent animationType="fade" onRequestClose={onCerrarLista}>
        <View style={styles.fondoModal}>
          <View testID="lista-pasos" style={styles.hoja}>
            <Text style={styles.hojaTitulo} accessibilityRole="header">
              {tituloLista}
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              {pasos.map((p) => {
                const actual = p.numero === pasoActual;
                return (
                  <Pressable
                    key={p.numero}
                    testID={`paso-fila-${p.numero}`}
                    onPress={() => onIrAlPaso(p.numero)}
                    style={({ pressed }) => [
                      styles.fila,
                      actual ? styles.filaActual : null,
                      pressed ? styles.filaPresionada : null,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Paso ${p.numero}, ${p.titulo}, ${p.texto}`}
                    accessibilityState={{ selected: actual }}
                  >
                    <Text style={styles.filaNumero}>{p.numero}</Text>
                    <Text style={styles.filaTitulo} numberOfLines={2}>
                      {p.titulo}
                    </Text>
                    <StatusBadge tono={TONO_ESTADO[p.estado]} texto={p.texto} />
                  </Pressable>
                );
              })}
            </ScrollView>
            {accionSecundaria ? <View style={styles.accionSecundaria}>{accionSecundaria}</View> : null}
            <Pressable
              testID="boton-cerrar-lista-pasos"
              onPress={onCerrarLista}
              style={({ pressed }) => [styles.cerrar, pressed ? styles.filaPresionada : null]}
              accessibilityRole="button"
              accessibilityLabel="Cerrar la lista de pasos"
            >
              <Text style={styles.cerrarTexto}>Cerrar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const estilosSegmento = StyleSheet.create({
  actual: { backgroundColor: TOKENS.marca },
  completo: { backgroundColor: TOKENS.verde },
  error: { backgroundColor: TOKENS.rojo },
  pendiente: { backgroundColor: TOKENS.ruleStrong },
});

const styles = StyleSheet.create({
  franja: {
    minHeight: TOKENS.toque,
    paddingHorizontal: TOKENS.esp.lg,
    paddingVertical: TOKENS.esp.sm,
    backgroundColor: TOKENS.panelRaised,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.ruleStrong,
    gap: TOKENS.esp.sm,
  },
  franjaPresionada: { backgroundColor: TOKENS.panel },
  franjaTextos: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: TOKENS.esp.sm,
  },
  franjaTexto: {
    ...fuente('700'),
    flex: 1,
    fontSize: TOKENS.fs.destacado,
    color: TOKENS.ink,
  },
  franjaAccion: {
    ...fuente('700'),
    fontSize: TOKENS.fs.etiqueta,
    color: TOKENS.marca,
  },
  segmentos: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 10,
  },
  segmento: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  segmentoActual: { height: 10 },
  fondoModal: {
    flex: 1,
    justifyContent: 'center',
    padding: TOKENS.esp.lg,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  hoja: {
    maxHeight: '90%',
    backgroundColor: TOKENS.panelRaised,
    borderRadius: TOKENS.radius,
    borderWidth: 1,
    borderColor: TOKENS.ruleStrong,
    padding: TOKENS.esp.md,
  },
  hojaTitulo: {
    ...fuente('700'),
    fontSize: TOKENS.fs.destacado,
    color: TOKENS.ink,
    marginBottom: TOKENS.esp.sm,
  },
  fila: {
    minHeight: TOKENS.toquePrincipal,
    flexDirection: 'row',
    alignItems: 'center',
    gap: TOKENS.esp.md,
    paddingHorizontal: TOKENS.esp.sm,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.rule,
  },
  filaActual: { backgroundColor: TOKENS.panel },
  filaPresionada: { backgroundColor: TOKENS.bg },
  filaNumero: {
    ...fuente('700'),
    width: 20,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.inkSoft,
  },
  filaTitulo: {
    ...fuente('700'),
    flex: 1,
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
  accionSecundaria: {
    marginTop: TOKENS.esp.sm,
  },
  cerrar: {
    minHeight: TOKENS.toque,
    marginTop: TOKENS.esp.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
  },
  cerrarTexto: {
    ...fuente('700'),
    fontSize: TOKENS.fs.cuerpo,
    color: TOKENS.ink,
  },
});
