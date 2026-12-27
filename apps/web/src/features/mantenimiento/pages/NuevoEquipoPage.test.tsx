import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sinMarcaObligatoria } from '../pruebas/sin-marca-obligatoria';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSesion } from '../../../shared/api/sesion';
import { NuevoEquipoPage } from './NuevoEquipoPage';
import type { DatosEquipo } from '../model/equipo-mapper';
import { crearEstadoApi, simularApiMantenimiento } from '../pruebas/api-mantenimiento-simulada';

const inicial: DatosEquipo = {
  codigoInterno: 'EQ-022',
  nombre: 'Aspersora de mochila 20L',
  tipo: 'ASPERSION',
  marcaModelo: 'Modelo XP',
  fechaAdquisicion: '2024-03-10',
  ultimoMantenimiento: '',
  proximoMantenimiento: '',
  observaciones: 'Boquilla nueva',
};

const onRegistrar = vi.fn();
const onCancelar = vi.fn();
const fetchMock = vi.fn();

const montar = (props: Partial<Parameters<typeof NuevoEquipoPage>[0]> = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NuevoEquipoPage onRegistrar={onRegistrar} onCancelar={onCancelar} {...props} />
    </QueryClientProvider>,
  );

const escribir = (etiqueta: string, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { value: valor } });

describe('NuevoEquipoPage', () => {
  beforeEach(() => {
    onRegistrar.mockReset();
    onCancelar.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
    simularApiMantenimiento(fetchMock, crearEstadoApi({ catalogosPersonalizados: {
      'tipos-equipo': [
        { codigo: 'DRON_1', etiqueta: 'Dron aspersor', activo: true },
        { codigo: 'ROBOT_1', etiqueta: 'Robot de limpieza', activo: false },
      ],
    } }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('al intentar registrar con el formulario vacío marca los obligatorios y no envía', () => {
    montar();

    fireEvent.click(screen.getByRole('button', { name: 'Registrar equipo' }));

    expect(screen.getByRole('heading', { name: 'Nuevo equipo' })).toBeInTheDocument();
    expect(screen.getByText(/Hay 3 campos por corregir/)).toBeInTheDocument();
    expect(onRegistrar).not.toHaveBeenCalled();
  });

  it('registra con solo los datos obligatorios; los opcionales quedan vacíos', () => {
    montar();
    escribir('Código interno', 'eq-031');
    escribir('Nombre del equipo', 'Detector de humedad');
    escribir('Tipo de equipo', 'MEDICION');

    fireEvent.click(screen.getByRole('button', { name: 'Registrar equipo' }));

    expect(onRegistrar).toHaveBeenCalledWith({
      codigoInterno: 'EQ-031',
      nombre: 'Detector de humedad',
      tipo: 'MEDICION',
      marcaModelo: '',
      fechaAdquisicion: '',
      ultimoMantenimiento: '',
      proximoMantenimiento: '',
      observaciones: '',
    });
  });

  it('spec §7.5: registra observaciones del equipo', () => {
    montar({ inicial });
    expect(screen.getByLabelText('Observaciones (opcional)', { normalizer: sinMarcaObligatoria })).toHaveValue('Boquilla nueva');
    escribir('Observaciones (opcional)', 'Revisar motor');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar equipo' }));
    expect(onRegistrar).toHaveBeenCalledWith({ ...inicial, observaciones: 'Revisar motor' });
  });

  it('el tipo se elige con etiquetas de pantalla y valores de la base', () => {
    montar();
    expect(within(screen.getByLabelText('Tipo de equipo', { normalizer: sinMarcaObligatoria })).getByRole('option', { name: 'Nebulización' })).toHaveValue('NEBULIZACION');
  });

  it('registra un equipo con un tipo personalizado activo', async () => {
    montar();
    const tipos = within(screen.getByLabelText('Tipo de equipo', { normalizer: sinMarcaObligatoria }));
    expect(await tipos.findByRole('option', { name: 'Dron aspersor' })).toHaveValue('DRON_1');
    expect(tipos.getByRole('option', { name: 'Nebulización' })).toHaveValue('NEBULIZACION');
    expect(tipos.queryByRole('option', { name: 'Robot de limpieza' })).not.toBeInTheDocument();

    escribir('Código interno', 'EQ-031');
    escribir('Nombre del equipo', 'Dron de campo');
    escribir('Tipo de equipo', 'DRON_1');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar equipo' }));

    expect(onRegistrar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'DRON_1' }));
  });

  it('permite conservar o cambiar el tipo de un equipo cuyo tipo fue desactivado', async () => {
    const equipo = { ...inicial, tipo: 'ROBOT_1' };
    montar({ inicial: equipo });
    const tipo = screen.getByLabelText('Tipo de equipo', { normalizer: sinMarcaObligatoria });
    await within(tipo).findByRole('option', { name: 'Robot de limpieza' });
    expect(tipo).toHaveValue('ROBOT_1');
    const guardar = screen.getByRole('button', { name: 'Guardar equipo' });
    fireEvent.click(guardar);
    expect(onRegistrar).toHaveBeenLastCalledWith(equipo);

    escribir('Tipo de equipo', 'DRON_1');
    expect(within(tipo).queryByRole('option', { name: 'Robot de limpieza' })).not.toBeInTheDocument();
    fireEvent.click(guardar);
    expect(onRegistrar).toHaveBeenLastCalledWith({ ...equipo, tipo: 'DRON_1' });
  });

  it('en edición precarga la ficha y no ofrece cambiar el estado operativo', () => {
    montar({ inicial });

    expect(screen.getByRole('heading', { name: 'Editar equipo' })).toBeInTheDocument();
    expect(screen.getByLabelText('Marca y modelo (opcional)', { normalizer: sinMarcaObligatoria })).toHaveValue('Modelo XP');
    expect(screen.getByLabelText('Fecha de adquisición (opcional)', { normalizer: sinMarcaObligatoria })).toHaveValue('2024-03-10');
    expect(screen.queryByLabelText(/Estado operativo/)).toBeNull();

    escribir('Nombre del equipo', 'Aspersora de mochila 25L');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar equipo' }));

    expect(onRegistrar).toHaveBeenCalledWith({ ...inicial, nombre: 'Aspersora de mochila 25L' });
  });

  it('muestra el error del servidor sobre el código interno y lo quita al corregirlo', () => {
    montar({ inicial, erroresServidor: { codigoInterno: 'Ya existe un equipo con ese código interno.' } });

    expect(screen.getByText('Ya existe un equipo con ese código interno.')).toBeInTheDocument();
    escribir('Código interno', 'EQ-099');
    expect(screen.queryByText('Ya existe un equipo con ese código interno.')).toBeNull();
  });

  it('mientras guarda bloquea los botones y muestra el error general', () => {
    montar({ inicial, enviando: true, errorGeneral: 'El servidor no pudo completar la operación.' });
    expect(screen.getByRole('alert')).toHaveTextContent('El servidor no pudo completar la operación.');
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
  });
});
