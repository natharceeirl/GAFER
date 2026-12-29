import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientesModule } from './ClientesModule';
import { useSesion } from '../../../shared/api/sesion';
import { fechaLocal } from '../../../shared/lib/fecha';
import { estadoConServicios, simularApiExpediente } from '../pruebas/api-expediente-simulada';
import { json, llamadasApi, tecnicos, visitaApi } from '../../programacion/pruebas/api-programacion-simulada';
import type { VisitaProgramacion } from '@gafer/contracts';

const AYUDA_VISTA = 'Muestra cómo verá el técnico esta cartera en su teléfono; sirve para revisar antes de salir a campo y no cambia datos.';

const fetchMock = vi.fn();

/** Expediente simulado más las visitas del día y los técnicos de `/operaciones/visitas`. */
function simularApi(visitas: VisitaProgramacion[]) {
  simularApiExpediente(fetchMock, estadoConServicios());
  const expediente = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const direccion = new URL(url);
    if (direccion.pathname === '/api/operaciones/visitas/tecnicos') return json(200, { tecnicos });
    if (direccion.pathname === '/api/operaciones/visitas') {
      const fecha = direccion.searchParams.get('desde');
      const items = visitas.filter((v) => v.fecha === fecha);
      return json(200, { total: items.length, items });
    }
    return expediente(url, init);
  });
}

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ClientesModule rol="ADMINISTRADOR" onAbrirMapaMurino={() => {}} />
    </QueryClientProvider>,
  );
}

describe('expediente: vista del técnico con las visitas de hoy del API', () => {
  beforeAll(() => {
    // jsdom no implementa showModal.
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    }
  });
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('marca en la sede la visita programada hoy para el cliente y muestra un técnico real', async () => {
    const hoy = fechaLocal();
    simularApi([visitaApi({ fecha: hoy, hora: '08:30' }), visitaApi({ id: 'otra', fecha: hoy, hora: '11:00', clienteId: 'otro-cliente' })]);
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver expediente de Kappa Energía S.A.' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Historial y documentos' }));
    const vista = screen.getByRole('button', { name: 'Previsualizar la app del técnico' });
    expect(vista).toHaveAccessibleDescription(AYUDA_VISTA);
    expect(screen.getByText(AYUDA_VISTA)).toBeInTheDocument();
    fireEvent.click(vista);

    const telefono = screen.getByLabelText('Pantalla de la app del técnico');
    expect(await within(telefono).findByText('Hoy 08:30')).toBeInTheDocument();
    expect(within(telefono).queryByText('Hoy 11:00')).not.toBeInTheDocument();
    expect(within(telefono).getByText('Juan Perez Gomez')).toBeInTheDocument();

    const [llamada] = llamadasApi(fetchMock, 'GET', '/operaciones/visitas');
    expect(new URL(String(llamada[0])).searchParams.get('desde')).toBe(hoy);
  });
});
