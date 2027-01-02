import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sinMarcaObligatoria } from '../pruebas/sin-marca-obligatoria';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MantenimientoPage } from './MantenimientoPage';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';
import { useSesion } from '../../../shared/api/sesion';
import type { Rol } from '../../auth/model/roles';
import { catalogoApi, configuracionApi, crearEstadoApi, equipoApi, insumoApi, llamadasA, personalApi, simularApiMantenimiento, type EstadoApi } from '../pruebas/api-mantenimiento-simulada';

const fetchMock = vi.fn();

function montar(rol: Rol, estado: EstadoApi = crearEstadoApi(), seccionInicial?: 'equipos' | 'insumos', nuevoInsumo?: boolean) {
  simularApiMantenimiento(fetchMock, estado);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <main className="app-shell__stage">
        <MantenimientoPage rol={rol} seccionInicial={seccionInicial} nuevoInsumo={nuevoInsumo} />
      </main>
    </QueryClientProvider>,
  );
}

const escribir = (etiqueta: string, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { value: valor } });
const pdf = (nombre: string) => new File(['%PDF-1.4'], nombre, { type: 'application/pdf' });
const irA = (seccion: string) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Secciones de mantenimiento' })).getByRole('button', { name: seccion }));

async function llenarInsumoNuevo(digesa = 'DIG-1980-SA') {
  escribir('Nombre comercial', 'Cipermetrina 25% EC');
  escribir('Principio activo', 'Cipermetrina');
  escribir('Presentación', 'LIQUIDO');
  escribir('Unidad de medida', 'ML');
  escribir('Registro DIGESA', digesa);
  escribir('Concentración', '25%');
  escribir('Dosis estándar', '10 ml/L');
  fireEvent.change(screen.getByLabelText('Ficha técnica (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('ficha.pdf')] } });
  await screen.findByText('ficha.pdf');
  fireEvent.change(screen.getByLabelText('Hoja de seguridad MSDS (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('msds.pdf')] } });
  await screen.findByText('msds.pdf');
  fireEvent.change(screen.getByLabelText('Autorización DIGESA — resolución directoral (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('resolucion.pdf')] } });
  await screen.findByText('resolucion.pdf');
}

describe('MantenimientoPage', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    limpiarToasts();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe('por rol', () => {
    it('el Administrador ve todas las secciones y abre en insumos', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ insumos: [insumoApi(1)] }));

      const nav = screen.getByRole('navigation', { name: 'Secciones de mantenimiento' });
      expect(nav.closest('.ticket-header-wrap')).toContainElement(screen.getByRole('heading', { name: 'Mantenimiento' }));
      expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Insumos', 'Equipos', 'Proveedores', 'Personal', 'Empresa y firma', 'Catálogos de texto', 'Etiquetas de códigos', 'Campos del formulario']);
      expect(await screen.findByText('Insumo 1')).toBeInTheDocument();
    });

    it('vuelve al inicio del área de contenido solo al cambiar de sección', async () => {
      montar('ADMINISTRADOR');
      const stage = screen.getByRole('main');
      const scrollTo = vi.fn();
      stage.scrollTo = scrollTo;

      irA('Insumos');
      expect(scrollTo).not.toHaveBeenCalled();
      irA('Equipos');

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
      expect(await screen.findByRole('button', { name: 'Nuevo equipo' })).toBeInTheDocument();
    });

    it('puede abrir directo en equipos (desde la alerta de mantenimiento programado del panel)', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ equipos: [equipoApi(1)] }), 'equipos');
      const nav = screen.getByRole('navigation', { name: 'Secciones de mantenimiento' });
      expect(within(nav).getByRole('button', { name: 'Equipos', current: true })).toBeInTheDocument();
    });

    it('puede abrir directo en el alta de un insumo (desde la ayuda de Inventario) y al cancelar queda en insumos', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ insumos: [insumoApi(1)] }), 'insumos', true);

      expect(screen.getByRole('heading', { name: 'Nuevo insumo' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

      const nav = screen.getByRole('navigation', { name: 'Secciones de mantenimiento' });
      expect(within(nav).getByRole('button', { name: 'Insumos', current: true })).toBeInTheDocument();
      expect(await screen.findByText('Insumo 1')).toBeInTheDocument();
    });

    it('el Supervisor no abre el alta de insumos aunque se pida', async () => {
      montar('SUPERVISOR', crearEstadoApi({ rol: 'SUPERVISOR' }), 'insumos', true);

      expect(screen.queryByRole('heading', { name: 'Nuevo insumo' })).not.toBeInTheDocument();
      const nav = screen.getByRole('navigation', { name: 'Secciones de mantenimiento' });
      expect(within(nav).getByRole('button', { name: 'Catálogos de texto', current: true })).toBeInTheDocument();
    });

    it('el Supervisor ve solo catálogos de texto y configuración, abre en catálogos y no consulta insumos, equipos, personal ni etiquetas de códigos', async () => {
      montar('SUPERVISOR', crearEstadoApi({ rol: 'SUPERVISOR', catalogos: [catalogoApi('giros', 'Giros de negocio', ['Energía'])] }));

      const nav = screen.getByRole('navigation', { name: 'Secciones de mantenimiento' });
      // §12: las etiquetas de códigos (presentaciones, tipos de equipo y de cebo) son del Administrador.
      expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Catálogos de texto', 'Empresa y firma']);
      expect(await screen.findByRole('heading', { name: 'Giros de negocio' })).toBeInTheDocument();

      irA('Empresa y firma');
      expect(await screen.findByText(/Solo el Administrador puede modificarla/)).toBeInTheDocument();
      // Solo lee la firma y la resolución: ni guarda ni ve el formulario de la empresa.
      expect(screen.queryByRole('button', { name: /^Guardar/ })).toBeNull();
      expect(screen.queryByLabelText(/Razón social/)).toBeNull();
      expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).not.toContainEqual(expect.stringMatching(/insumos|equipos|personal|catalogos-personalizados/));
    });

    it('si el API rechaza al rol (403) la sección lo dice con claridad y la página sigue usable', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ prohibido: true }));

      expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso para ver los insumos.');
      irA('Equipos');
      expect(await screen.findByText(/No tiene permiso para ver los equipos/)).toBeInTheDocument();
      irA('Empresa y firma');
      expect(await screen.findByLabelText('Nombre completo', { normalizer: sinMarcaObligatoria })).toBeInTheDocument();
    });
  });

  describe('empresa y firma', () => {
    it('reúne los tres formularios y cada botón dice qué guarda', async () => {
      montar('ADMINISTRADOR');
      irA('Empresa y firma');
      expect(await screen.findByRole('button', { name: 'Guardar datos de la empresa' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Guardar firma y resolución' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Guardar licencia sanitaria' })).toBeInTheDocument();
      expect(screen.getAllByText('Los campos con * son obligatorios.')).toHaveLength(1);
    });

    it('guardar la firma no envía ni pierde lo escrito en los datos de la empresa', async () => {
      montar('ADMINISTRADOR');
      irA('Empresa y firma');
      await screen.findByLabelText('Razón social', { normalizer: sinMarcaObligatoria });
      escribir('Razón social', 'Sin guardar todavía');
      escribir('Nombre completo', 'Ing. Ana Torres');
      escribir('N° de CIP', '12345');
      escribir('Resolución sanitaria de GAFER', '0001-2026-DESA');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar firma y resolución' }));

      await esperarToast(/Firma y resolución guardadas/);
      expect(JSON.stringify(llamadasA(fetchMock, 'PATCH', '/configuracion')[0].cuerpo)).not.toContain('Sin guardar todavía');
      expect(screen.getByLabelText('Razón social', { normalizer: sinMarcaObligatoria })).toHaveValue('Sin guardar todavía');
    });

    it('carga los datos que se imprimen en los PDF', async () => {
      const empresa = { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456786', direccion: 'Av. Unión 123', telefono: '955555555' };
      montar('ADMINISTRADOR', crearEstadoApi({ configuracion: configuracionApi({ parametros: { empresa } }) }));
      irA('Empresa y firma');

      expect(await screen.findByLabelText('Razón social', { normalizer: sinMarcaObligatoria })).toHaveValue(empresa.razonSocial);
      expect(screen.getByLabelText('RUC', { normalizer: sinMarcaObligatoria })).toHaveValue(empresa.ruc);
      expect(screen.getByLabelText('Dirección', { normalizer: sinMarcaObligatoria })).toHaveValue(empresa.direccion);
      expect(screen.getByLabelText('Teléfono', { normalizer: sinMarcaObligatoria })).toHaveValue(empresa.telefono);
    });

    it('permite cargar la empresa desde cero y exige un RUC de 11 dígitos', async () => {
      montar('ADMINISTRADOR');
      irA('Empresa y firma');
      expect(await screen.findByLabelText('Razón social', { normalizer: sinMarcaObligatoria })).toHaveValue('');
      const ruc = screen.getByLabelText('RUC', { normalizer: sinMarcaObligatoria });
      expect(ruc).toHaveValue('');
      expect(ruc).toHaveAttribute('maxlength', '11');
      escribir('Razón social', ' Saneamiento Andino S.A.C. ');
      escribir('RUC', '2012345678X');
      const guardar = screen.getByRole('button', { name: 'Guardar datos de la empresa' });
      fireEvent.click(guardar);

      expect(screen.getByLabelText('RUC', { normalizer: sinMarcaObligatoria })).toHaveAccessibleDescription('El RUC tiene 11 dígitos, sin letras ni espacios');
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'RUC' })).toHaveFocus());
      expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);

      escribir('RUC', '20123456786');
      escribir('Dirección', 'Av. Unión 123');
      escribir('Teléfono', '95555555');
      fireEvent.click(guardar);
      const telefono = screen.getByRole('textbox', { name: 'Teléfono' });
      expect(telefono).toHaveAccessibleDescription(/teléfono de 9 dígitos/);
      await waitFor(() => expect(telefono).toHaveFocus());
      expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);

      escribir('Teléfono', '054 421 580');
      fireEvent.click(guardar);

      await esperarToast('Datos de la empresa guardados.');
      expect(llamadasA(fetchMock, 'PATCH', '/configuracion')[0].cuerpo).toEqual({
        parametros: { empresa: { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456786', direccion: 'Av. Unión 123', telefono: '054 421 580' } },
      });
    });
  });

  describe('insumos', () => {
    it('crea un insumo: sube la ficha, la MSDS y la autorización DIGESA, lo guarda con sus claves y vuelve a la lista', async () => {
      const estado = crearEstadoApi();
      montar('ADMINISTRADOR', estado);

      fireEvent.click(await screen.findByRole('button', { name: 'Nuevo insumo' }));
      await llenarInsumoNuevo();
      fireEvent.click(screen.getByRole('button', { name: 'Registrar insumo' }));

      await esperarToast('Insumo registrado.');
      expect(screen.getByText('Cipermetrina 25% EC')).toBeInTheDocument();
      const [alta] = llamadasA(fetchMock, 'POST', '/insumos');
      expect(alta.cuerpo).toMatchObject({
        nombreComercial: 'Cipermetrina 25% EC',
        presentacion: 'LIQUIDO',
        unidadMedida: 'ML',
        proveedor: null,
        fichaTecnicaKey: expect.stringMatching(/^insumos\/ficha-tecnica\/.+\.pdf$/),
        hojaMsdsKey: expect.stringMatching(/^insumos\/hoja-msds\/.+\.pdf$/),
        resolucionKey: expect.stringMatching(/^insumos\/resolucion-directoral\/.+\.pdf$/),
      });
      expect(estado.subidos).toHaveLength(3);
      expect(estado.subidos).toContain((alta.cuerpo as { fichaTecnicaKey: string }).fichaTecnicaKey);
    });

    it('un registro DIGESA repetido (409) se marca en su campo y permite corregirlo', async () => {
      const estado = crearEstadoApi({ insumos: [insumoApi(1, { registroDigesa: 'DIG-1980-SA' })] });
      montar('ADMINISTRADOR', estado);

      fireEvent.click(await screen.findByRole('button', { name: 'Nuevo insumo' }));
      await llenarInsumoNuevo('DIG-1980-SA');
      fireEvent.click(screen.getByRole('button', { name: 'Registrar insumo' }));

      expect(await screen.findByText('Ya existe un insumo con ese registro DIGESA.')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Nuevo insumo' })).toBeInTheDocument();

      escribir('Registro DIGESA', 'DIG-2000-SA');
      fireEvent.click(screen.getByRole('button', { name: 'Registrar insumo' }));

      await esperarToast('Insumo registrado.');
      expect(estado.insumos).toHaveLength(2);
    });

    it('edita un insumo: precarga el formulario, guarda el cambio y lo muestra en la lista', async () => {
      const estado = crearEstadoApi({ insumos: [insumoApi(1)] });
      montar('ADMINISTRADOR', estado);

      fireEvent.click(await screen.findByRole('button', { name: 'Editar insumo Insumo 1' }));
      expect(screen.getByRole('heading', { name: 'Editar insumo' })).toBeInTheDocument();
      expect(screen.getByLabelText('Registro DIGESA', { normalizer: sinMarcaObligatoria })).toHaveValue('DIG-1');
      escribir('Dosis estándar', '2 bloques por estación');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      await esperarToast('Insumo actualizado.');
      // El insumo editado vuelve primero y resaltado; la dosis está en su detalle (A4).
      const fila = (await screen.findByText('Insumo 1')).closest('tr') as HTMLElement;
      expect(fila).toHaveClass('dt__fila--nueva');
      fireEvent.click(within(fila).getByRole('button', { name: 'Ver detalle de Insumo 1' }));
      expect(screen.getByText('2 bloques por estación')).toBeInTheDocument();
      const [cambio] = llamadasA(fetchMock, 'PATCH');
      expect(cambio.url).toMatch(/\/insumos\/00000000-0000-4000-8000-000000000001$/);
      expect(cambio.cuerpo).toMatchObject({ dosisEstandar: '2 bloques por estación', fichaTecnicaKey: 'insumos/ficha-tecnica/1.pdf' });
    });

    it('al editar no deja repetir el registro DIGESA de otro insumo (el API no lo revisa en la edición)', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ insumos: [insumoApi(1), insumoApi(2)] }));

      fireEvent.click(await screen.findByRole('button', { name: 'Editar insumo Insumo 2' }));
      escribir('Registro DIGESA', 'DIG-1');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(await screen.findByText('Ya existe un insumo con ese registro DIGESA.')).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'PATCH')).toHaveLength(0);
    });

    it('cancelar el formulario vuelve a la lista sin guardar nada', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ insumos: [insumoApi(1)] }));

      fireEvent.click(await screen.findByRole('button', { name: 'Nuevo insumo' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(await screen.findByText('Insumo 1')).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST')).toHaveLength(0);
    });

    it('si la subida del PDF falla muestra el error y el reintento deja guardar', async () => {
      const estado = crearEstadoApi({ insumos: [insumoApi(1)], fallosDeSubida: 1 });
      montar('ADMINISTRADOR', estado);

      fireEvent.click(await screen.findByRole('button', { name: 'Editar insumo Insumo 1' }));
      fireEvent.change(screen.getByLabelText('Ficha técnica (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('nueva.pdf')] } });

      expect(await screen.findByText(/No se pudo subir el archivo/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
      await screen.findByText('nueva.pdf');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      await esperarToast('Insumo actualizado.');
      expect(estado.insumos[0].fichaTecnicaKey).toMatch(/^insumos\/ficha-tecnica\/.+\.pdf$/);
      expect(estado.insumos[0].fichaTecnicaKey).not.toBe('insumos/ficha-tecnica/1.pdf');
    });
  });

  describe('personal', () => {
    it('registra a una persona y la muestra primera y resaltada en la lista, avisando que la clave se asigna después', async () => {
      // 20 personas ya registradas: por apellido, la nueva quedaría en la segunda página.
      const estado = crearEstadoApi({ personal: Array.from({ length: 20 }, (_, i) => personalApi(i + 1, { apellidos: `Aguilar ${i + 1}` })) });
      montar('ADMINISTRADOR', estado);

      irA('Personal');
      fireEvent.click(await screen.findByRole('button', { name: 'Nueva persona' }));
      expect(screen.getByText(/La contraseña se asigna después de guardar/)).toBeInTheDocument();
      escribir('DNI', '45892312');
      escribir('Nombres', 'Marco Antonio');
      escribir('Apellidos', 'Ponce Quispe');
      escribir('Cargo', 'TECNICO_OPERADOR');
      escribir('Teléfono', '958123456');
      fireEvent.click(screen.getByRole('button', { name: 'Registrar persona' }));

      await esperarToast('Persona registrada.');
      expect(screen.queryByText('Persona registrada.')).toBeNull();
      const fila = (await screen.findByText('Marco Antonio Ponce Quispe')).closest('tr') as HTMLElement;
      expect(fila).toHaveClass('dt__fila--nueva');
      expect(within(screen.getByRole('table', { name: 'Personal' })).getAllByRole('row')[1]).toBe(fila);
      expect(within(fila).getByText('Técnico Operador')).toBeInTheDocument();
      expect(llamadasA(fetchMock, 'POST', '/personal')[0].cuerpo).toEqual({
        dni: '45892312',
        nombres: 'Marco Antonio',
        apellidos: 'Ponce Quispe',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        usuario: null,
      });
    });

    it('edita a una persona y la lista muestra el cambio', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ personal: [personalApi(1), personalApi(2)] }));

      irA('Personal');
      fireEvent.click(await screen.findByRole('button', { name: 'Editar a Nombre1 Apellido1' }));
      escribir('Teléfono', '999888777');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar persona' }));

      await esperarToast('Datos de la persona actualizados.');
      expect(screen.getByText('999888777')).toBeInTheDocument();
    });
  });

  describe('catálogos de texto', () => {
    it('el Administrador agrega un texto y queda guardado en el servidor', async () => {
      const estado = crearEstadoApi({ catalogos: [catalogoApi('giros', 'Giros de negocio', ['Energía'])] });
      montar('ADMINISTRADOR', estado);

      irA('Catálogos de texto');
      fireEvent.change(await screen.findByLabelText('Nuevo texto en Giros de negocio', { normalizer: sinMarcaObligatoria }), { target: { value: 'Minería' } });
      fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

      expect(await screen.findByText('Minería')).toBeInTheDocument();
      expect(estado.catalogos[0].items).toEqual(['Energía', 'Minería']);
    });
  });

  describe('equipos', () => {
    it('crea un equipo con los datos obligatorios y aparece operativo en la lista', async () => {
      const estado = crearEstadoApi();
      montar('ADMINISTRADOR', estado);

      irA('Equipos');
      fireEvent.click(await screen.findByRole('button', { name: 'Nuevo equipo' }));
      escribir('Código interno', 'eq-031');
      escribir('Nombre del equipo', 'Detector de humedad');
      escribir('Tipo de equipo', 'MEDICION');
      fireEvent.click(screen.getByRole('button', { name: 'Registrar equipo' }));

      await esperarToast('Equipo registrado.');
      const fila = screen.getByText('Detector de humedad').closest('tr') as HTMLElement;
      expect(within(fila).getByText('EQ-031')).toBeInTheDocument();
      expect(within(fila).getByRole('combobox')).toHaveDisplayValue('Operativo');
      expect(llamadasA(fetchMock, 'POST', '/equipos')[0].cuerpo).toMatchObject({ codigoInterno: 'EQ-031', tipo: 'MEDICION', marcaModelo: null });
    });

    it('un código interno repetido (409) se marca en su campo', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ equipos: [equipoApi(1, { codigoInterno: 'EQ-031' })] }));

      irA('Equipos');
      fireEvent.click(await screen.findByRole('button', { name: 'Nuevo equipo' }));
      escribir('Código interno', 'EQ-031');
      escribir('Nombre del equipo', 'Detector de humedad');
      escribir('Tipo de equipo', 'MEDICION');
      fireEvent.click(screen.getByRole('button', { name: 'Registrar equipo' }));

      expect(await screen.findByText('Ya existe un equipo con ese código interno.')).toBeInTheDocument();
    });

    it('edita un equipo y lo muestra actualizado', async () => {
      montar('ADMINISTRADOR', crearEstadoApi({ equipos: [equipoApi(1)] }));

      irA('Equipos');
      fireEvent.click(await screen.findByRole('button', { name: 'Editar equipo Equipo 1' }));
      escribir('Marca y modelo (opcional)', 'Modelo XP-20');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar equipo' }));

      await esperarToast('Equipo actualizado.');
      expect(screen.getByText('Modelo XP-20')).toBeInTheDocument();
    });

    it('al volver de un formulario conserva la sección en la que estaba', async () => {
      montar('ADMINISTRADOR');

      irA('Equipos');
      fireEvent.click(await screen.findByRole('button', { name: 'Nuevo equipo' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

      await waitFor(() => expect(screen.getByRole('button', { name: 'Nuevo equipo' })).toBeInTheDocument());
    });
  });
});
