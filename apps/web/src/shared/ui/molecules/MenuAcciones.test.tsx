import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MenuAcciones } from './MenuAcciones';

const elegir = vi.fn();

function montar() {
  render(
    <>
      <MenuAcciones
        etiqueta="Más acciones del servicio DRT"
        acciones={[
          { id: 'a', etiqueta: 'Marcar ejecutado', onElegir: () => elegir('a') },
          { id: 'b', etiqueta: 'Cancelar', disabled: true, onElegir: () => elegir('b') },
          { id: 'c', etiqueta: 'Desactivar', onElegir: () => elegir('c') },
        ]}
      />
      <p>Fuera</p>
    </>,
  );
  return screen.getByRole('button', { name: 'Más acciones del servicio DRT' });
}
const opcion = (name: string) => screen.getByRole('menuitem', { name });

describe('MenuAcciones', () => {
  afterEach(() => {
    cleanup();
    elegir.mockReset();
  });

  it('abre con el foco en la primera opción y se recorre con flechas, Inicio y Fin', () => {
    const boton = montar();
    expect(boton).toHaveAttribute('aria-haspopup', 'menu');
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(boton);
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    expect(opcion('Marcar ejecutado')).toHaveFocus();
    fireEvent.keyDown(opcion('Marcar ejecutado'), { key: 'ArrowUp' });
    expect(opcion('Desactivar')).toHaveFocus();
    fireEvent.keyDown(opcion('Desactivar'), { key: 'ArrowDown' });
    expect(opcion('Marcar ejecutado')).toHaveFocus();
    fireEvent.keyDown(opcion('Marcar ejecutado'), { key: 'End' });
    expect(opcion('Desactivar')).toHaveFocus();
    fireEvent.keyDown(opcion('Desactivar'), { key: 'Home' });
    expect(opcion('Marcar ejecutado')).toHaveFocus();
  });

  it('elegir cierra, devuelve el foco al botón y ejecuta la acción; una deshabilitada no hace nada', () => {
    const boton = montar();
    fireEvent.click(boton);
    fireEvent.click(opcion('Cancelar'));
    expect(elegir).not.toHaveBeenCalled();
    expect(opcion('Cancelar')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(opcion('Desactivar'));
    expect(elegir.mock.calls).toEqual([['c']]);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(boton).toHaveFocus();
  });

  it('se cierra con Escape (devuelve el foco), al tocar fuera y al desplazar la página', () => {
    const boton = montar();
    fireEvent.click(boton);
    fireEvent.keyDown(opcion('Marcar ejecutado'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(boton).toHaveFocus();

    fireEvent.click(boton);
    fireEvent.pointerDown(screen.getByText('Fuera'));
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(boton);
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(elegir).not.toHaveBeenCalled();
  });
});
