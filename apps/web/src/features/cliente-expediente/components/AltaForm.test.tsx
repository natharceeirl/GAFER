import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AltaFormLayout } from './AltaForm';

describe('AltaFormLayout', () => {
  it('explica el asterisco de los campos obligatorios arriba del formulario', () => {
    render(
      <AltaFormLayout code="X" title="Alta" meta="" textoConfirmar="Guardar" cantidadErrores={0} mostrarErrores={false} onSubmit={vi.fn()}>
        <input aria-label="Nombre" />
      </AltaFormLayout>,
    );
    expect(screen.getByText('Los campos con * son obligatorios.')).toBeInTheDocument();
  });
});
