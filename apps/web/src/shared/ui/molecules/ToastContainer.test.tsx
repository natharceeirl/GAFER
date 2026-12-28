import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast, useToasts } from '../../lib/toast';
import { ToastContainer } from './ToastContainer';

describe('ToastContainer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    useToasts.setState({ toasts: [] });
    vi.useRealTimers();
  });

  it('anuncia los tres tipos y permite cerrar un aviso sin cerrar los demás', () => {
    render(<ToastContainer />);
    act(() => {
      toast.exito('Cambios guardados');
      toast.error('No se pudo enviar');
      toast.info('Actualización disponible');
    });

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo enviar');
    expect(screen.getAllByRole('status').map((nodo) => nodo.textContent)).toEqual([
      'Cambios guardados',
      'Actualización disponible',
    ]);

    const cerrarError = screen.getAllByRole('button', { name: 'Cerrar notificación' })[1]!;
    fireEvent.click(cerrarError);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getAllByRole('status')).toHaveLength(2);
  });

  it('retira cada aviso tras 4500 ms desde su publicación', () => {
    render(<ToastContainer />);
    act(() => toast.info('Primer aviso'));
    act(() => { vi.advanceTimersByTime(4000); });
    act(() => toast.info('Segundo aviso'));
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByText('Primer aviso')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Segundo aviso');

    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('limpia los temporizadores al desmontar', () => {
    const { unmount } = render(<ToastContainer />);
    act(() => toast.info('Pendiente'));
    expect(vi.getTimerCount()).toBe(1);
    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
