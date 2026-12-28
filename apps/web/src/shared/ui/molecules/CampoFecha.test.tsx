import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CampoFecha, RangoFechas } from './CampoFecha';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27, 10, 0));
});
afterEach(() => vi.useRealTimers());

describe('CampoFecha', () => {
  it('muestra el control de fecha con el valor y avisa los cambios como AAAA-MM-DD', () => {
    const onCambiar = vi.fn();
    render(<CampoFecha id="f" aria-label="Fecha" valor="2026-12-01" onCambiar={onCambiar} />);
    const campo = screen.getByLabelText('Fecha');
    expect(campo).toHaveValue('2026-12-01');
    fireEvent.change(campo, { target: { value: '2026-12-05' } });
    expect(onCambiar).toHaveBeenCalledWith('2026-12-05');
  });

  it('ofrece por defecto los atajos «Hoy» y «+30 días», que completan el valor', () => {
    const onCambiar = vi.fn();
    render(<CampoFecha id="f" aria-label="Fecha" valor="" onCambiar={onCambiar} />);
    expect(screen.getByRole('button', { name: 'Poner la fecha de hoy' })).toHaveTextContent('Hoy');
    fireEvent.click(screen.getByRole('button', { name: 'Poner la fecha de hoy' }));
    expect(onCambiar).toHaveBeenLastCalledWith('2026-12-27');
    fireEvent.click(screen.getByRole('button', { name: 'Poner la fecha de hoy más 30 días' }));
    expect(onCambiar).toHaveBeenLastCalledWith('2027-01-26');
  });

  it('acepta otros atajos, como el fin de este mes o un año', () => {
    const onCambiar = vi.fn();
    render(<CampoFecha id="f" aria-label="Fecha" valor="" onCambiar={onCambiar} atajos={['finMes', 'mas1Anio']} />);
    expect(screen.queryByRole('button', { name: 'Poner la fecha de hoy' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Poner el último día de este mes' }));
    expect(onCambiar).toHaveBeenLastCalledWith('2026-12-31');
    fireEvent.click(screen.getByRole('button', { name: 'Poner la fecha de hoy más un año' }));
    expect(onCambiar).toHaveBeenLastCalledWith('2027-12-27');
  });

  it('deshabilita el atajo que cae fuera del mínimo o el máximo', () => {
    render(<CampoFecha id="f" aria-label="Fecha" valor="" onCambiar={vi.fn()} min="2026-12-28" />);
    expect(screen.getByRole('button', { name: 'Poner la fecha de hoy' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Poner la fecha de hoy más 30 días' })).toBeEnabled();
  });

  it('sin atajos no muestra botones, y deshabilitado bloquea todo', () => {
    const { rerender } = render(<CampoFecha id="f" aria-label="Fecha" valor="" onCambiar={vi.fn()} atajos={[]} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    rerender(<CampoFecha id="f" aria-label="Fecha" valor="" onCambiar={vi.fn()} disabled />);
    expect(screen.getByLabelText('Fecha')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Poner la fecha de hoy' })).toBeDisabled();
  });
});

describe('RangoFechas', () => {
  it('muestra desde y hasta enlazados entre sí y avisa el rango', () => {
    const onCambiar = vi.fn();
    render(<RangoFechas idPrefijo="r" desde="2026-12-01" hasta="2026-12-10" onCambiar={onCambiar} />);
    expect(screen.getByLabelText('Desde')).toHaveAttribute('max', '2026-12-10');
    expect(screen.getByLabelText('Hasta')).toHaveAttribute('min', '2026-12-01');
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-12-20' } });
    expect(onCambiar).toHaveBeenCalledWith({ desde: '2026-12-01', hasta: '2026-12-20' });
  });

  it('los atajos completan el rango: hoy, últimos 30 días y este mes', () => {
    const onCambiar = vi.fn();
    render(<RangoFechas idPrefijo="r" desde="" hasta="" onCambiar={onCambiar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar solo hoy' }));
    expect(onCambiar).toHaveBeenLastCalledWith({ desde: '2026-12-27', hasta: '2026-12-27' });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar los últimos 30 días' }));
    expect(onCambiar).toHaveBeenLastCalledWith({ desde: '2026-11-27', hasta: '2026-12-27' });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar este mes' }));
    expect(onCambiar).toHaveBeenLastCalledWith({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('usa las etiquetas indicadas', () => {
    render(<RangoFechas idPrefijo="r" desde="" hasta="" onCambiar={vi.fn()} etiquetas={{ desde: 'Del', hasta: 'Al' }} />);
    expect(screen.getByLabelText('Del')).toBeInTheDocument();
    expect(screen.getByLabelText('Al')).toBeInTheDocument();
  });
});
