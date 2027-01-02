import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TOKENS } from '../../../../shared/theme/tokens';
import { fuente } from '../../../../shared/theme/tipografia';
import { StatusBadge, usePantallaBaja } from '../../../../shared/ui';
import { estadoAvancePaso } from '../../model/formulario-campo';
import { BarraPasos } from './BarraPasos';
import { ETIQUETA_AVANCE, textoEstadoPaso, type EstadoPaso, type ResumenPaso } from './tipos';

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

/**
 * Encabezado de progreso con acceso a la lista detallada y una barra de navegación directa: una debajo de otra o, en un
 * celular girado, en la misma fila.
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
  const baja = usePantallaBaja();
  const totalPasos = pasos.length;
  const tituloActual = pasos.find((p) => p.numero === pasoActual)?.titulo ?? '';

  return (
    <View testID="progreso-encabezado" style={[styles.progreso, baja ? styles.progresoBajo : null]}>
      <Pressable
        testID="progreso-pasos"
        onPress={onAbrirLista}
        style={({ pressed }) => [styles.franja, baja ? styles.franjaBaja : null, pressed ? styles.franjaPresionada : null]}
        accessibilityRole="button"
        accessibilityLabel={`Paso ${pasoActual} de ${totalPasos}, ${tituloActual}. Ver pasos`}
        accessibilityState={{ expanded: listaAbierta }}
      >
        <View style={styles.franjaTextos}>
          <Text testID="progreso-pasos-texto" style={styles.franjaTexto} numberOfLines={baja ? 1 : 2}>
            {`Paso ${pasoActual} de ${totalPasos} · ${tituloActual}`}
          </Text>
          <Text style={styles.franjaAccion}>Ver pasos</Text>
        </View>
      </Pressable>
      <BarraPasos
        pasoActual={pasoActual}
        pasos={pasos}
        intentoFinalizar={intentoFinalizar}
        onIrAlPaso={onIrAlPaso}
      />

      <Modal visible={listaAbierta} transparent animationType="fade" onRequestClose={onCerrarLista}>
        <View style={styles.fondoModal}>
          <View testID="lista-pasos" style={styles.hoja}>
            <Text style={styles.hojaTitulo} accessibilityRole="header">
              {tituloLista}
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              {pasos.map((p) => {
                const actual = p.numero === pasoActual;
                const estado = estadoAvancePaso(p);
                const etiqueta = ETIQUETA_AVANCE[estado];
                const texto = estado === 'pendiente' ? p.texto : etiqueta.texto;
                const descripcion = estado === 'pendiente' ? `${etiqueta.texto}, ${texto}` : texto;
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
                    accessibilityLabel={`Paso ${p.numero}, ${p.titulo}, ${descripcion}`}
                    accessibilityState={{ selected: actual }}
                  >
                    <Text style={styles.filaNumero}>{p.numero}</Text>
                    <Text style={styles.filaTitulo} numberOfLines={2}>
                      {p.titulo}
                    </Text>
                    <StatusBadge tono={p.estado === 'faltan' ? 'error' : etiqueta.tono} texto={texto} />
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

const styles = StyleSheet.create({
  progreso: {
    backgroundColor: TOKENS.panelRaised,
    borderBottomWidth: 1,
    borderBottomColor: TOKENS.ruleStrong,
  },
  franja: {
    minHeight: TOKENS.toque,
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.lg,
    paddingVertical: TOKENS.esp.sm,
  },
  progresoBajo: { flexDirection: 'row', alignItems: 'center' },
  franjaBaja: { flex: 1, paddingVertical: 0 },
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
