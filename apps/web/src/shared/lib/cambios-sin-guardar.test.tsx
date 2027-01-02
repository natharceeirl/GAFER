import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { AvisoCambiosSinGuardar } from '../ui/molecules/AvisoCambiosSinGuardar';
import { confirmarSalida, hayCambiosSinGuardar, useCambiosSinGuardar } from './cambios-sin-guardar';

afterEach(cleanup);

function Formulario({ nombre, ambito }: { nombre: string; ambito?: string }) {
  const [texto, setTexto] = useState('');
  const marcarGuardado = useCambiosSinGuardar(texto, ambito);
  return (
    <>
      <input aria-label={nombre} value={texto} onChange={(e) => setTexto(e.target.value)} />
      <button type="button" onClick={() => { setTexto('limpio'); marcarGuardado(); }}>Guardar {nombre}</button>
    </>
  );
}

const escribir = (nombre: string, value: string) => fireEvent.change(screen.getByLabelText(nombre), { target: { value } });

const pedirSalida = (...args: Parameters<typeof confirmarSalida>) => act(() => confirmarSalida(...args));

/** Lo que hace el navegador al cerrar o recargar la pestaña: `true` si se pidió confirmación. */
function cerrarPestana(): boolean {
  const evento = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(evento);
  return evento.defaultPrevented;
}

describe('Cambios sin guardar', () => {
  it('sin cambios, o con el texto de vuelta como estaba, sale sin preguntar', () => {
    const continuar = vi.fn();
    render(<><Formulario nombre="A" /><AvisoCambiosSinGuardar /></>);
    pedirSalida(continuar);
    escribir('A', 'x');
    escribir('A', '');
    pedirSalida(continuar);
    expect(continuar).toHaveBeenCalledTimes(2);
    expect(cerrarPestana()).toBe(false);
  });

  it('con cambios pregunta: seguir editando no sale y descartar sí', async () => {
    const continuar = vi.fn();
    render(<><Formulario nombre="A" /><AvisoCambiosSinGuardar /></>);
    escribir('A', 'x');

    pedirSalida(continuar);
    fireEvent.click(await screen.findByRole('button', { name: 'Seguir editando' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(continuar).not.toHaveBeenCalled();

    pedirSalida(continuar, { mensaje: 'Si cierra la sesión se perderá lo que escribió.' });
    expect(await screen.findByRole('dialog', { name: 'Hay cambios sin guardar' })).toHaveAccessibleDescription('Si cierra la sesión se perderá lo que escribió.');
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(continuar).toHaveBeenCalledOnce();
  });

  it('el navegador pregunta al cerrar la pestaña solo mientras haya cambios', () => {
    const { unmount } = render(<Formulario nombre="A" />);
    expect(cerrarPestana()).toBe(false);
    escribir('A', 'x');
    expect(cerrarPestana()).toBe(true);
    unmount();
    expect(cerrarPestana()).toBe(false);
  });

  it('da por guardado lo que queda en pantalla, aunque el formulario cambie al guardar', () => {
    render(<Formulario nombre="A" />);
    escribir('A', 'x');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar A' }));
    expect(screen.getByLabelText('A')).toHaveValue('limpio');
    expect(hayCambiosSinGuardar()).toBe(false);
  });

  it('con un ámbito solo cuentan los cambios de ese formulario', () => {
    render(<><Formulario nombre="A" ambito="a" /><Formulario nombre="B" ambito="b" /></>);
    escribir('A', 'x');
    expect(hayCambiosSinGuardar('a')).toBe(true);
    expect(hayCambiosSinGuardar('b')).toBe(false);
    expect(hayCambiosSinGuardar()).toBe(true);
  });
});
