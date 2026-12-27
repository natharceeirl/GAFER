import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BandejaAprobacionPage } from './BandejaAprobacionPage';
import { useSesion } from '../../../shared/api/sesion';
import { json, resumenApi, simularApiDocumentos } from '../pruebas/api-documentos-simulada';

const fetchMock = vi.fn();
const onAbrir = vi.fn();

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <BandejaAprobacionPage onAbrirDocumento={onAbrir} />
    </QueryClientProvider>,
  );
}

const otro = resumenApi({
  id: 'd2222222-2222-4222-8222-222222222222',
  codigo: 'REPORTE-KAPPA-003-2026',
  tipo: 'REPORTE',
  estado: 'APROBADO',
  proyecto: null,
  fecha: '2026-11-20',
  pdfEstado: 'GENERADO',
});

describe('BandejaAprobacionPage', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    onAbrir.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const filaDe = async (codigo: string) => (await screen.findByText(codigo)).closest('tr') as HTMLElement;

  it('muestra los documentos reales con cliente, sede, tipo, estado, fecha y PDF', async () => {
    simularApiDocumentos(fetchMock, { lista: [otro, resumenApi()] });
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando documentos…');
    const fila = await filaDe('INFORME-KAPPA-014-2026');
    // Mismo nombre que en el menú: «Documentos».
    expect(screen.getByRole('heading', { name: 'Documentos' })).toBeInTheDocument();
    expect(within(fila).getByText(/Kappa Renovación S\.A\./)).toBeInTheDocument();
    expect(within(fila).getByText(/Planta Chilca/)).toBeInTheDocument();
    expect(within(fila).getByText('Informe')).toBeInTheDocument();
    expect(within(fila).getByText('En revisión')).toBeInTheDocument();
    expect(within(fila).getByText('24 nov 2026')).toBeInTheDocument();
    expect(within(fila).getByText('Pendiente')).toBeInTheDocument();
    expect(within(await filaDe('REPORTE-KAPPA-003-2026')).getByText('Generado')).toBeInTheDocument();
    expect(screen.getByText(/Sin sede/)).toBeInTheDocument();
    expect(screen.getByText('1 en revisión')).toBeInTheDocument();
    const tabla = within(screen.getByRole('table', { name: 'Documentos' }));
    const fecha = tabla.getByRole('columnheader', { name: 'Fecha' });
    expect(fecha).toHaveAttribute('aria-sort', 'descending');
    expect(tabla.getAllByRole('row')[1]).toBe(fila);
    fireEvent.click(within(fecha).getByRole('button', { name: 'Fecha' }));
    expect(fecha).toHaveAttribute('aria-sort', 'ascending');
    expect(tabla.getAllByRole('row')[2]).toBe(fila);
  });

  it('un documento en revisión aún no tiene número: lo dice en vez de dejar la celda vacía (spec §2)', async () => {
    simularApiDocumentos(fetchMock, { lista: [resumenApi({ codigo: null, numeroCorrelativo: null }), otro] });
    montar();

    const fila = await filaDe('Sin número (se asigna al aprobar)');
    expect(within(fila).getByText('En revisión')).toBeInTheDocument();
    expect(within(fila).getByRole('button', { name: 'Abrir documento sin número' })).toBeInTheDocument();
    expect(screen.queryByText(/null/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en la tabla' }), { target: { value: 'sin numero' } });
    expect(fila).toBeInTheDocument();
    expect(screen.queryByText('REPORTE-KAPPA-003-2026')).not.toBeInTheDocument();
  });

  it('los chips de estado muestran cuántos hay y filtran la tabla', async () => {
    simularApiDocumentos(fetchMock, { lista: [resumenApi(), otro] });
    montar();
    await screen.findByText('INFORME-KAPPA-014-2026');

    const chips = screen.getByRole('group', { name: 'Filtrar por estado' });
    expect(within(chips).getByRole('button', { name: 'Todos 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(chips).getByRole('button', { name: 'En revisión 1' })).toBeInTheDocument();
    expect(within(chips).getByRole('button', { name: 'Observados 0' })).toBeInTheDocument();
    expect(within(chips).getByRole('button', { name: 'Enviados 0' })).toBeInTheDocument();

    fireEvent.click(within(chips).getByRole('button', { name: 'Aprobados 1' }));
    expect(within(chips).getByRole('button', { name: 'Aprobados 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('INFORME-KAPPA-014-2026')).toBeNull();
    expect(screen.getByText('REPORTE-KAPPA-003-2026')).toBeInTheDocument();

    fireEvent.click(within(chips).getByRole('button', { name: 'Observados 0' }));
    expect(screen.getByText('Ningún documento coincide con los filtros.')).toBeInTheDocument();
  });

  it('abre con el filtro inicial (p. ej. «En revisión» desde el panel)', async () => {
    simularApiDocumentos(fetchMock, { lista: [resumenApi(), otro] });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BandejaAprobacionPage onAbrirDocumento={onAbrir} filtroInicial="ENVIADO_A_REVISION" />
      </QueryClientProvider>,
    );
    await screen.findByText('INFORME-KAPPA-014-2026');
    expect(screen.getByRole('button', { name: 'En revisión 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('REPORTE-KAPPA-003-2026')).toBeNull();
  });

  it('combina los filtros de tipo, cliente y fechas con la búsqueda de la tabla', async () => {
    const sigma = resumenApi({
      id: 'd3333333-3333-4333-8333-333333333333',
      codigo: 'CERTIFICADO-SIGMA-001-2026',
      tipo: 'CERTIFICADO',
      clienteId: 'b2222222-2222-4222-8222-222222222222',
      cliente: 'Sigma Alimentos S.A.C.',
      proyecto: 'Almacén Lurín',
      fecha: '2026-12-01',
    });
    simularApiDocumentos(fetchMock, { lista: [resumenApi(), otro, sigma] });
    montar();
    await screen.findByText('INFORME-KAPPA-014-2026');
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'CERTIFICADO' } });
    expect(screen.getByText('CERTIFICADO-SIGMA-001-2026')).toBeInTheDocument();
    expect(screen.queryByText('INFORME-KAPPA-014-2026')).toBeNull();
    // Los conteos siguen a los demás filtros.
    expect(screen.getByRole('button', { name: 'Todos 1' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getByText('INFORME-KAPPA-014-2026')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: 'b2222222-2222-4222-8222-222222222222' } });
    expect(screen.queryByText('INFORME-KAPPA-014-2026')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-21' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-11-30' } });
    expect(screen.getByText('INFORME-KAPPA-014-2026')).toBeInTheDocument();
    expect(screen.queryByText('REPORTE-KAPPA-003-2026')).toBeNull();
    expect(screen.queryByText('CERTIFICADO-SIGMA-001-2026')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en la tabla' }), { target: { value: '  ALMACEN lurin ' } });
    expect(screen.getByText('CERTIFICADO-SIGMA-001-2026')).toBeInTheDocument();
    expect(screen.queryByText('INFORME-KAPPA-014-2026')).toBeNull();
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'INFORME' } });
    expect(screen.getByText('Ningún documento coincide con los filtros.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(screen.getByText('INFORME-KAPPA-014-2026')).toBeInTheDocument();
  });

  it('abrir una fila entrega el id del documento, con el ratón o con el teclado', async () => {
    simularApiDocumentos(fetchMock, { lista: [resumenApi()] });
    montar();
    fireEvent.click(await filaDe('INFORME-KAPPA-014-2026'));
    expect(onAbrir).toHaveBeenCalledWith('d1111111-1111-4111-8111-111111111111');

    onAbrir.mockReset();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir INFORME-KAPPA-014-2026' }));
    expect(onAbrir).toHaveBeenCalledTimes(1);
  });

  it('sin documentos lo dice con claridad', async () => {
    simularApiDocumentos(fetchMock, { lista: [] });
    montar();
    expect(await screen.findByText(/Todavía no hay documentos registrados\./)).toBeInTheDocument();
  });

  it('un error del servidor ofrece reintentar y recupera la lista', async () => {
    fetchMock.mockResolvedValueOnce(json(500, { message: 'boom' }));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor no pudo completar la operación.');

    simularApiDocumentos(fetchMock, { lista: [resumenApi()] });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('INFORME-KAPPA-014-2026')).toBeInTheDocument();
  });

  it('un 403 indica que no hay permiso, sin ofrecer reintentar', async () => {
    fetchMock.mockResolvedValue(json(403, { message: 'Forbidden resource' }));
    montar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No tiene permiso para ver los documentos.');
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });
});
