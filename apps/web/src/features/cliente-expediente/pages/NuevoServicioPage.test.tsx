import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NuevoServicioPage } from './NuevoServicioPage';
import { clienteDePrueba } from '../pruebas/fabricas';
import type { ProyectoExpediente } from '../model/proyecto-mapper';
import type { DatosServicio } from '../model/validaciones';
import { equipoDePrueba, insumoDePrueba } from '../../mantenimiento/pruebas/fabricas';

const cliente = clienteDePrueba();

const proyecto: ProyectoExpediente = {
  id: 'p1',
  clienteId: cliente.id,
  nombre: 'PLANTA_NORTE',
  direccion: 'Parque Industrial',
  distrito: 'Cerro Colorado',
  provincia: 'Arequipa',
  departamento: 'Arequipa',
  contactoNombre: 'Luis Rojas',
  contactoCargo: 'Jefe de Planta',
  contactoTelefono: '054 223344',
  observaciones: '',
  estado: 'ACTIVO',
  servicios: [],
};

const insumos = [
  insumoDePrueba({ id: 'i1', nombreComercial: 'Brodifacoum', dosisEstandar: '1 bloque por estación' }),
  insumoDePrueba({ id: 'i2', nombreComercial: 'Cloro', principioActivo: 'Hipoclorito', presentacion: 'LIQUIDO', concentracion: '5%', registroDigesa: 'DIG-2', dosisEstandar: '50 ppm' }),
  insumoDePrueba({ id: 'i9', nombreComercial: 'Retirado', registroDigesa: 'DIG-9', dosisEstandar: '1 ml', estado: 'INACTIVO' }),
];

const equipos = [
  equipoDePrueba({ id: 'e1', nombre: 'Aspersora', codigoInterno: 'EQ-022', tipo: 'ASPERSION' }),
  equipoDePrueba({ id: 'e2', nombre: 'Nebulizadora', codigoInterno: 'EQ-007', tipo: 'NEBULIZACION', estadoOperativo: 'FUERA_SERVICIO' }),
];

const existente: DatosServicio = {
  tipo: 'DRT',
  frecuencia: 'QUINCENAL',
  areaTotal: '1200',
  areaTratar: '800',
  insumos: ['i1'],
  dosis: { i1: '2 bloques por estación' },
  equipos: ['e1'],
  requiereCertificado: true,
  vigenciaDias: '180',
};

const propsBase = { cliente, proyecto, insumos, equipos, onRegistrar: () => {}, onCancelar: () => {} };

function escribir(etiqueta: string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
}

function completarAlta({ areaTotal = '1200', areaTratar = '800' } = {}) {
  fireEvent.click(screen.getByRole('checkbox', { name: 'DRT — Desratización' }));
  escribir('Frecuencia', 'QUINCENAL');
  escribir('Área total del local', areaTotal);
  escribir('Área a tratar por visita', areaTratar);
  const insumo = screen.getByRole('combobox', { name: 'Agregar insumo' });
  fireEvent.change(insumo, { target: { value: 'brodi' } });
  fireEvent.keyDown(insumo, { key: 'Enter' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Agregar equipo' }), { target: { value: 'EQ-022' } });
  fireEvent.click(screen.getByRole('option', { name: /Aspersora/ }));
  fireEvent.click(screen.getByRole('radio', { name: 'Sí' }));
  escribir('Días', '180');
}

describe('NuevoServicioPage — alta de servicio', () => {
  it('con datos válidos entrega el servicio con códigos del contrato y la dosis precargada del catálogo', () => {
    const onRegistrar = vi.fn();
    render(<NuevoServicioPage {...propsBase} onRegistrar={onRegistrar} />);
    completarAlta();
    expect(screen.getByLabelText('Dosis referencial para este servicio')).toHaveValue('1 bloque por estación');
    // B2: explica de dónde sale la dosis y para qué la usa el técnico.
    expect(screen.getByLabelText('Dosis referencial para este servicio')).toHaveAccessibleDescription(
      'Se toma del catálogo del insumo; ajústela si este servicio usa otra. El técnico la ve como referencia.',
    );
    expect(screen.queryByRole('checkbox', { name: 'Retirado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Inactivo' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));

    expect(onRegistrar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'DRT',
        frecuencia: 'QUINCENAL',
        areaTotal: '1200',
        areaTratar: '800',
        insumos: ['i1'],
        dosis: { i1: '1 bloque por estación' },
        equipos: ['e1'],
        requiereCertificado: true,
        vigenciaDias: '180',
      }),
    );
  });

  it('registra un servicio sin medidas', () => {
    const onRegistrar = vi.fn();
    render(<NuevoServicioPage {...propsBase} onRegistrar={onRegistrar} />);
    completarAlta({ areaTotal: '', areaTratar: '' });

    expect(screen.getByLabelText('Área total del local')).not.toBeRequired();
    expect(screen.getByLabelText('Área a tratar por visita')).not.toBeRequired();
    expect(screen.getAllByText('Opcional si el cliente no indicó medidas.')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));

    expect(onRegistrar).toHaveBeenCalledWith(expect.objectContaining({ areaTotal: '', areaTratar: '' }));
  });

  it('muestra la regla cruzada del esquema (área a tratar mayor al total) en el campo del área a tratar', () => {
    const onRegistrar = vi.fn();
    render(<NuevoServicioPage {...propsBase} onRegistrar={onRegistrar} />);
    completarAlta();
    escribir('Área a tratar por visita', '1500');

    fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));

    expect(onRegistrar).not.toHaveBeenCalled();
    expect(screen.getByText('No puede superar el área total del local')).toBeInTheDocument();
    expect(screen.getByLabelText('Área a tratar por visita')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Área total del local')).not.toHaveAttribute('aria-invalid');
  });

  it('pide la fecha de vencimiento cuando requiere certificado y la oculta cuando no', () => {
    render(<NuevoServicioPage {...propsBase} />);
    completarAlta();
    escribir('Días', '');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));

    expect(screen.getByLabelText('Fecha de vencimiento del certificado')).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'No' }));
    expect(screen.queryByLabelText('Fecha de vencimiento del certificado')).not.toBeInTheDocument();
  });

  it('calcula la vigencia por días de calendario y la envía al elegir la fecha', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 2, 7, 23, 30));
      const onGuardar = vi.fn();
      const onGuardarVarios = vi.fn();
      render(<NuevoServicioPage {...propsBase} onGuardar={onGuardar} onGuardarVarios={onGuardarVarios} />);
      completarAlta();
      const fecha = screen.getByLabelText('Fecha de vencimiento del certificado');
      expect(fecha).toHaveAttribute('min', '2026-03-08');
      escribir('Fecha de vencimiento del certificado', '2026-03-09');
      expect(screen.getByLabelText('Días')).toHaveValue(2);
      expect(screen.getByText('Equivale a 2 días de vigencia')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));
      expect(onGuardar).toHaveBeenCalledTimes(1);
      expect(onGuardar).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'DRT', vigenciaDias: '2' }));
      expect(onGuardarVarios).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('envía los tipos seleccionados con los mismos datos en una sola llamada', () => {
    const onRegistrar = vi.fn();
    const onGuardarVarios = vi.fn();
    render(<NuevoServicioPage {...propsBase} onRegistrar={onRegistrar} onGuardarVarios={onGuardarVarios} />);
    completarAlta();
    fireEvent.click(screen.getByRole('checkbox', { name: 'DSF — Desinfección' }));
    const desinsectacion = screen.getByRole('checkbox', { name: 'DSS — Desinsectación' });
    fireEvent.click(desinsectacion);
    fireEvent.click(desinsectacion);

    fireEvent.click(screen.getByRole('button', { name: 'Registrar servicios' }));

    expect(onRegistrar).not.toHaveBeenCalled();
    const compartidos = { ...existente, dosis: { i1: '1 bloque por estación' }, monto: '', moneda: 'PEN' };
    expect(onGuardarVarios).toHaveBeenCalledTimes(1);
    expect(onGuardarVarios).toHaveBeenCalledWith([compartidos, { ...compartidos, tipo: 'DSF' }]);
  });

  it('muestra los errores del servidor en su campo y los quita al corregirlo', () => {
    const { rerender } = render(<NuevoServicioPage {...propsBase} />);
    completarAlta();
    rerender(
      <NuevoServicioPage
        {...propsBase}
        erroresServidor={{ areaTratar: 'No puede superar el área total del local', vigenciaDias: 'Vigencia rechazada' }}
        errorGeneral="Los datos enviados no son válidos."
      />,
    );

    expect(screen.getByText('Vigencia rechazada')).toBeInTheDocument();
    expect(screen.getByLabelText('Área a tratar por visita')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Los datos enviados no son válidos.')).toBeInTheDocument();

    escribir('Días', '90');
    expect(screen.queryByText('Vigencia rechazada')).not.toBeInTheDocument();
  });

  it('mientras guarda deshabilita los botones', () => {
    render(<NuevoServicioPage {...propsBase} enviando />);

    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
  });

  it('no deja asignar un equipo fuera de servicio', () => {
    render(<NuevoServicioPage {...propsBase} />);
    const combo = screen.getByRole('combobox', { name: 'Agregar equipo' });
    fireEvent.change(combo, { target: { value: 'EQ-007' } });
    expect(within(combo.closest('.cb') as HTMLElement).queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getByText(/No hay equipos disponibles/)).toBeInTheDocument();
  });
});

describe('NuevoServicioPage — edición de servicio', () => {
  it('precarga el servicio, deja fijo el tipo y entrega lo editado', () => {
    const onRegistrar = vi.fn();
    render(<NuevoServicioPage {...propsBase} inicial={existente} onRegistrar={onRegistrar} />);

    expect(screen.getByRole('heading', { name: 'Editar servicio' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tipo de servicio')).toBeDisabled();
    expect(screen.getByLabelText('Tipo de servicio')).toHaveValue('DRT');
    expect(screen.getByLabelText('Dosis referencial para este servicio')).toHaveValue('2 bloques por estación');

    escribir('Frecuencia', 'MENSUAL');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));

    expect(onRegistrar).toHaveBeenCalledWith({ ...existente, frecuencia: 'MENSUAL' });
  });

  it('precarga la fecha en edición y la actualiza al cambiar los días', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 0, 1, 12));
      render(<NuevoServicioPage {...propsBase} inicial={existente} />);
      const fecha = screen.getByLabelText('Fecha de vencimiento del certificado');
      expect(fecha).toHaveValue('2026-06-30');
      expect(screen.getByLabelText('Días')).toHaveValue(180);

      escribir('Días', '31');
      expect(fecha).toHaveValue('2026-02-01');
      expect(screen.getByText('Equivale a 31 días de vigencia')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('permite registrar monto del servicio y moneda opcionales (GAF-105)', () => {
    const onRegistrar = vi.fn();
    render(<NuevoServicioPage {...propsBase} onRegistrar={onRegistrar} />);
    completarAlta();
    escribir('Monto del servicio (opcional)', '750.00');
    fireEvent.change(screen.getByLabelText('Moneda'), { target: { value: 'USD' } });

    fireEvent.click(screen.getByRole('button', { name: 'Registrar servicio' }));

    expect(onRegistrar).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'DRT',
        monto: '750.00',
        moneda: 'USD',
      }),
    );
  });

  it('spec §7.3: registra observaciones del servicio opcionales, que luego ve el técnico', () => {
    const onRegistrar = vi.fn();
    render(<NuevoServicioPage {...propsBase} inicial={{ ...existente, observaciones: 'Ingreso por la puerta 3' }} onRegistrar={onRegistrar} />);
    expect(screen.getByLabelText('Observaciones del servicio (opcional)')).toHaveValue('Ingreso por la puerta 3');

    escribir('Observaciones del servicio (opcional)', 'Coordinar con vigilancia');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar servicio' }));

    expect(onRegistrar).toHaveBeenCalledWith(expect.objectContaining({ observaciones: 'Coordinar con vigilancia' }));
  });

  it('frecuencia: ofrece la visita cada 10 días (spec §2)', () => {
    render(<NuevoServicioPage {...propsBase} />);
    expect(screen.getByRole('option', { name: 'Cada 10 días' })).toHaveValue('DECADAL');
  });

  it('muestra un insumo ya elegido que el catálogo marca inactivo, para poder quitarlo', () => {
    render(<NuevoServicioPage {...propsBase} inicial={{ ...existente, insumos: ['i9'], dosis: { i9: '1 ml' } }} />);

    const retirado = screen.getByRole('checkbox', { name: 'Retirado' });
    expect(retirado).toBeChecked();
    fireEvent.click(retirado);
    expect(screen.queryByLabelText('Dosis referencial para este servicio')).not.toBeInTheDocument();
    const combo = screen.getByRole('combobox', { name: 'Agregar insumo' });
    fireEvent.change(combo, { target: { value: 'DIG-9' } });
    expect(within(combo.closest('.cb') as HTMLElement).queryByRole('option')).not.toBeInTheDocument();
  });
});

describe('NuevoServicioPage — catálogos de insumos y equipos', () => {
  it('mientras cargan avisa y no muestra listas', () => {
    render(<NuevoServicioPage {...propsBase} insumos={[]} equipos={[]} cargandoCatalogos />);

    expect(screen.getByRole('status')).toHaveTextContent('Cargando el catálogo de insumos y equipos…');
    expect(screen.queryByRole('checkbox', { name: 'Brodifacoum' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Aspersora' })).not.toBeInTheDocument();
  });

  it('si el catálogo no se puede leer (403) avisa, ofrece reintentar y no rompe el formulario', () => {
    const onReintentar = vi.fn();
    render(
      <NuevoServicioPage
        {...propsBase}
        insumos={[]}
        equipos={[]}
        errorCatalogos="No tiene permiso para realizar esta acción."
        onReintentarCatalogos={onReintentar}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar el catálogo de insumos y equipos. No tiene permiso para realizar esta acción.');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('group', { name: 'Tipo de servicio (obligatorio)' })).toBeInTheDocument();
  });

  it('en edición sin catálogo muestra los insumos y equipos ya asignados por su identificador', () => {
    render(
      <NuevoServicioPage
        {...propsBase}
        insumos={[]}
        equipos={[]}
        errorCatalogos="No tiene permiso para realizar esta acción."
        inicial={{ ...existente, insumos: ['0a1b2c3d-0000-4000-8000-000000000001'], dosis: { '0a1b2c3d-0000-4000-8000-000000000001': '1 bloque' }, equipos: ['9f8e7d6c-0000-4000-8000-000000000002'] }}
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Insumo 0a1b2c3d' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Equipo 9f8e7d6c' })).toBeChecked();
  });
});
