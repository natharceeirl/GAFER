import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Combobox } from './Combobox';

const opciones = [
  { valor: 'lima', etiqueta: 'Lima', detalle: 'Región costera' },
  { valor: 'junin', etiqueta: 'Junín', detalle: 'Sierra central' },
  { valor: 'cusco', etiqueta: 'Cusco' },
];

function Selector() {
  const [valor, setValor] = useState('');
  return <Combobox opciones={opciones} valor={valor} onChange={setValor} ariaLabel="Región" mensajeVacio="Sin coincidencias" />;
}

describe('Combobox', () => {
  it('filtra por etiqueta o detalle, selecciona con clic y permite limpiar', () => {
    render(<Selector />);
    const campo = screen.getByRole('combobox', { name: 'Región' });

    fireEvent.change(campo, { target: { value: 'JUNIN' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /Junín/ })).toBeVisible();

    fireEvent.change(campo, { target: { value: 'REGION COSTERA' } });
    fireEvent.click(screen.getByRole('option', { name: /Lima/ }));
    expect(campo).toHaveValue('Lima');
    expect(campo).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar selección' }));
    expect(campo).toHaveValue('');
    expect(campo).toHaveFocus();
    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: /Lima/ })).toHaveAttribute('aria-selected', 'false');
  });

  it('navega con las flechas, selecciona con Enter y cancela la consulta con Escape', () => {
    render(<Selector />);
    const campo = screen.getByRole('combobox');
    fireEvent.keyDown(campo, { key: 'ArrowDown' });
    expect(campo).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
    expect(campo).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: /Lima/ }).id);
    fireEvent.keyDown(campo, { key: 'ArrowDown' });
    fireEvent.keyDown(campo, { key: 'ArrowUp' });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(campo).toHaveValue('Lima');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.change(campo, { target: { value: 'xyz' } });
    expect(screen.getByRole('status')).toHaveTextContent('Sin coincidencias');
    fireEvent.keyDown(campo, { key: 'Escape' });
    expect(campo).toHaveValue('Lima');
    expect(campo).not.toHaveAttribute('aria-activedescendant');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('admite una etiqueta externa y mantiene cerradas las opciones cuando está deshabilitado', () => {
    render(
      <>
        <label htmlFor="region">Elige una región</label>
        <Combobox id="region" opciones={opciones} valor="cusco" onChange={vi.fn()} ariaInvalid disabled />
      </>,
    );
    const campo = screen.getByRole('combobox', { name: 'Elige una región' });
    expect(campo).toHaveValue('Cusco');
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(campo).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mostrar opciones' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Limpiar selección' })).toBeDisabled();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
