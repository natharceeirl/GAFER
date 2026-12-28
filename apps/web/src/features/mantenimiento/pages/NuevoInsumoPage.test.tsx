import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sinMarcaObligatoria } from '../pruebas/sin-marca-obligatoria';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuevoInsumoPage } from './NuevoInsumoPage';
import { useSesion } from '../../../shared/api/sesion';
import { FICHA_TECNICA_VACIA, type DatosInsumo } from '../model/insumo-mapper';

const fetchMock = vi.fn();
const URL_SUBIDA = 'http://localhost:9000/gafer-docs/pdf?firma=1';

function json(status: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

const inicial: DatosInsumo = {
  nombreComercial: 'Brodifacoum 0.005% bloque',
  principioActivo: 'Brodifacoum',
  presentacion: 'BLOQUE',
  unidadMedida: 'BLOQUE',
  registroDigesa: 'DIG-2451-SA',
  concentracion: '0.005%',
  dosisEstandar: '1 bloque por estación',
  proveedor: '',
  fichaTecnicaKey: 'insumos/ficha-tecnica/a.pdf',
  hojaMsdsKey: 'insumos/hoja-msds/b.pdf',
  resolucionKey: '',
  ...FICHA_TECNICA_VACIA,
};

const onRegistrar = vi.fn();
const onCancelar = vi.fn();

function montar(props: Partial<Parameters<typeof NuevoInsumoPage>[0]> = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <NuevoInsumoPage onRegistrar={onRegistrar} onCancelar={onCancelar} {...props} />
    </QueryClientProvider>,
  );
}

const escribir = (etiqueta: string, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta, { normalizer: sinMarcaObligatoria }), { target: { value: valor } });
const pdf = (nombre: string) => new File(['%PDF-1.4'], nombre, { type: 'application/pdf' });
const catalogosPersonalizados = {
  'presentaciones-insumo': [
    { codigo: 'ESPUMA_2', etiqueta: 'Espuma', activo: true },
    { codigo: 'PARCHES', etiqueta: 'Parches', activo: false },
    { codigo: 'X', etiqueta: 'Código demasiado corto', activo: true },
  ],
};

describe('NuevoInsumoPage', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    onRegistrar.mockReset();
    onCancelar.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/catalogos-personalizados')) return json(200, catalogosPersonalizados);
      if (url === URL_SUBIDA) return new Response(null, { status: 200 });
      return json(201, { key: 'k', uploadUrl: URL_SUBIDA, bucket: 'b', expiresInSeconds: 900 });
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe('alta', () => {
    it('al intentar registrar con el formulario vacío marca los campos obligatorios y no envía', () => {
      montar();

      fireEvent.click(screen.getByRole('button', { name: 'Registrar insumo' }));

      expect(screen.getByRole('heading', { name: 'Nuevo insumo' })).toBeInTheDocument();
      expect(screen.getByText(/Hay 10 campos por corregir/)).toBeInTheDocument();
      expect(screen.getByText('Cargue la ficha técnica en formato PDF.')).toBeInTheDocument();
      expect(screen.getByText('Cargue la hoja MSDS en formato PDF.')).toBeInTheDocument();
      expect(screen.getByText('Cargue la autorización DIGESA (resolución directoral) en formato PDF.')).toBeInTheDocument();
      expect(onRegistrar).not.toHaveBeenCalled();
    });

    it('registra un insumo con presentación personalizada y los PDF subidos', async () => {
      montar();
      escribir('Nombre comercial', 'Cipermetrina 25% EC');
      escribir('Principio activo', 'Cipermetrina');
      const presentaciones = within(screen.getByLabelText('Presentación', { normalizer: sinMarcaObligatoria }));
      expect(await presentaciones.findByRole('option', { name: 'Espuma' })).toHaveValue('ESPUMA_2');
      expect(presentaciones.getByRole('option', { name: 'Líquido' })).toHaveValue('LIQUIDO');
      expect(presentaciones.queryByRole('option', { name: 'Parches' })).not.toBeInTheDocument();
      expect(presentaciones.queryByRole('option', { name: 'Código demasiado corto' })).not.toBeInTheDocument();
      escribir('Presentación', 'ESPUMA_2');
      expect(screen.queryByRole('group', { name: 'Unidades sugeridas' })).not.toBeInTheDocument();
      escribir('Unidad de medida', 'ML');
      escribir('Registro DIGESA', 'DIG-1980-SA');
      escribir('Concentración', '25%');
      escribir('Dosis estándar', '10 ml/L');
      fireEvent.change(screen.getByLabelText('Ficha técnica (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('ficha.pdf')] } });
      await screen.findByText('Archivo cargado: ficha.pdf');
      fireEvent.change(screen.getByLabelText('Hoja de seguridad MSDS (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('msds.pdf')] } });
      await screen.findByText('Archivo cargado: msds.pdf');
      fireEvent.change(screen.getByLabelText('Autorización DIGESA — resolución directoral (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('resolucion.pdf')] } });
      await screen.findByText('Archivo cargado: resolucion.pdf');

      fireEvent.click(screen.getByRole('button', { name: 'Registrar insumo' }));

      // Bajo carga (CI) el envío puede llegar después del clic: se espera en lugar de exigirlo al instante.
      await waitFor(() => expect(onRegistrar).toHaveBeenCalledTimes(1));
      expect(onRegistrar.mock.calls[0][0]).toMatchObject({
        nombreComercial: 'Cipermetrina 25% EC',
        presentacion: 'ESPUMA_2',
        unidadMedida: 'ML',
        registroDigesa: 'DIG-1980-SA',
        proveedor: '',
        fichaTecnicaKey: expect.stringMatching(/^insumos\/ficha-tecnica\//),
        hojaMsdsKey: expect.stringMatching(/^insumos\/hoja-msds\//),
        resolucionKey: expect.stringMatching(/^insumos\/resolucion-directoral\//),
      });
    });

    it('las listas de presentación y unidad usan las etiquetas de pantalla, no los códigos', () => {
      montar();
      const presentaciones = within(screen.getByLabelText('Presentación', { normalizer: sinMarcaObligatoria })).getAllByRole('option').map((o) => o.textContent);
      expect(presentaciones).toContain('Líquido');
      expect(presentaciones).not.toContain('LIQUIDO');
      expect(within(screen.getByLabelText('Unidad de medida', { normalizer: sinMarcaObligatoria })).getByRole('option', { name: 'Mililitros (ml)' })).toHaveValue('ML');
    });

    it.each([
      { presentacion: 'LIQUIDO', sugeridas: ['ML', 'L'] },
      { presentacion: 'POLVO', sugeridas: ['G', 'KG', 'UNIDAD'] },
      { presentacion: 'BLOQUE', sugeridas: ['G', 'KG', 'UNIDAD'] },
      { presentacion: 'GEL', sugeridas: ['G', 'KG', 'UNIDAD'] },
    ])('sugiere unidades para $presentacion y conserva todas las opciones', ({ presentacion, sugeridas }) => {
      montar();
      escribir('Presentación', presentacion);
      const unidad = within(screen.getByLabelText('Unidad de medida', { normalizer: sinMarcaObligatoria }));
      const opciones = (grupo: string) => within(unidad.getByRole('group', { name: grupo }))
        .getAllByRole<HTMLOptionElement>('option').map((opcion) => opcion.value);

      expect(opciones('Unidades sugeridas')).toEqual(sugeridas);
      expect([...opciones('Unidades sugeridas'), ...opciones('Otras unidades')].sort()).toEqual(['BLOQUE', 'G', 'KG', 'L', 'ML', 'SOBRE', 'UNIDAD']);
    });

    it('no deja guardar mientras se sube un PDF', async () => {
      let terminar = () => {};
      fetchMock.mockImplementation(async (url: string) => {
        if (url === URL_SUBIDA) {
          await new Promise<void>((resolver) => (terminar = resolver));
          return new Response(null, { status: 200 });
        }
        return json(201, { key: 'k', uploadUrl: URL_SUBIDA, bucket: 'b', expiresInSeconds: 900 });
      });
      montar({ inicial });

      fireEvent.change(screen.getByLabelText('Ficha técnica (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('nueva.pdf')] } });

      await screen.findByText('Subiendo nueva.pdf…');
      expect(screen.getByRole('button', { name: 'Guardar insumo' })).toBeDisabled();
      terminar();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar insumo' })).toBeEnabled());
    });

    it('cancelar vuelve sin guardar', () => {
      montar();
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(onCancelar).toHaveBeenCalled();
    });
  });

  describe('edición', () => {
    it('precarga y conserva una presentación personalizada al editar el insumo', async () => {
      const insumo = { ...inicial, presentacion: 'ESPUMA_2' };
      montar({ inicial: insumo });

      const presentacion = screen.getByLabelText('Presentación', { normalizer: sinMarcaObligatoria });
      expect(await within(presentacion).findByRole('option', { name: 'Espuma' })).toBeInTheDocument();
      expect(presentacion).toHaveValue('ESPUMA_2');
      escribir('Concentración', '0.01%');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(onRegistrar).toHaveBeenCalledWith({ ...insumo, concentracion: '0.01%' });
    });

    it('permite conservar una unidad de otras unidades después de cambiar la presentación', () => {
      montar({ inicial });
      escribir('Presentación', 'LIQUIDO');

      expect(screen.getByLabelText('Unidad de medida', { normalizer: sinMarcaObligatoria })).toHaveValue('BLOQUE');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));
      expect(onRegistrar).toHaveBeenCalledWith({ ...inicial, presentacion: 'LIQUIDO' });
    });

    it('precarga los datos del insumo y guarda los cambios', () => {
      montar({ inicial });

      expect(screen.getByRole('heading', { name: 'Editar insumo' })).toBeInTheDocument();
      expect(screen.getByLabelText('Nombre comercial', { normalizer: sinMarcaObligatoria })).toHaveValue('Brodifacoum 0.005% bloque');
      expect(screen.getByLabelText('Presentación', { normalizer: sinMarcaObligatoria })).toHaveValue('BLOQUE');
      expect(screen.getAllByText('Archivo cargado.')).toHaveLength(2);

      escribir('Concentración', '0.01%');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(onRegistrar).toHaveBeenCalledWith({ ...inicial, concentracion: '0.01%' });
    });

    it('spec §7.4: un insumo antiguo sin autorización DIGESA muestra el aviso, se guarda igual y permite adjuntarla', async () => {
      montar({ inicial });
      expect(screen.getByText('Falta la autorización DIGESA (resolución directoral). Adjúntela para completar la ficha.')).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Autorización DIGESA — resolución directoral (PDF)', { normalizer: sinMarcaObligatoria }), { target: { files: [pdf('rd.pdf')] } });
      await screen.findByText('Archivo cargado: rd.pdf');
      expect(screen.queryByText(/Falta la autorización DIGESA/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));
      expect(onRegistrar.mock.calls[0][0].resolucionKey).toMatch(/^insumos\/resolucion-directoral\//);
    });
  });

  describe('ficha técnica (datos ficticios)', () => {
    it('edita el registro sanitario, la seguridad y los ingredientes activos y los entrega al guardar', () => {
      montar({ inicial });

      escribir('Resolución de registro', 'R.D. N° 0000-2026/DEMO');
      escribir('Vencimiento del registro', '2029-06-20');
      escribir('Categoría toxicológica (OMS)', 'II');
      escribir('Antídoto', 'Tratamiento sintomático (demo)');
      escribir('Período de reingreso', '2 a 4 horas');
      escribir('Titular del registro', 'Titular Demo S.A.C.');
      escribir('Formulación', 'Concentrado Emulsionable (EC)');
      escribir('Grupo químico', 'Grupo Demo');
      escribir('Modo de acción (IRAC / RRAC)', 'IRAC 0Z (demo)');
      escribir('Clase de uso', 'Uso industrial');
      escribir('Presentaciones comerciales', '1 L, 4 L');
      fireEvent.click(screen.getByRole('button', { name: 'Agregar ingrediente activo' }));
      escribir('Ingrediente activo 1', 'Ingrediente Demo A');
      escribir('Concentración del ingrediente 1', '20%');
      fireEvent.click(screen.getByRole('button', { name: 'Agregar ingrediente activo' }));
      escribir('Ingrediente activo 2', 'Sinergista Demo');
      escribir('Concentración del ingrediente 2', '2%');

      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(onRegistrar).toHaveBeenCalledWith({
        ...inicial,
        resolucionRegistro: 'R.D. N° 0000-2026/DEMO',
        fechaVencimientoRegistro: '2029-06-20',
        categoriaToxicologica: 'II',
        antidoto: 'Tratamiento sintomático (demo)',
        periodoReingreso: '2 a 4 horas',
        titularRegistro: 'Titular Demo S.A.C.',
        formulacion: 'Concentrado Emulsionable (EC)',
        grupoQuimico: 'Grupo Demo',
        modoAccion: 'IRAC 0Z (demo)',
        claseUso: 'Uso industrial',
        presentacionesComerciales: '1 L, 4 L',
        ingredientesActivos: [
          { nombre: 'Ingrediente Demo A', concentracion: '20%' },
          { nombre: 'Sinergista Demo', concentracion: '2%' },
        ],
      });
    });

    it('la categoría toxicológica muestra las clases OMS con su grado de peligro', () => {
      montar();
      const opciones = within(screen.getByLabelText('Categoría toxicológica (OMS)', { normalizer: sinMarcaObligatoria })).getAllByRole('option').map((o) => o.textContent);
      expect(opciones).toEqual(['Sin dato', 'Ia — Extremadamente peligroso', 'Ib — Altamente peligroso', 'II — Moderadamente peligroso', 'III — Ligeramente peligroso', 'U — Improbable que presente peligro agudo']);
    });

    it('precarga la ficha y permite quitar un ingrediente', () => {
      montar({
        inicial: {
          ...inicial,
          categoriaToxicologica: 'III',
          antidoto: 'Vitamina K1 (demo)',
          ingredientesActivos: [
            { nombre: 'Ingrediente Demo A', concentracion: '20%' },
            { nombre: 'Sinergista Demo', concentracion: '2%' },
          ],
        },
      });
      expect(screen.getByLabelText('Categoría toxicológica (OMS)', { normalizer: sinMarcaObligatoria })).toHaveValue('III');
      expect(screen.getByLabelText('Antídoto', { normalizer: sinMarcaObligatoria })).toHaveValue('Vitamina K1 (demo)');

      fireEvent.click(screen.getByRole('button', { name: 'Quitar ingrediente activo 1' }));
      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(onRegistrar.mock.calls[0][0].ingredientesActivos).toEqual([{ nombre: 'Sinergista Demo', concentracion: '2%' }]);
    });

    it('un texto más largo que lo que admite la base no deja guardar y muestra el límite en su campo', () => {
      montar({ inicial });
      escribir('Formulación', 'x'.repeat(151));
      escribir('Clase de uso', 'x'.repeat(251));

      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(screen.getByText('Admite hasta 150 caracteres')).toBeInTheDocument();
      expect(screen.getByText('Admite hasta 250 caracteres')).toBeInTheDocument();
      expect(onRegistrar).not.toHaveBeenCalled();
    });

    it('un ingrediente a medio llenar no deja guardar y explica qué falta', () => {
      montar({ inicial });
      fireEvent.click(screen.getByRole('button', { name: 'Agregar ingrediente activo' }));
      escribir('Ingrediente activo 1', 'Ingrediente Demo A');

      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(screen.getByText('Complete el nombre y la concentración de cada ingrediente activo.')).toBeInTheDocument();
      expect(onRegistrar).not.toHaveBeenCalled();
    });
  });

  describe('registro DIGESA repetido', () => {
    it('lo marca antes de enviar si otro insumo del catálogo ya lo tiene', () => {
      montar({ inicial, registrosExistentes: ['DIG-1980-SA'] });
      escribir('Registro DIGESA', 'dig-1980-sa');

      fireEvent.click(screen.getByRole('button', { name: 'Guardar insumo' }));

      expect(screen.getByText('Ya existe un insumo con ese registro DIGESA.')).toBeInTheDocument();
      expect(onRegistrar).not.toHaveBeenCalled();
    });
  });

  describe('servidor', () => {
    it('muestra los errores del servidor sobre su campo y los quita al corregirlo', () => {
      const { rerender } = montar({ inicial, erroresServidor: { registroDigesa: 'Ya existe un insumo con ese registro DIGESA.' } });

      expect(screen.getByText('Ya existe un insumo con ese registro DIGESA.')).toBeInTheDocument();
      expect(screen.getByLabelText('Registro DIGESA', { normalizer: sinMarcaObligatoria })).toHaveAttribute('aria-invalid', 'true');

      escribir('Registro DIGESA', 'DIG-9999-SA');
      expect(screen.queryByText('Ya existe un insumo con ese registro DIGESA.')).toBeNull();
      rerender(<></>);
    });

    it('muestra el error general y bloquea los botones mientras guarda', () => {
      montar({ inicial, enviando: true, errorGeneral: 'No se pudo conectar con el servidor.' });

      expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
      expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    });
  });
});
