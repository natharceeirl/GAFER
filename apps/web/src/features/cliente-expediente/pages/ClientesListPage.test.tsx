import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ClientesListPage } from './ClientesListPage';
import type { ClienteListado } from '../model/cliente-mapper';

const clientes: ClienteListado[] = [
  { id: 'a', codigoCorto: 'KAPPA', razonSocial: 'Kappa Energía S.A.', ruc: '20512345678', giro: 'Energía', ultimoServicio: null, proximoVencimiento: null, estado: 'ACTIVO' },
  { id: 'b', codigoCorto: 'PHI', razonSocial: 'Phi Industrial S.A.', ruc: '20567123489', giro: 'Construcción', ultimoServicio: null, proximoVencimiento: null, estado: 'INACTIVO' },
];

function montar(props: Partial<React.ComponentProps<typeof ClientesListPage>> = {}) {
  const onAbrirCliente = vi.fn();
  const onReintentar = vi.fn();
  const onNuevoCliente = vi.fn();
  render(
    <ClientesListPage
      clientes={clientes}
      cargando={false}
      error={null}
      onReintentar={onReintentar}
      onAbrirCliente={onAbrirCliente}
      puedeCrearCliente
      onNuevoCliente={onNuevoCliente}
      {...props}
    />,
  );
  return { onAbrirCliente, onReintentar, onNuevoCliente };
}

describe('ClientesListPage', () => {
  it('lista los clientes y abre la ficha al elegir uno', () => {
    const { onAbrirCliente } = montar();

    fireEvent.click(screen.getByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' }));

    expect(onAbrirCliente).toHaveBeenCalledWith(clientes[0]);
    expect(screen.getByText('Inactivo')).toBeInTheDocument();
    expect(screen.getByText('Activo')).toBeInTheDocument();
    expect(screen.queryByText('INACTIVO')).toBeNull();
  });

  it('pide confirmación antes de desactivar y permite cancelar sin cambiar el estado', () => {
    const onCambiarEstadoCliente = vi.fn();
    montar({ onCambiarEstadoCliente });
    const boton = screen.getByRole('button', { name: 'Desactivar cliente Kappa Energía S.A.' });
    expect(boton).toHaveAttribute('title', 'Desactivar cliente');
    boton.focus();
    fireEvent.click(boton);

    const dialogo = screen.getByRole('dialog', { name: 'Desactivar cliente' });
    expect(dialogo).toHaveAccessibleDescription(
      '¿Desactivar a «Kappa Energía S.A.»? Es una baja lógica: el historial de visitas, reportes y certificados se conserva y podrá reactivarlo cuando lo necesite.',
    );
    expect(onCambiarEstadoCliente).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(boton).toHaveFocus();
    expect(onCambiarEstadoCliente).not.toHaveBeenCalled();

    fireEvent.click(boton);
    const confirmacion = screen.getByRole('dialog', { name: 'Desactivar cliente' });
    fireEvent.click(within(confirmacion).getByRole('button', { name: 'Desactivar' }));
    expect(onCambiarEstadoCliente).toHaveBeenCalledTimes(1);
    expect(onCambiarEstadoCliente).toHaveBeenCalledWith(clientes[0], false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reactiva a un cliente inactivo directamente', () => {
    const onCambiarEstadoCliente = vi.fn();
    montar({ onCambiarEstadoCliente });

    const boton = screen.getByRole('button', { name: 'Reactivar cliente Phi Industrial S.A.' });
    expect(boton).toHaveAttribute('title', 'Reactivar cliente');
    fireEvent.click(boton);

    expect(onCambiarEstadoCliente).toHaveBeenCalledTimes(1);
    expect(onCambiarEstadoCliente).toHaveBeenCalledWith(clientes[1], true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra “—” donde el API no entrega último servicio ni vencimiento', () => {
    montar({ clientes: [clientes[0]] });

    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('mientras carga muestra un estado de carga y no la tabla vacía', () => {
    montar({ clientes: [], cargando: true });

    expect(screen.getByRole('status')).toHaveTextContent('Cargando clientes…');
    expect(screen.queryByText(/Aún no hay clientes/)).not.toBeInTheDocument();
  });

  it('si falla, muestra el error y permite reintentar', () => {
    const { onReintentar } = montar({ clientes: [], error: 'No se pudo conectar con el servidor.' });

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledTimes(1);
  });

  it('sin clientes registrados lo dice, distinto de una búsqueda sin resultados', () => {
    montar({ clientes: [] });
    expect(screen.getByText('Aún no hay clientes registrados.')).toBeInTheDocument();
  });

  it('una búsqueda sin coincidencias lo indica', () => {
    montar();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });

    expect(screen.getByText('Ningún cliente coincide con la búsqueda.')).toBeInTheDocument();
  });

  it.each(['kappa energia', '20512345678', 'kappa', 'energia'])('busca por %s', (consulta) => {
    montar();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: consulta } });

    expect(screen.getByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver expediente de Phi Industrial S.A.' })).not.toBeInTheDocument();
  });

  it('ordena por cliente y permite invertir el orden por último servicio', () => {
    montar({ clientes: [
      { ...clientes[1], ultimoServicio: '2026-02-01' },
      { ...clientes[0], ultimoServicio: '2026-01-20' },
    ] });
    const expedientes = () => screen.getAllByRole('button', { name: /Ver expediente/ });

    expect(expedientes()[0]).toHaveAccessibleName(/Kappa/);
    const ordenar = screen.getByRole('button', { name: 'Último servicio' });
    fireEvent.click(ordenar);
    expect(expedientes()[0]).toHaveAccessibleName(/Kappa/);
    fireEvent.click(ordenar);
    expect(expedientes()[0]).toHaveAccessibleName(/Phi/);
  });

  it('el botón Nuevo cliente solo aparece si el rol puede crear', () => {
    montar({ puedeCrearCliente: false });
    expect(screen.queryByRole('button', { name: 'Nuevo cliente' })).not.toBeInTheDocument();
  });
});
