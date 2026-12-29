import React, { useEffect } from 'react';
import { Alert, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { create } from 'zustand';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';

export interface BotonDialogo {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface DialogoDatos {
  id: number;
  titulo: string;
  mensaje?: string;
  botones: BotonDialogo[];
}

interface EstadoDialogoConfirmacion {
  dialogo: DialogoDatos | null;
  hostMontado: boolean;
  registrarHost: (montado: boolean) => void;
  mostrar: (titulo: string, mensaje?: string, botones?: BotonDialogo[]) => void;
  cerrar: () => void;
}

let siguienteId = 1;
let hostsActivos = 0;

export const useDialogoConfirmacion = create<EstadoDialogoConfirmacion>((set) => ({
  dialogo: null,
  hostMontado: false,
  registrarHost: (montado) => {
    hostsActivos = Math.max(0, hostsActivos + (montado ? 1 : -1));
    set({ hostMontado: hostsActivos > 0 });
  },
  mostrar: (titulo, mensaje, botones) => {
    const lista: BotonDialogo[] =
      botones && botones.length > 0 ? botones : [{ text: 'Aceptar', style: 'default' }];
    set({
      dialogo: {
        id: siguienteId++,
        titulo,
        ...(mensaje ? { mensaje } : {}),
        botones: lista,
      },
    });
  },
  cerrar: () => set({ dialogo: null }),
}));

/**
 * Muestra un diálogo modal con el estilo de la app cuando <DialogoHost /> está montado.
 * En pruebas unitarias aisladas (sin App raíz), delega en Alert.alert para mantener compatibilidad.
 */
export function mostrarDialogo(titulo: string, mensaje?: string, botones?: BotonDialogo[]): void {
  const estado = useDialogoConfirmacion.getState();
  if (estado.hostMontado) {
    estado.mostrar(titulo, mensaje, botones);
    return;
  }
  Alert.alert(titulo, mensaje, botones);
}

/** Se monta una vez en la raíz de la app para mostrar confirmaciones con tokens GAFER. */
export const DialogoHost: React.FC = () => {
  const dialogo = useDialogoConfirmacion((s) => s.dialogo);
  const registrarHost = useDialogoConfirmacion((s) => s.registrarHost);
  const cerrar = useDialogoConfirmacion((s) => s.cerrar);

  useEffect(() => {
    registrarHost(true);
    return () => registrarHost(false);
  }, [registrarHost]);

  if (!dialogo) return null;

  const tieneDestructivo = dialogo.botones.some((b) => b.style === 'destructive');
  const enFila =
    dialogo.botones.length === 2 &&
    dialogo.botones.every((b) => (b.text ?? '').length <= 16);

  const cerrarConCancel = () => {
    const cancelar = dialogo.botones.find((b) => b.style === 'cancel');
    cerrar();
    cancelar?.onPress?.();
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={cerrarConCancel}
    >
      <View style={styles.respaldo}>
        <View
          testID="dialogo-confirmacion"
          accessibilityViewIsModal
          style={[styles.tarjeta, tieneDestructivo ? styles.bordeDestructivo : styles.bordeMarca]}
        >
          <Text testID="dialogo-titulo" accessibilityRole="header" style={styles.titulo}>
            {dialogo.titulo}
          </Text>
          {dialogo.mensaje ? (
            <Text testID="dialogo-mensaje" style={styles.mensaje}>
              {dialogo.mensaje}
            </Text>
          ) : null}

          <View style={[styles.acciones, enFila ? styles.accionesFila : styles.accionesColumna]}>
            {dialogo.botones.map((boton, indice) => {
              const esCancelar = boton.style === 'cancel';
              const esDestructivo = boton.style === 'destructive';
              const estiloBoton = esCancelar
                ? styles.botonCancelar
                : esDestructivo
                  ? styles.botonDestructivo
                  : styles.botonPrincipal;
              const estiloTexto = esCancelar
                ? styles.textoCancelar
                : esDestructivo
                  ? styles.textoDestructivo
                  : styles.textoPrincipal;

              return (
                <TouchableOpacity
                  key={`${dialogo.id}-${indice}`}
                  testID={`dialogo-boton-${indice}`}
                  accessibilityRole="button"
                  style={[styles.botonBase, enFila && styles.botonFlex, estiloBoton]}
                  onPress={() => {
                    cerrar();
                    boton.onPress?.();
                  }}
                >
                  <Text style={[styles.textoBoton, estiloTexto]}>
                    {boton.text ?? 'Aceptar'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  respaldo: {
    flex: 1,
    backgroundColor: 'rgba(15, 17, 16, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: TOKENS.esp.lg,
  },
  tarjeta: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: TOKENS.panelRaised,
    borderWidth: 1.5,
    borderColor: TOKENS.ruleStrong,
    borderTopWidth: 4,
    borderRadius: TOKENS.radiusMd,
    padding: TOKENS.esp.lg,
    gap: TOKENS.esp.md,
  },
  bordeMarca: {
    borderTopColor: TOKENS.marca,
  },
  bordeDestructivo: {
    borderTopColor: TOKENS.rojo,
  },
  titulo: {
    fontSize: TOKENS.fs.destacado,
    ...fuente('800'),
    color: TOKENS.ink,
  },
  mensaje: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('400'),
    color: TOKENS.inkSoft,
    lineHeight: 22,
  },
  acciones: {
    marginTop: TOKENS.esp.xs,
    gap: TOKENS.esp.sm,
  },
  accionesFila: {
    flexDirection: 'row',
  },
  accionesColumna: {
    flexDirection: 'column',
  },
  botonBase: {
    minHeight: TOKENS.toque,
    borderRadius: TOKENS.radius,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: TOKENS.esp.md,
    paddingVertical: TOKENS.esp.sm,
  },
  botonFlex: {
    flex: 1,
  },
  botonCancelar: {
    backgroundColor: TOKENS.panel,
    borderColor: TOKENS.ruleStrong,
  },
  botonPrincipal: {
    backgroundColor: TOKENS.marca,
    borderColor: TOKENS.marcaBorde,
  },
  botonDestructivo: {
    backgroundColor: TOKENS.rojo,
    borderColor: TOKENS.rojoBorde,
  },
  textoBoton: {
    fontSize: TOKENS.fs.cuerpo,
    ...fuente('700'),
    textAlign: 'center',
  },
  textoCancelar: {
    color: TOKENS.ink,
  },
  textoPrincipal: {
    color: TOKENS.marcaInk,
  },
  textoDestructivo: {
    color: TOKENS.sobreColor,
  },
});
