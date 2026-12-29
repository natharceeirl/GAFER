import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NuevoClientePage } from './NuevoClientePage';
import { actualizacionDeDatos, datosDeFila, filaDeApi, registroDeDatos } from '../model/cliente-mapper';
import type { DatosCliente } from '../model/validaciones';

const GIROS = ['Alimentos', 'Energía', 'Salud'];

const existente: DatosCliente = {
  razonSocial: 'Kappa Energía S.A.',
  ruc: '20512345671',
  codigoCorto: 'KAPPA',
  direccionFiscal: 'Av. Víctor Andrés Belaúnde 147',
  giro: 'Energía',
  contactoNombre: 'Rosa Quiroz',
  contactoCargo: 'Jefa de Planta',
  contactoTelefono: '959 214 380',
  contactoCorreo: 'rquiroz@kappa.pe',
  estado: 'ACTIVO',
};

function escribir(etiqueta: string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
}

function completarAlta() {
  escribir('Razón social', 'Muestra Alimentos S.A.C.');
  escribir('RUC', '20611122242');
  escribir('Código corto', 'muestra');
  escribir('Dirección fiscal', 'Av. Ejército 101');
  escribir('Giro del negocio', 'Alimentos');
  escribir('Nombre', 'Carla Pinto');
  escribir('Cargo', 'Jefa de Calidad');
  escribir('Teléfono', '959 123 456');
  escribir('Correo', 'cpinto@muestra.pe');
}

function enviar(texto: string) {
  fireEvent.click(screen.getByRole('button', { name: texto }));
}

describe('NuevoClientePage — alta', () => {
  it('agrega un giro desde el diálogo y lo selecciona sin perder la ficha en curso', async () => {
    const onAgregarGiro = vi.fn().mockResolvedValue(undefined);
    const onRegistrar = vi.fn();
    render(<NuevoClientePage giros={GIROS} onAgregarGiro={onAgregarGiro} onRegistrar={onRegistrar} />);
    completarAlta();

    const abrir = screen.getByRole('button', { name: 'Nuevo giro' });
    fireEvent.click(abrir);
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo giro' });
    const nombre = within(dialogo).getByLabelText('Nombre del giro');
    expect(nombre).toHaveFocus();
    fireEvent.change(nombre, { target: { value: '   ' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar giro' }));
    expect(nombre).toHaveAccessibleDescription('Ingrese el nombre del giro.');
    expect(onAgregarGiro).not.toHaveBeenCalled();

    fireEvent.change(nombre, { target: { value: '  Logística  ' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar giro' }));
    await waitFor(() => expect(dialogo).not.toBeInTheDocument());

    expect(onAgregarGiro).toHaveBeenCalledTimes(1);
    expect(onAgregarGiro).toHaveBeenCalledWith('Logística');
    expect(onRegistrar).not.toHaveBeenCalled();
    expect(abrir).toHaveFocus();
    expect(screen.getByLabelText('Giro del negocio')).toHaveValue('Logística');
    expect(screen.getByLabelText('Razón social')).toHaveValue('Muestra Alimentos S.A.C.');
    expect(screen.getByLabelText('RUC')).toHaveValue('20611122242');
    expect(screen.getByLabelText('Correo')).toHaveValue('cpinto@muestra.pe');
    enviar('Registrar cliente');
    expect(onRegistrar).toHaveBeenCalledWith(expect.objectContaining({ giro: 'Logística', codigoCorto: 'MUESTRA' }), 30);
  });

  it('permite descartar el giro con Escape, fuera del panel o con el botón Cerrar', () => {
    const onAgregarGiro = vi.fn();
    render(<NuevoClientePage giros={GIROS} onAgregarGiro={onAgregarGiro} onRegistrar={() => {}} />);
    enviar('Nuevo giro');
    fireEvent.keyDown(screen.getByLabelText('Nombre del giro'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    enviar('Nuevo giro');
    fireEvent.click(screen.getByRole('dialog', { name: 'Nuevo giro' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const abrir = screen.getByRole('button', { name: 'Nuevo giro' });
    fireEvent.click(abrir);
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo giro' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    expect(dialogo).not.toBeInTheDocument();
    expect(abrir).toHaveFocus();
    expect(onAgregarGiro).not.toHaveBeenCalled();
  });

  it('con datos válidos entrega la ficha normalizada y la anticipación elegida', () => {
    const onRegistrar = vi.fn();
    render(<NuevoClientePage giros={GIROS} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    expect(screen.getByLabelText('Código corto')).toHaveAttribute('maxlength', '20');
    escribir('Código corto', 'muestra-alimentos_01');
    fireEvent.change(screen.getByLabelText('Avisar el vencimiento del certificado con'), { target: { value: '60' } });

    enviar('Registrar cliente');

    expect(onRegistrar).toHaveBeenCalledTimes(1);
    expect(onRegistrar.mock.calls[0][0]).toMatchObject({ ruc: '20611122242', codigoCorto: 'MUESTRA-ALIMENTOS_01', giro: 'Alimentos', estado: 'ACTIVO' });
    expect(onRegistrar.mock.calls[0][1]).toBe(60);
    expect(registroDeDatos(onRegistrar.mock.calls[0][0], 60).camposExtra).toEqual({ anticipacionAlertaDias: 60 });
  });

  it('valida cada contacto adicional y guarda solo los teléfonos y correos que quedan con valor', () => {
    const guardar = vi.fn();
    render(<NuevoClientePage giros={GIROS} onRegistrar={(datos, dias) => guardar(registroDeDatos(datos, dias))} />);
    completarAlta();
    for (const [etiqueta, valores] of [
      ['Teléfono adicional', ['12', ' 987 654 321 ', '954 227 118', '   ']],
      ['Correo adicional', ['contacto@', 'servicio@muestra.pe', 'ventas@muestra.pe', '']],
    ] as const) {
      valores.forEach((valor, i) => {
        enviar(`Agregar ${etiqueta.toLowerCase()}`);
        escribir(`${etiqueta} ${i + 1}`, valor);
      });
    }

    enviar('Registrar cliente');
    expect(guardar).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Hay 2 campos por corregir.');
    expect(screen.getByLabelText('Teléfono adicional 1')).toHaveAccessibleDescription(/teléfono de 9 dígitos/);
    expect(screen.getByLabelText('Correo adicional 1')).toHaveAccessibleDescription(/Ingrese un correo válido/);

    enviar('Quitar teléfono adicional 1');
    enviar('Quitar correo adicional 1');
    enviar('Registrar cliente');

    expect(guardar).toHaveBeenCalledTimes(1);
    expect(guardar).toHaveBeenCalledWith(expect.objectContaining({
      contactoTelefono: '959 123 456',
      contactoCorreo: 'cpinto@muestra.pe',
      camposExtra: {
        anticipacionAlertaDias: 30,
        telefonosAdicionales: ['987 654 321', '954 227 118'],
        correosAdicionales: ['servicio@muestra.pe', 'ventas@muestra.pe'],
      },
    }));
  });

  it('valida con los esquemas compartidos y no envía si hay errores', () => {
    const onRegistrar = vi.fn();
    render(<NuevoClientePage giros={GIROS} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    escribir('RUC', '2061112');
    escribir('Correo', 'cpinto@');

    enviar('Registrar cliente');

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(screen.getByText('El RUC tiene 11 dígitos, sin letras ni espacios')).toBeInTheDocument();
    const ruc = screen.getByLabelText('RUC');
    expect(ruc).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Correo')).toHaveAttribute('aria-invalid', 'true');
    const aviso = screen.getByRole('alert');
    expect(aviso).toBeVisible();
    expect(aviso).toHaveTextContent('Hay 2 campos por corregir.');
    expect(ruc).toHaveFocus();

    const scrollIntoView = vi.fn();
    Object.defineProperty(ruc, 'scrollIntoView', { value: scrollIntoView });
    screen.getByRole('button', { name: 'Registrar cliente' }).focus();
    enviar('Registrar cliente');

    expect(ruc).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
  });

  it('exige un teléfono peruano de 9 dígitos y muestra el error en el campo', () => {
    const onRegistrar = vi.fn();
    render(<NuevoClientePage giros={GIROS} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    completarAlta();
    const telefono = screen.getByLabelText('Teléfono');
    expect(telefono).toHaveAttribute('inputmode', 'tel');
    escribir('Teléfono', '95812345678901234567');

    enviar('Registrar cliente');

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(screen.getByText('Ingrese un teléfono de 9 dígitos: celular (9xx xxx xxx) o fijo con código de ciudad (01 xxx xxxx, 054 xxx xxx).')).toBeInTheDocument();
    expect(telefono).toHaveAttribute('aria-invalid', 'true');
  });

  it('al escribir el teléfono descarta las letras y no corta un número con +51', () => {
    const onRegistrar = vi.fn();
    render(<NuevoClientePage giros={GIROS} onRegistrar={onRegistrar} />);
    completarAlta();
    escribir('Teléfono', 'Tel.: +51 959 123 456');
    expect(screen.getByLabelText('Teléfono')).toHaveValue(' +51 959 123 456');
    enviar('Registrar cliente');
    expect(onRegistrar).toHaveBeenCalledTimes(1);
  });

  it('avisa del teléfono y del correo mal escritos al salir del campo, sin esperar a registrar', () => {
    render(<NuevoClientePage giros={GIROS} onRegistrar={() => {}} />);
    const telefono = screen.getByLabelText('Teléfono');
    fireEvent.blur(telefono);
    expect(telefono).not.toHaveAttribute('aria-invalid');

    escribir('Teléfono', '95812345');
    expect(telefono).not.toHaveAttribute('aria-invalid');
    fireEvent.blur(telefono);
    expect(telefono).toHaveAccessibleDescription(/teléfono de 9 dígitos/);
    escribir('Teléfono', '958123456');
    expect(telefono).not.toHaveAttribute('aria-invalid');

    escribir('Correo', 'ana@');
    fireEvent.blur(screen.getByLabelText('Correo'));
    expect(screen.getByLabelText('Correo')).toHaveAccessibleDescription(/correo válido/);
    expect(screen.queryByText('Campo obligatorio.')).toBeNull();
  });

  it('revisa también el teléfono adicional al salir, y al quitar una fila no arrastra el error a la siguiente', () => {
    render(<NuevoClientePage giros={GIROS} onRegistrar={() => {}} />);
    enviar('Agregar teléfono adicional');
    enviar('Agregar teléfono adicional');
    escribir('Teléfono adicional 1', '000000000');
    fireEvent.blur(screen.getByLabelText('Teléfono adicional 1'));
    expect(screen.getByLabelText('Teléfono adicional 1')).toHaveAccessibleDescription(/teléfono de 9 dígitos/);

    escribir('Teléfono adicional 2', '95');
    enviar('Quitar teléfono adicional 1');
    expect(screen.getByLabelText('Teléfono adicional 1')).toHaveValue('95');
    expect(screen.getByLabelText('Teléfono adicional 1')).not.toHaveAttribute('aria-invalid');
  });

  it('no ofrece el estado en el alta: el servidor registra al cliente como activo', () => {
    render(<NuevoClientePage giros={GIROS} onRegistrar={() => {}} onCancelar={() => {}} />);

    expect(screen.queryByRole('radiogroup', { name: 'Estado' })).not.toBeInTheDocument();
  });

  it('muestra los errores del servidor en su campo y el mensaje general', () => {
    render(
      <NuevoClientePage
        giros={GIROS}
        erroresServidor={{ ruc: 'Ya hay un cliente registrado con ese RUC.' }}
        errorGeneral="No se pudo registrar el cliente."
        onRegistrar={() => {}}
        onCancelar={() => {}}
      />,
    );

    expect(screen.getByText('Ya hay un cliente registrado con ese RUC.')).toBeInTheDocument();
    expect(screen.getByLabelText('RUC')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('No se pudo registrar el cliente.')).toBeInTheDocument();
  });

  it('el error del servidor de un campo se limpia cuando se corrige', () => {
    render(
      <NuevoClientePage
        giros={GIROS}
        erroresServidor={{ ruc: 'Ya hay un cliente registrado con ese RUC.' }}
        onRegistrar={() => {}}
        onCancelar={() => {}}
      />,
    );

    escribir('RUC', '20611122234');

    expect(screen.queryByText('Ya hay un cliente registrado con ese RUC.')).not.toBeInTheDocument();
  });

  it('mientras se guarda deshabilita los botones y cambia el texto', () => {
    render(<NuevoClientePage giros={GIROS} enviando onRegistrar={() => {}} onCancelar={() => {}} />);

    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  });
});

describe('NuevoClientePage — edición de la ficha', () => {
  it('carga los datos y deja fijos el RUC y el código corto', () => {
    render(<NuevoClientePage giros={GIROS} inicial={existente} anticipacionInicial={45} onRegistrar={() => {}} onCancelar={() => {}} />);

    expect(screen.getByLabelText('RUC')).toBeDisabled();
    expect(screen.getByLabelText('RUC')).toHaveAttribute('maxlength', '11');
    expect(screen.getByLabelText('RUC')).toHaveValue('20512345671');
    expect(screen.getByLabelText('Código corto')).toBeDisabled();
    expect(screen.getByLabelText('Código corto')).toHaveValue('KAPPA');
    expect(screen.getByLabelText('Avisar el vencimiento del certificado con')).toHaveValue('45');
    expect(screen.getByRole('radiogroup', { name: 'Estado' })).toBeInTheDocument();
  });

  it('guarda los cambios y puede cambiar el estado', () => {
    const onRegistrar = vi.fn();
    render(<NuevoClientePage giros={GIROS} inicial={existente} onRegistrar={onRegistrar} onCancelar={() => {}} />);

    escribir('Razón social', 'Kappa Energía S.A.C.');
    fireEvent.click(screen.getByRole('radio', { name: 'Inactivo' }));
    enviar('Guardar ficha');

    expect(onRegistrar.mock.calls[0][0]).toMatchObject({ razonSocial: 'Kappa Energía S.A.C.', ruc: '20512345671', estado: 'INACTIVO' });
  });

  it('carga los contactos guardados y permite quitarlos todos conservando los otros campos', () => {
    const registrar = vi.fn();
    const fila = filaDeApi({
      ...registroDeDatos(existente, 45),
      id: '3f0c6d5e-0d1a-4f43-9d0e-2f3a8f6f9a11',
      estado: 'ACTIVO',
      camposExtra: {
        anticipacionAlertaDias: 45,
        sector: 'Privado',
        mapa: { planta: 1 },
        telefonosAdicionales: ['987 654 321', '954 227 118'],
        correosAdicionales: ['servicio@kappa.pe'],
      },
    });
    render(<NuevoClientePage giros={GIROS} inicial={datosDeFila(fila)} anticipacionInicial={45} onRegistrar={registrar} />);
    expect(screen.getByLabelText('Teléfono adicional 1')).toHaveValue('987 654 321');
    expect(screen.getByLabelText('Teléfono adicional 2')).toHaveValue('954 227 118');
    expect(screen.getByLabelText('Correo adicional 1')).toHaveValue('servicio@kappa.pe');
    expect(screen.queryByLabelText('Nombre del campo 2')).not.toBeInTheDocument();

    enviar('Quitar teléfono adicional 2');
    enviar('Quitar teléfono adicional 1');
    enviar('Quitar correo adicional 1');
    enviar('Guardar ficha');

    expect(registrar).toHaveBeenCalledTimes(1);
    const [datos, dias] = registrar.mock.calls[0];
    expect(actualizacionDeDatos(datos, dias).camposExtra).toEqual({
      anticipacionAlertaDias: 45,
      sector: 'Privado',
      mapa: { planta: 1 },
      telefonosAdicionales: [],
      correosAdicionales: [],
    });
  });

  it('conserva un giro que ya no está en el catálogo para no perderlo al guardar', () => {
    render(<NuevoClientePage giros={GIROS} inicial={{ ...existente, giro: 'Minería' }} onRegistrar={() => {}} onCancelar={() => {}} />);

    expect(screen.getByLabelText('Giro del negocio')).toHaveValue('Minería');
  });

  it('spec §7.1: agrega, edita y quita campos adicionales del cliente sin programar', () => {
    const onRegistrar = vi.fn();
    render(
      <NuevoClientePage
        giros={GIROS}
        inicial={{ ...existente, camposAdicionales: [{ clave: 'Sector', valor: 'Privado' }, { clave: 'Turno', valor: 'Noche' }] }}
        onRegistrar={onRegistrar}
        onCancelar={() => {}}
      />,
    );
    expect(screen.getByLabelText('Nombre del campo 1')).toHaveValue('Sector');
    expect(screen.getByLabelText('Valor del campo 2')).toHaveValue('Noche');

    fireEvent.click(screen.getByRole('button', { name: 'Quitar campo Turno' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar campo' }));
    escribir('Nombre del campo 2', 'Nivel de tensión');
    escribir('Valor del campo 2', '220 kV');
    escribir('Valor del campo 1', 'Público');
    enviar('Guardar ficha');

    expect(onRegistrar.mock.calls[0][0].camposAdicionales).toEqual([
      { clave: 'Sector', valor: 'Público' },
      { clave: 'Nivel de tensión', valor: '220 kV' },
    ]);
  });

  it('un campo adicional incompleto o repetido no deja guardar', () => {
    const onRegistrar = vi.fn();
    render(<NuevoClientePage giros={GIROS} inicial={existente} onRegistrar={onRegistrar} onCancelar={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar campo' }));
    escribir('Nombre del campo 1', 'Sector');
    enviar('Guardar ficha');

    expect(screen.getByText('Cada campo adicional necesita un nombre y un valor.')).toBeInTheDocument();
    expect(onRegistrar).not.toHaveBeenCalled();
  });

  it('un valor de anticipación fuera de la lista se conserva como opción', () => {
    render(<NuevoClientePage giros={GIROS} inicial={existente} anticipacionInicial={20} onRegistrar={() => {}} onCancelar={() => {}} />);

    expect(screen.getByLabelText('Avisar el vencimiento del certificado con')).toHaveValue('20');
  });
});
