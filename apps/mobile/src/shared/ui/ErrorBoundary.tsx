import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TOKENS } from '../theme/tokens';
import { fuente } from '../theme/tipografia';
import { Icono, estiloFilaIcono } from './Icono';
import { log } from '../log';

/** Alto táctil de los botones de recuperación: cómodo con guantes (≥ 56 dp). */
export const ALTO_BOTON_RECUPERACION = 56;
export const MENSAJE_RECUPERACION = 'Algo falló en esta pantalla. Sus datos están guardados en el teléfono.';

interface Props {
  children: React.ReactNode;
  /** Qué pantalla protege (queda en el log de diagnóstico). */
  nombre?: string;
  /**
   * "Ir al inicio" (p. ej. cerrar el formulario y volver a la agenda). Si no se da, se vuelve a montar todo el
   * contenido desde cero (raíz de la app, que arranca en la agenda).
   * Los borradores viven en SQLite y en los stores: nada de esto los borra.
   */
  onIrAlInicio?: () => void;
}

interface Estado {
  error: Error | null;
  /** Cambia en cada reintento: la clave fuerza a React a montar de nuevo el contenido. */
  intento: number;
}

/**
 * Atrapa errores de render para no dejar la pantalla en blanco. Solo cambia lo que se pinta: no toca
 * SQLite, el outbox ni los stores, así que el trabajo del técnico sigue intacto.
 */
export class ErrorBoundary extends React.Component<Props, Estado> {
  state: Estado = { error: null, intento: 0 };

  static getDerivedStateFromError(error: unknown): Pick<Estado, 'error'> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: { componentStack?: string | null }): void {
    log.error(`Error de render${this.props.nombre ? ` en ${this.props.nombre}` : ''}:`, error, info?.componentStack ?? '');
  }

  reintentar = (): void => {
    this.setState((s) => ({ error: null, intento: s.intento + 1 }));
  };

  irAlInicio = (): void => {
    if (this.props.onIrAlInicio) this.props.onIrAlInicio();
    else this.reintentar();
  };

  render(): React.ReactNode {
    if (this.state.error === null) {
      return <React.Fragment key={this.state.intento}>{this.props.children}</React.Fragment>;
    }
    return (
      <View style={styles.contenedor} testID="error-boundary">
        <View style={styles.iconoAviso}>
          <Icono nombre="advertencia" tamano="lg" color={TOKENS.marcaInk} />
        </View>
        <Text style={styles.titulo} accessibilityRole="header">
          {MENSAJE_RECUPERACION}
        </Text>
        <TouchableOpacity
          testID="error-boundary-reintentar"
          style={[styles.boton, styles.botonPrimario]}
          onPress={this.reintentar}
          accessibilityRole="button"
          accessibilityLabel="Volver a intentar"
        >
          <View style={estiloFilaIcono}>
            <Icono nombre="reintentar" color={TOKENS.marcaBorde} />
            <Text style={styles.textoPrimario}>Volver a intentar</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          testID="error-boundary-inicio"
          style={[styles.boton, styles.botonSecundario]}
          onPress={this.irAlInicio}
          accessibilityRole="button"
          accessibilityLabel="Ir al inicio"
        >
          <View style={estiloFilaIcono}>
            <Icono nombre="inicio" color={TOKENS.marcaInk} />
            <Text style={styles.textoSecundario}>Ir al inicio</Text>
          </View>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    backgroundColor: TOKENS.marca,
    justifyContent: 'center',
    alignItems: 'stretch',
    padding: 24,
    gap: 16,
  },
  iconoAviso: { alignItems: 'center' },
  titulo: {
    fontSize: 22,
    ...fuente('800'),
    color: TOKENS.marcaInk,
    textAlign: 'center',
    marginBottom: 12,
  },
  boton: {
    minHeight: ALTO_BOTON_RECUPERACION,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: TOKENS.radiusSm,
    paddingHorizontal: 24,
    borderWidth: 2,
  },
  botonPrimario: { backgroundColor: TOKENS.marcaInk, borderColor: TOKENS.marcaInk },
  botonSecundario: { backgroundColor: 'transparent', borderColor: TOKENS.marcaInk },
  textoPrimario: { fontSize: 18, ...fuente('800'), color: TOKENS.marcaBorde },
  textoSecundario: { fontSize: 18, ...fuente('800'), color: TOKENS.marcaInk },
});
