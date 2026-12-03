import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DashboardPage } from './DashboardPage';
import { CarteraProvider } from '../../cliente-expediente/model/cartera-context';
import { useSesion } from '../../../shared/api/sesion';
import { fechaLocal } from '../../../shared/lib/fecha';
import { json, llamadasApi, simularApiProgramacion, visitaApi } from '../../programacion/pruebas/api-programacion-simulada';
import type { VisitaProgramacion } from '@gafer/contracts';
import { consultasA, filaCliente, filaTecnico, simularApiEstadisticas } from '../pruebas/api-estadisticas-simulada';

const fetchMock = vi.fn();

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <CarteraProvider>
        <DashboardPage rol="ADMINISTRADOR" documentos={[]} onAbrirDocumento={() => {}} />
      </CarteraProvider>
    </QueryClientProvider>,
  );
}

function seccionServicios() {
  return screen.getByRole('heading', { name: /Servicios de hoy/ }).closest('section') as HTMLElement;
}

describe('DashboardPage: servicios de hoy desde el API', () => {
  const hoy = fechaLocal();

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

  it('lista las visitas de hoy con cliente, sede, tipo, titular y estado', async () => {
    const visitas: VisitaProgramacion[] = [
      visitaApi({ id: 'a1', fecha: hoy, hora: '08:00', tecnicoTitularId: null, tecnicoTitularNombre: null, sedeNombre: 'ALMACEN_SUR' }),
      visitaApi({ id: 'a2', fecha: hoy, hora: '10:30', estadoCampo: 'EN_REVISION' }),
    ];
    simularApiProgramacion(fetchMock, { visitas });
    montar();

    expect(within(seccionServicios()).getByRole('status')).toHaveTextContent('Cargando los servicios de hoy…');
    const filas = await within(seccionServicios()).findAllByRole('listitem');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toHaveTextContent('08:00');
    expect(filas[0]).toHaveTextContent('KALLPA · ALMACEN_SUR');
    expect(filas[0]).toHaveTextContent('Sin titular');
    expect(filas[0]).toHaveTextContent('Pendiente');
    expect(filas[1]).toHaveTextContent('10:30');
    expect(filas[1]).toHaveTextContent('KALLPA · PLANTA_NORTE');
    expect(filas[1]).toHaveTextContent('DRT');
    expect(filas[1]).toHaveTextContent('Juan Perez Gomez');
    expect(filas[1]).toHaveTextContent('Cerrado');
    expect(screen.getByRole('heading', { name: /Servicios de hoy/ })).toHaveTextContent('(1/2 completados)');

    const [llamada] = llamadasApi(fetchMock, 'GET', '/operaciones/visitas');
    const consulta = new URL(String(llamada[0])).searchParams;
    expect(consulta.get('desde')).toBe(hoy);
    expect(consulta.get('hasta')).toBe(hoy);
  });

  it('avisa cuando no hay visitas programadas para hoy', async () => {
    simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: '2099-01-01' })] });
    montar();

    expect(await within(seccionServicios()).findByText('No hay visitas programadas para hoy.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Servicios de hoy/ })).toHaveTextContent('(0/0 completados)');
  });

  it('muestra el error del API y permite reintentar', async () => {
    simularApiProgramacion(fetchMock, { respuestas: { lista: json(500, { statusCode: 500, message: 'Error interno' }) } });
    montar();

    const alerta = await within(seccionServicios()).findByRole('alert');
    expect(alerta).toHaveTextContent('No se pudieron cargar los servicios de hoy.');

    simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: hoy })] });
    fireEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));
    expect(await within(seccionServicios()).findByText(/PLANTA_NORTE/)).toBeInTheDocument();
  });

  it('las pestañas de resumen de clientes y control de actividades consultan el API con el mes en curso (GAF-71)', async () => {
    simularApiEstadisticas(fetchMock, { clientes: [filaCliente()], tecnicos: [filaTecnico()] });
    montar();

    fireEvent.click(screen.getByRole('tab', { name: 'Resumen de clientes' }));
    expect(await screen.findByText('Kallpa Energía S.A.')).toBeInTheDocument();
    const [clientes] = consultasA(fetchMock, '/estadisticas/clientes/resumen');
    expect(clientes.get('desde')).toBe(`${hoy.slice(0, 8)}01`);
    expect(clientes.get('hasta')).toBe(hoy);

    fireEvent.click(screen.getByRole('tab', { name: 'Control de actividades' }));
    expect(await screen.findByText('Juan Perez Gomez', { selector: 'td' })).toBeInTheDocument();
    expect(consultasA(fetchMock, '/estadisticas/actividades')[0].get('hasta')).toBe(hoy);
  });
});
