import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sinMarcaObligatoria } from '../pruebas/sin-marca-obligatoria';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfiguracionSeccion } from './ConfiguracionSeccion';
import { useSesion } from '../../../shared/api/sesion';
import { configuracionApi, crearEstadoApi, json, llamadasA, simularApiMantenimiento, type EstadoApi } from '../pruebas/api-mantenimiento-simulada';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';

beforeEach(() => limpiarToasts());

const fetchMock = vi.fn();

function montar(estado: EstadoApi, soloLectura = false) {
  simularApiMantenimiento(fetchMock, estado);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ConfiguracionSeccion soloLectura={soloLectura} />
    </QueryClientProvider>,
  );
}

const escribir = (etiqueta: string, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { value: valor } });

describe('ConfiguracionSeccion', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('licencia sanitaria', () => {
    const etiqueta = /PDF de la licencia sanitaria/;
    const claveAnterior = 'empresa/resolucion-sanitaria/11111111-1111-4111-8111-111111111111.pdf';
    const archivoPdf = () => new File(['%PDF-1.4'], 'licencia.pdf', { type: 'application/pdf' });

    it.each([
      { archivo: new File(['png'], 'licencia.png', { type: 'image/png' }), mensaje: 'El archivo debe ser un PDF.' },
      { archivo: new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'licencia.pdf', { type: 'application/pdf' }), mensaje: /pesa más de 10 MB/ },
    ])('rechaza archivos inválidos antes de pedir una URL', async ({ archivo, mensaje }) => {
      montar(crearEstadoApi());
      fireEvent.change(await screen.findByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { files: [archivo] } });

      expect(screen.getByRole('alert')).toHaveTextContent(mensaje);
      expect(llamadasA(fetchMock, 'POST', '/storage/upload-url')).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Guardar licencia sanitaria' })).toBeDisabled();
    });

    it('sube el PDF y guarda la clave sin exigir que se guarde el formulario del director', async () => {
      const estado = crearEstadoApi({ configuracion: configuracionApi({ director: null, resolucionSanitaria: '' }) });
      montar(estado);
      expect(await screen.findByText('Sin archivo cargado')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { files: [archivoPdf()] } });
      await screen.findByText('licencia.pdf');
      expect(screen.getByText('Pendiente')).toBeInTheDocument();
      expect(screen.getByText('Nuevo archivo seleccionado (guarde los cambios para aplicarlo)')).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'Guardar licencia sanitaria' }));

      await esperarToast('Licencia sanitaria guardada.');
      expect(screen.getByText('Archivo actual guardado')).toBeInTheDocument();
      expect(screen.queryByText('Pendiente')).toBeNull();
      expect(estado.subidos).toEqual([expect.stringMatching(/^empresa\/resolucion-sanitaria\/[\da-f-]{36}\.pdf$/)]);
      expect(llamadasA(fetchMock, 'PATCH')[0].cuerpo).toEqual({ parametros: { empresa: { resolucionSanitariaKey: estado.subidos[0] } } });
    });

    it('reemplaza y quita la licencia, conservando los demás datos de configuración', async () => {
      const empresa = { razonSocial: 'Empresa Demo', resolucionSanitariaKey: claveAnterior };
      const estado = crearEstadoApi({ configuracion: configuracionApi({ parametros: { empresa, plantilla: '2.0' } }) });
      montar(estado);
      const licencia = within(await screen.findByRole('form', { name: 'Licencia sanitaria' }));
      expect(licencia.getByText('Archivo actual guardado')).toBeInTheDocument();
      fireEvent.change(licencia.getByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { files: [archivoPdf()] } });
      await licencia.findByText('licencia.pdf');
      expect(estado.configuracion.parametros).toMatchObject({ empresa: { resolucionSanitariaKey: claveAnterior } });
      fireEvent.click(licencia.getByRole('button', { name: 'Guardar licencia sanitaria' }));
      await esperarToast('Licencia sanitaria guardada.');

      expect(estado.subidos[0]).not.toBe(claveAnterior);
      expect(estado.configuracion.parametros).toEqual({ empresa: { ...empresa, resolucionSanitariaKey: estado.subidos[0] }, plantilla: '2.0' });
      fireEvent.click(licencia.getByRole('button', { name: 'Quitar PDF' }));
      fireEvent.click(licencia.getByRole('button', { name: 'Guardar licencia sanitaria' }));
      await esperarToast('Licencia sanitaria retirada.');

      expect(licencia.queryByRole('button', { name: 'Descargar PDF' })).toBeNull();
      expect(estado.configuracion.parametros).toEqual({ empresa: { ...empresa, resolucionSanitariaKey: null }, plantilla: '2.0' });
    });

    it('descarga la licencia cargada con la URL prefirmada', async () => {
      vi.stubGlobal('URL', class extends URL {
        static createObjectURL = vi.fn(() => 'blob:licencia');
        static revokeObjectURL = vi.fn();
      });
      const descargar = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('resolucion-sanitaria.pdf');
        expect(this.href).toBe('blob:licencia');
      });
      montar(crearEstadoApi({ configuracion: configuracionApi({ parametros: { empresa: { resolucionSanitariaKey: claveAnterior } } }) }));
      fireEvent.click(await screen.findByRole('button', { name: 'Descargar PDF' }));

      await waitFor(() => expect(descargar).toHaveBeenCalledTimes(1));
      expect(llamadasA(fetchMock, 'POST', '/storage/download-url')[0].cuerpo).toEqual({ key: claveAnterior });
    });

    it('previsualiza el PDF con la sesión y libera cada URL al sustituirlo o salir', async () => {
      const crearUrl = vi.fn().mockReturnValueOnce('blob:licencia-guardada').mockReturnValueOnce('blob:licencia-pendiente');
      const revocarUrl = vi.fn();
      vi.stubGlobal('URL', class extends URL {
        static createObjectURL = crearUrl;
        static revokeObjectURL = revocarUrl;
      });
      const descargar = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      const estado = crearEstadoApi({ configuracion: configuracionApi({ parametros: { empresa: { resolucionSanitariaKey: claveAnterior } } }) });
      const { unmount } = montar(estado);
      const titulo = /Vista previa: PDF de la licencia sanitaria/;

      fireEvent.click(await screen.findByText('Ver vista previa'));
      expect(await screen.findByTitle(titulo)).toHaveAttribute('src', 'blob:licencia-guardada');
      expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/storage\/download-url$/), expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer jwt' }),
      }));
      expect(crearUrl.mock.calls[0][0]).toHaveProperty('type', 'application/pdf');
      expect(descargar).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { files: [archivoPdf()] } });
      await screen.findByText('licencia.pdf');
      expect(screen.queryByTitle(titulo)).toBeNull();
      expect(revocarUrl).toHaveBeenCalledWith('blob:licencia-guardada');
      fireEvent.click(screen.getByText('Ver vista previa'));
      expect(await screen.findByTitle(titulo)).toHaveAttribute('src', 'blob:licencia-pendiente');
      expect(llamadasA(fetchMock, 'POST', '/storage/download-url').map(({ cuerpo }) => cuerpo)).toEqual([
        { key: claveAnterior },
        { key: estado.subidos[0] },
      ]);

      unmount();
      expect(revocarUrl).toHaveBeenCalledWith('blob:licencia-pendiente');
    });
  });

  it('el Administrador ve el formulario con el Director Técnico y la resolución del API', async () => {
    montar(crearEstadoApi());

    expect(screen.getByRole('status')).toHaveTextContent('Cargando configuración…');
    expect(await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria })).toHaveValue('Ing. Director Demo');
    expect(screen.getByLabelText('N° de CIP', { normalizer: sinMarcaObligatoria })).toHaveValue('84512');
    expect(screen.getByLabelText('Resolución sanitaria de GAFER', { normalizer: sinMarcaObligatoria })).toHaveValue('0023-2024-DESA/MINSA');
  });

  it('guarda con PATCH, avisa y el servidor devuelve el director nuevo', async () => {
    montar(crearEstadoApi());
    await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria });

    escribir('Nombre completo', 'Ing. Ana Paz Soto');
    escribir('N° de CIP', '12345');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar firma y resolución' }));

    await esperarToast(/Firma y resolución guardadas/);
    expect(llamadasA(fetchMock, 'PATCH')[0].cuerpo).toEqual({
      director: { nombre: 'Ing. Ana Paz Soto', cip: '12345', firma: null },
      resolucionSanitaria: '0023-2024-DESA/MINSA',
    });
  });

  it('el CIP solo admite dígitos y se exigen de 4 a 7', async () => {
    montar(crearEstadoApi());
    await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria });

    escribir('N° de CIP', 'ab12');
    expect(screen.getByLabelText('N° de CIP', { normalizer: sinMarcaObligatoria })).toHaveValue('12');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar firma y resolución' }));

    expect(screen.getByText('El CIP debe contener entre 4 y 7 dígitos numéricos')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);
  });

  it('carga la firma como imagen, la muestra y la manda como data URL', async () => {
    montar(crearEstadoApi());
    await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria });

    fireEvent.change(screen.getByLabelText('Firma gráfica', { normalizer: sinMarcaObligatoria }), { target: { files: [new File([new Uint8Array([137, 80, 78, 71])], 'firma.png', { type: 'image/png' })] } });

    expect(await screen.findByAltText('Firma cargada del Director Técnico')).toBeInTheDocument();
    expect(screen.getByText('firma.png')).toBeInTheDocument();
    expect(screen.getByText('Reemplazar firma')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar firma y resolución' }));
    await waitFor(() => expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(1));
    expect((llamadasA(fetchMock, 'PATCH')[0].cuerpo as { director: { firma: string } }).director.firma).toMatch(/^data:image\/png;base64,/);
  });

  it('rechaza una firma que no es PNG ni JPG', async () => {
    montar(crearEstadoApi());
    await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria });

    fireEvent.change(screen.getByLabelText('Firma gráfica', { normalizer: sinMarcaObligatoria }), { target: { files: [new File(['x'], 'firma.pdf', { type: 'application/pdf' })] } });

    expect(screen.getByText('La firma debe ser una imagen PNG o JPG.')).toBeInTheDocument();
    expect(screen.queryByAltText('Firma cargada del Director Técnico')).toBeNull();
  });

  it('permite quitar la firma cargada', async () => {
    montar(crearEstadoApi({ configuracion: configuracionApi({ director: { nombre: 'Ing. Ana', cip: '12345', firma: 'data:image/png;base64,AAAA' } }) }));
    await screen.findByAltText('Firma cargada del Director Técnico');
    expect(screen.getByText('Firma guardada')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar firma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar firma y resolución' }));

    await waitFor(() => expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(1));
    expect((llamadasA(fetchMock, 'PATCH')[0].cuerpo as { director: { firma: null } }).director.firma).toBeNull();
  });

  it('muestra el error del servidor sobre su campo', async () => {
    montar(crearEstadoApi());
    const lectura = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'PATCH'
        ? json(400, { statusCode: 400, message: ['x'], errors: [{ path: 'resolucionSanitaria', message: 'Resolución no válida' }] })
        : lectura(url, init),
    );
    await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar firma y resolución' }));

    expect(await screen.findByText('Resolución no válida')).toBeInTheDocument();
  });

  it('el Supervisor solo lee: sin campos editables ni botón de guardar', async () => {
    montar(crearEstadoApi({ rol: 'SUPERVISOR' }), true);

    expect(await screen.findByText('Ing. Director Demo')).toBeInTheDocument();
    expect(screen.getByText('84512')).toBeInTheDocument();
    expect(screen.getByText('0023-2024-DESA/MINSA')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar firma y resolución' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Licencia sanitaria' })).toBeNull();
    expect(screen.getByText(/Solo el Administrador puede modificarla/)).toBeInTheDocument();
  });

  it('si la lectura falla ofrece reintentar', async () => {
    fetchMock.mockImplementationOnce(async () => json(500, { statusCode: 500 }));
    montar(crearEstadoApi());

    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no pudo completar la operación');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria })).toBeInTheDocument();
  });
});
