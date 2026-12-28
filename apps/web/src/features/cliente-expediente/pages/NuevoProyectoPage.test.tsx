import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NuevoProyectoPage } from './NuevoProyectoPage';
import { clienteDePrueba } from '../pruebas/fabricas';
import type { DatosProyecto } from '../model/validaciones';

const cliente = clienteDePrueba();

const existente: DatosProyecto = {
  nombre: 'PLANTA_NORTE',
  direccion: 'Parque Industrial Mz. B',
  distrito: 'Cerro Colorado',
  provincia: 'Arequipa',
  departamento: 'Arequipa',
  contactoNombre: 'Luis Rojas',
  contactoCargo: 'Jefe de Planta',
  contactoTelefono: '054 223344',
  observaciones: 'Ingreso con casco',
};

function escribir(etiqueta: string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
}

function completarAlta() {
  escribir('Nombre de la sede o local', 'planta norte');
  escribir('Dirección de la sede', 'Parque Industrial Mz. B');
  escribir('Distrito', 'Cerro Colorado');
  escribir('Nombre', 'Luis Rojas');
  escribir('Cargo', 'Jefe de Planta');
  escribir('Teléfono', '054 223344');
}

describe('NuevoProyectoPage — personas naturales del cliente VARIOS (spec §7.1)', () => {
  const varios = clienteDePrueba({ codigoCorto: 'VARIOS', ruc: '12345678910', razonSocial: 'VARIOS (personas naturales)' });

  it('en una sede de VARIOS pide el DNI de la persona natural (8 dígitos) y lo entrega', () => {
    const onRegistrar = vi.fn();
    render(<NuevoProyectoPage cliente={varios} nombresExistentes={[]} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));
    expect(onRegistrar).not.toHaveBeenCalled();
    expect(screen.getByLabelText('DNI de la persona natural')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('DNI de la persona natural')).toHaveAttribute('maxlength', '8');

    escribir('DNI de la persona natural', '4589123');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));
    expect(onRegistrar).not.toHaveBeenCalled();

    escribir('DNI de la persona natural', '45891234');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));
    expect(onRegistrar).toHaveBeenCalledWith(expect.objectContaining({ dniPersona: '45891234' }));
  });

  it('en la sede de otro cliente no pide DNI', () => {
    render(<NuevoProyectoPage cliente={cliente} nombresExistentes={[]} onRegistrar={() => {}} onCancelar={() => {}} />);
    expect(screen.queryByLabelText('DNI de la persona natural')).toBeNull();
  });
});

describe('NuevoProyectoPage — alta de sede', () => {
  it('con datos válidos entrega la sede (nombre en mayúsculas y con guion bajo) y no ofrece elegir estado', () => {
    const onRegistrar = vi.fn();
    render(<NuevoProyectoPage cliente={cliente} nombresExistentes={[]} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    expect(screen.queryByRole('radio', { name: 'Inactivo' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));

    expect(onRegistrar).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'PLANTA_NORTE', provincia: 'Arequipa', departamento: 'Arequipa' }));
  });

  it('exige un teléfono peruano de 9 dígitos y muestra el error en el campo', () => {
    const onRegistrar = vi.fn();
    render(<NuevoProyectoPage cliente={cliente} nombresExistentes={[]} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    const telefono = screen.getByLabelText('Teléfono');
    expect(telefono).toHaveAttribute('inputmode', 'tel');
    expect(telefono).toHaveAttribute('maxlength', '11');
    escribir('Teléfono', '9581234');

    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(screen.getByText('Ingrese un teléfono de 9 dígitos: celular (9xx xxx xxx) o fijo con código de ciudad (01 xxx xxxx, 054 xxx xxx).')).toBeInTheDocument();
  });

  it('no envía y marca los campos si faltan datos o el nombre ya existe', () => {
    const onRegistrar = vi.fn();
    render(<NuevoProyectoPage cliente={cliente} nombresExistentes={['PLANTA_NORTE']} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    escribir('Distrito', '');

    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(screen.getByText('Este cliente ya tiene una sede con ese nombre.')).toBeInTheDocument();
    expect(screen.getByLabelText('Distrito')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Hay 2 campos por corregir.');
  });

  it('muestra los errores del servidor en su campo y los quita al corregirlo', () => {
    const { rerender } = render(<NuevoProyectoPage cliente={cliente} nombresExistentes={[]} onRegistrar={() => {}} onCancelar={() => {}} />);
    completarAlta();
    rerender(
      <NuevoProyectoPage
        cliente={cliente}
        nombresExistentes={[]}
        erroresServidor={{ nombre: 'Este cliente ya tiene una sede con ese nombre.', contactoTelefono: 'Teléfono rechazado' }}
        errorGeneral="Los datos enviados no son válidos."
        onRegistrar={() => {}}
        onCancelar={() => {}}
      />,
    );

    expect(screen.getByText('Teléfono rechazado')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre de la sede o local')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Los datos enviados no son válidos.')).toBeInTheDocument();

    escribir('Teléfono', '054 998877');
    expect(screen.queryByText('Teléfono rechazado')).not.toBeInTheDocument();
  });

  it('mientras guarda deshabilita los botones y no vuelve a enviar', () => {
    const onRegistrar = vi.fn();
    render(<NuevoProyectoPage cliente={cliente} nombresExistentes={[]} enviando onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();

    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('button', { name: 'Guardando…' }).closest('form') as HTMLFormElement);
    expect(onRegistrar).not.toHaveBeenCalled();
  });
});

describe('NuevoProyectoPage — edición de sede', () => {
  it('precarga la sede, valida el nombre con el rango de la base y entrega lo editado', () => {
    const onRegistrar = vi.fn();
    render(<NuevoProyectoPage cliente={cliente} nombresExistentes={[]} inicial={existente} onRegistrar={onRegistrar} onCancelar={() => {}} />);

    expect(screen.getByRole('heading', { name: 'Editar sede' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre de la sede o local')).toHaveValue('PLANTA_NORTE');
    expect(screen.getByLabelText('Observaciones de la sede (opcional)')).toHaveValue('Ingreso con casco');

    escribir('Distrito', 'Yanahuara');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar sede' }));

    expect(onRegistrar).toHaveBeenCalledWith({ ...existente, distrito: 'Yanahuara' });
  });

  it('permite registrar monto presupuestado y moneda opcionales (GAF-105)', () => {
    const onRegistrar = vi.fn();
    render(<NuevoProyectoPage cliente={cliente} nombresExistentes={[]} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    escribir('Monto presupuestado (opcional)', '25000.50');
    fireEvent.change(screen.getByLabelText('Moneda'), { target: { value: 'USD' } });

    fireEvent.click(screen.getByRole('button', { name: 'Registrar sede' }));

    expect(onRegistrar).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'PLANTA_NORTE',
        montoPresupuestado: '25000.50',
        moneda: 'USD',
      }),
    );
  });
});
