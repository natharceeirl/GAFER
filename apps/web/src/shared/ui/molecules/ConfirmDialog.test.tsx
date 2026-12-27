import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';

function preparar(props: Partial<ConfirmDialogProps> = {}) {
  const onConfirmar = vi.fn();
  const onCancelar = vi.fn();
  const vista = render(
    <ConfirmDialog
      abierto
      titulo="Desactivar opción"
      mensaje="La opción dejará de aparecer en el catálogo."
      onConfirmar={onConfirmar}
      onCancelar={onCancelar}
      {...props}
    />,
  );
  return { ...vista, onConfirmar, onCancelar };
}

describe('ConfirmDialog', () => {
  it('no renderiza el diálogo cuando está cerrado', () => {
    const { container } = preparar({ abierto: false });

    expect(container).toBeEmptyDOMElement();
  });

  it('muestra el título, el mensaje y las acciones, con foco en Cancelar', () => {
    preparar();

    const dialogo = screen.getByRole('dialog', { name: 'Desactivar opción' });
    expect(dialogo).toHaveAttribute('open');
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(dialogo).toHaveAccessibleDescription('La opción dejará de aparecer en el catálogo.');
    expect(screen.getByRole('heading', { name: 'Desactivar opción' })).toBeVisible();
    expect(screen.getByText('La opción dejará de aparecer en el catálogo.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
  });

  it('confirma al pulsar el botón con la etiqueta indicada', () => {
    const { onConfirmar, onCancelar } = preparar({ etiquetaConfirmar: 'Desactivar', variante: 'peligro' });

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));

    expect(onConfirmar).toHaveBeenCalledOnce();
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it('cancela al pulsar el botón con la etiqueta indicada', () => {
    const { onConfirmar, onCancelar } = preparar({ etiquetaCancelar: 'Volver' });

    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));

    expect(onCancelar).toHaveBeenCalledOnce();
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('cancela con la tecla Escape', () => {
    const { onCancelar } = preparar();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancelar' }), { key: 'Escape' });

    expect(onCancelar).toHaveBeenCalledOnce();
  });

  it('cancela con el evento nativo cancel', () => {
    const { onCancelar } = preparar();
    const evento = new Event('cancel', { cancelable: true });

    fireEvent(screen.getByRole('dialog'), evento);

    expect(evento.defaultPrevented).toBe(true);
    expect(onCancelar).toHaveBeenCalledOnce();
  });

  it('cancela al pulsar el fondo fuera del panel', () => {
    const { onCancelar } = preparar();

    fireEvent.click(screen.getByRole('heading', { name: 'Desactivar opción' }));
    expect(onCancelar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('dialog'));
    expect(onCancelar).toHaveBeenCalledOnce();
  });

  it('deshabilita las acciones e impide cerrar mientras está cargando', () => {
    const { onConfirmar, onCancelar } = preparar({ cargando: true });
    const dialogo = screen.getByRole('dialog');
    const confirmar = screen.getByRole('button', { name: 'Confirmar' });
    const cancelar = screen.getByRole('button', { name: 'Cancelar' });

    expect(dialogo).toHaveAttribute('aria-busy', 'true');
    expect(confirmar).toBeDisabled();
    expect(cancelar).toBeDisabled();

    fireEvent.click(confirmar);
    fireEvent.click(cancelar);
    fireEvent.click(dialogo);
    fireEvent.keyDown(dialogo, { key: 'Escape' });
    const evento = new Event('cancel', { cancelable: true });
    fireEvent(dialogo, evento);

    expect(evento.defaultPrevented).toBe(true);
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it('devuelve el foco al disparador al cerrarse', () => {
    const { getByRole } = render(<button type="button">Abrir</button>);
    const disparador = getByRole('button', { name: 'Abrir' });
    disparador.focus();
    const { unmount } = preparar();

    unmount();

    expect(disparador).toHaveFocus();
  });
});
