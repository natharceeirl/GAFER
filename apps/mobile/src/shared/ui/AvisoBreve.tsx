import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { create } from 'zustand';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';

/**
 * Aviso breve común de la app (0.6): informa sin interrumpir. El modal (`Alert`) queda solo para confirmar acciones
 * destructivas (descartar, cerrar sesión, borrar). Un aviso nuevo reemplaza al anterior.
 */
export type TipoAviso = 'exito' | 'info' | 'error';

export interface AvisoBreveDatos {
  id: number;
  mensaje: string;
  tipo: TipoAviso;
  accion?: { texto: string; onPress: () => void };
}

export const DURACION_AVISO_MS = 4500;
/** Los errores y los avisos con acción quedan un poco más, para leerlos y decidir. */
export const DURACION_AVISO_LARGO_MS = 7000;

interface EstadoAvisoBreve {
  aviso: AvisoBreveDatos | null;
  mostrar: (mensaje: string, opciones?: { tipo?: TipoAviso; accion?: AvisoBreveDatos['accion'] }) => void;
  cerrar: () => void;
}

let temporizador: ReturnType<typeof setTimeout> | undefined;
let siguienteId = 1;

export const useAvisoBreve = create<EstadoAvisoBreve>((set, get) => ({
  aviso: null,
  mostrar: (mensaje, opciones) => {
    const aviso: AvisoBreveDatos = {
      id: siguienteId++,
      mensaje,
      tipo: opciones?.tipo ?? 'info',
      ...(opciones?.accion ? { accion: opciones.accion } : {}),
    };
    clearTimeout(temporizador);
    set({ aviso });
    const duracion = aviso.tipo === 'error' || aviso.accion ? DURACION_AVISO_LARGO_MS : DURACION_AVISO_MS;
    temporizador = setTimeout(() => {
      if (get().aviso?.id === aviso.id) set({ aviso: null });
    }, duracion);
  },
  cerrar: () => {
    clearTimeout(temporizador);
    set({ aviso: null });
  },
}));

/** Muestra un aviso breve desde cualquier parte de la app. */
export function avisar(mensaje: string, opciones?: { tipo?: TipoAviso; accion?: AvisoBreveDatos['accion'] }): void {
  useAvisoBreve.getState().mostrar(mensaje, opciones);
}

/** Se monta una vez en la raíz (y dentro de los modales que lo necesiten): muestra el aviso abajo, sobre el contenido. */
export const AvisoBreveHost: React.FC = () => {
  const aviso = useAvisoBreve((s) => s.aviso);
  const cerrar = useAvisoBreve((s) => s.cerrar);
  if (!aviso) return null;
  const estiloTipo = aviso.tipo === 'error' ? styles.error : aviso.tipo === 'exito' ? styles.exito : styles.info;
  return (
    <View testID="aviso-breve" pointerEvents="box-none" accessibilityLiveRegion="polite" style={styles.capa}>
      <View accessibilityRole="alert" style={[styles.aviso, estiloTipo]}>
        <Text style={styles.texto}>{aviso.mensaje}</Text>
        {aviso.accion ? (
          <TouchableOpacity
            testID="aviso-breve-accion"
            accessibilityRole="button"
            style={[styles.boton, styles.botonAccion]}
            onPress={() => {
              cerrar();
              aviso.accion?.onPress();
            }}
          >
            <Text style={styles.textoAccion}>{aviso.accion.texto}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          testID="aviso-breve-cerrar"
          accessibilityRole="button"
          accessibilityLabel="Cerrar aviso"
          style={[styles.boton]}
          onPress={cerrar}
        >
          <Text style={styles.textoCerrar}>×</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  capa: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 24,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: 560,
    width: '100%',
    paddingLeft: 14,
    paddingVertical: 4,
    borderRadius: TOKENS.radius,
    borderLeftWidth: 5,
    backgroundColor: TOKENS.ink,
  },
  info: { borderLeftColor: TOKENS.info },
  exito: { borderLeftColor: TOKENS.marca },
  error: { borderLeftColor: TOKENS.rojo },
  texto: { flex: 1, color: TOKENS.panel, fontSize: TOKENS.fs.cuerpo, ...fuente('500'), paddingVertical: 8 },
  boton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  botonAccion: { paddingHorizontal: 10 },
  textoAccion: { color: TOKENS.marcaInkSoft, fontSize: TOKENS.fs.cuerpo, ...fuente('700') },
  textoCerrar: { color: TOKENS.panel, fontSize: 22, ...fuente('700') },
});
