import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ListaLateral } from './ListaLateral';

const opciones = [
  { id: 'giros', titulo: 'Giros de negocio', cantidad: 12 },
  { id: 'distritos', titulo: 'Distritos', cantidad: 3 },
];

describe('ListaLateral', () => {
  afterEach(cleanup);

  it('muestra el nombre y la cantidad de cada lista, marca la actual y avisa al elegir otra', () => {
    const onElegir = vi.fn();
    render(
      <ListaLateral etiqueta="Catálogos" etiquetaSelector="Catálogo" opciones={opciones} activa="giros" onElegir={onElegir}>
        contenido
      </ListaLateral>,
    );
    const nav = within(screen.getByRole('navigation', { name: 'Catálogos' }));
    expect(nav.getAllByRole('button').map((b) => b.textContent)).toEqual(['Giros de negocio12', 'Distritos3']);
    expect(nav.getByRole('button', { current: true })).toHaveTextContent('Giros de negocio');
    fireEvent.click(nav.getByRole('button', { name: /Distritos/ }));
    expect(onElegir).toHaveBeenLastCalledWith('distritos');
  });

  it('ofrece las mismas listas en un selector para pantallas angostas', () => {
    const onElegir = vi.fn();
    render(
      <ListaLateral etiqueta="Catálogos" etiquetaSelector="Catálogo" opciones={opciones} activa="giros" onElegir={onElegir}>
        contenido
      </ListaLateral>,
    );
    const selector = screen.getByRole('combobox', { name: 'Catálogo' });
    expect(selector).toHaveValue('giros');
    expect(within(selector).getAllByRole('option').map((o) => o.textContent)).toEqual(['Giros de negocio (12)', 'Distritos (3)']);
    fireEvent.change(selector, { target: { value: 'distritos' } });
    expect(onElegir).toHaveBeenCalledWith('distritos');
  });
});
