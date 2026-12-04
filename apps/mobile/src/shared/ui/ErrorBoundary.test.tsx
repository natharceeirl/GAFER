import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const rnTools = await vi.hoisted(async () => {
  const { createReactNativeMock } = await import('../../test-utils/rn-test-harness');
  return createReactNativeMock();
});
vi.mock('react-native', () => rnTools.rnMock);

import { ALTO_BOTON_RECUPERACION, ErrorBoundary, MENSAJE_RECUPERACION } from './ErrorBoundary';
import { limpiarEventosLog, obtenerEventosLog } from '../log';

type Nodo = { props?: Record<string, unknown>; key?: unknown };

/** Instancia el boundary sin montarlo y aplica setState a mano (no hay renderer de React en estas pruebas). */
function crear(props: Partial<React.ComponentProps<typeof ErrorBoundary>> = {}) {
  const b = new ErrorBoundary({ children: React.createElement('hijo'), ...props });
  b.setState = ((u: unknown, cb?: () => void) => {
    const parcial = typeof u === 'function' ? (u as (s: typeof b.state) => object)(b.state) : (u as object);
    b.state = { ...b.state, ...parcial };
    cb?.();
  }) as typeof b.setState;
  return b;
}

function buscar(nodo: unknown, testID: string): Nodo | null {
  if (!nodo || typeof nodo !== 'object') return null;
  const n = nodo as Nodo;
  if (n.props?.testID === testID) return n;
  const hijos = n.props?.children;
  for (const h of Array.isArray(hijos) ? hijos : [hijos]) {
    const r = buscar(h, testID);
    if (r) return r;
  }
  return null;
}

function textos(nodo: unknown): string {
  if (typeof nodo === 'string') return nodo;
  if (!nodo || typeof nodo !== 'object') return '';
  const hijos = (nodo as Nodo).props?.children;
  return (Array.isArray(hijos) ? hijos : [hijos]).map(textos).join('');
}

afterEach(() => limpiarEventosLog());

describe('ErrorBoundary', () => {
  it('sin error pinta los hijos tal cual', () => {
    const hijo = React.createElement('hijo');
    const b = crear({ children: hijo });
    const out = b.render() as React.ReactElement<{ children: unknown }>;
    expect(out.props.children).toBe(hijo);
    expect(buscar(out, 'error-boundary')).toBeNull();
  });

  it('un error de render muestra la pantalla de recuperación en español con botones de al menos 56 dp', () => {
    const b = crear();
    b.state = { ...b.state, ...ErrorBoundary.getDerivedStateFromError(new Error('boom')) };
    const out = b.render();
    expect(buscar(out, 'error-boundary')).not.toBeNull();
    expect(textos(out)).toContain(MENSAJE_RECUPERACION);
    expect(textos(buscar(out, 'error-boundary-reintentar'))).toBe('Volver a intentar');
    expect(textos(buscar(out, 'error-boundary-inicio'))).toBe('Ir al inicio');
    expect(ALTO_BOTON_RECUPERACION).toBeGreaterThanOrEqual(56);
  });

  it('registra el error en el logger con el nombre de la pantalla', () => {
    const b = crear({ nombre: 'Formulario de campo' });
    b.componentDidCatch(new Error('boom'), { componentStack: '\n at X' });
    const [evento] = obtenerEventosLog();
    expect(evento.nivel).toBe('error');
    expect(evento.mensaje).toContain('Formulario de campo');
  });

  it('Volver a intentar limpia el error y cambia la clave para montar los hijos de nuevo', () => {
    const b = crear();
    const claveAntes = (b.render() as React.ReactElement).key;
    b.state = { ...b.state, ...ErrorBoundary.getDerivedStateFromError(new Error('boom')) };
    const reintentar = buscar(b.render(), 'error-boundary-reintentar')!.props!.onPress as () => void;
    reintentar();
    expect(b.state.error).toBeNull();
    const out = b.render() as React.ReactElement;
    expect(buscar(out, 'error-boundary')).toBeNull();
    expect(out.key).not.toBe(claveAntes);
  });

  it('Ir al inicio usa onIrAlInicio si existe y, si no, vuelve a montar todo', () => {
    const onIrAlInicio = vi.fn();
    const conInicio = crear({ onIrAlInicio });
    conInicio.state = { ...conInicio.state, error: new Error('boom') };
    (buscar(conInicio.render(), 'error-boundary-inicio')!.props!.onPress as () => void)();
    expect(onIrAlInicio).toHaveBeenCalledTimes(1);

    const raiz = crear();
    raiz.state = { ...raiz.state, error: new Error('boom') };
    (buscar(raiz.render(), 'error-boundary-inicio')!.props!.onPress as () => void)();
    expect(raiz.state.error).toBeNull();
    expect(raiz.state.intento).toBe(1);
  });
});
