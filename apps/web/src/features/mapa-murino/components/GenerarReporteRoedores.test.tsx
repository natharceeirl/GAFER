import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSesion } from '../../../shared/api/sesion';
import { json, PROYECTO_ID, VISITA_2 } from '../pruebas/api-mapa-simulada';
import { GenerarReporteRoedores } from './GenerarReporteRoedores';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';

const fetchMock = vi.fn();

function montar(rol: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <GenerarReporteRoedores proyectoId={PROYECTO_ID} rol={rol} />
    </QueryClientProvider>,
  );
}

const creado = {
  id: 'd1111111-1111-4111-8111-111111111111',
  codigo: 'REPORTE-KAPPA-003-2026',
  numeroCorrelativo: 3,
  estado: 'ENVIADO_A_REVISION',
  visitaId: VISITA_2,
  fechaVisita: '2026-10-15',
};

describe('GenerarReporteRoedores (GAF-63)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    limpiarToasts();
    vi.stubGlobal('fetch', fetchMock);
    useSesion.setState({ token: 'jwt', usuario: null });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('el reporte recién creado aún no tiene número: el aviso no muestra «null» (spec §2)', async () => {
    fetchMock.mockImplementation(async () => json(201, { ...creado, codigo: null, numeroCorrelativo: null }));
    montar('SUPERVISOR');
    fireEvent.click(screen.getByRole('button', { name: 'Generar reporte de roedores' }));
    await esperarToast('Reporte de la visita del 15 oct 2026 creado y enviado a revisión. Recibirá su número y su PDF al aprobarlo.');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('el Administrador y el Supervisor generan el reporte de la sede con su última visita', async () => {
    fetchMock.mockImplementation(async () => json(201, creado));
    for (const rol of ['ADMINISTRADOR', 'SUPERVISOR']) {
      fetchMock.mockClear();
      montar(rol);
      fireEvent.click(screen.getByRole('button', { name: 'Generar reporte de roedores' }));
      await esperarToast('Reporte REPORTE-KAPPA-003-2026 (visita del 15 oct 2026) creado y enviado a revisión. Su PDF se genera al aprobarlo.');
      const [url, init] = fetchMock.mock.calls[0];
      expect(new URL(String(url)).pathname).toBe('/api/documentos/reportes-roedores');
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body)).toEqual({ proyectoId: PROYECTO_ID });
      cleanup();
    }
  });

  it('con una visita elegida en el mapa genera el reporte de esa visita', async () => {
    fetchMock.mockImplementation(async () => json(201, creado));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <GenerarReporteRoedores proyectoId={PROYECTO_ID} rol="SUPERVISOR" visita={{ id: VISITA_2, fecha: '2026-10-15' }} />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Generar reporte de roedores (visita del 15 oct 2026)' }));

    await esperarToast(/creado y enviado a revisión/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ proyectoId: PROYECTO_ID, visitaId: VISITA_2 });
  });

  it('GAF-102: con el aura apagada en el mapa pide el reporte sin aura y lo dice en el botón', async () => {
    fetchMock.mockImplementation(async () => json(201, creado));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
        <GenerarReporteRoedores proyectoId={PROYECTO_ID} rol="SUPERVISOR" incluirAura={false} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Generar reporte de roedores (sin aura)' }));
    await esperarToast(/creado y enviado a revisión/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ proyectoId: PROYECTO_ID, incluirAura: false });
  });

  it('E5: explica bajo el botón qué es el borrador del reporte (§6.2)', () => {
    montar('SUPERVISOR');
    expect(screen.getByText('Es el Reporte de Inspección de Roedores para el cliente. Revíselo con la vista previa; recibe número y PDF al aprobarlo.')).toBeInTheDocument();
  });

  it('H-008: un doble clic envía un solo pedido y el botón queda deshabilitado mientras tanto', async () => {
    let responder: (r: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((resolver) => (responder = resolver)));
    montar('SUPERVISOR');
    const boton = screen.getByRole('button', { name: 'Generar reporte de roedores' });
    act(() => {
      boton.click();
      boton.click();
    });
    expect(await screen.findByRole('button', { name: 'Generando reporte…' })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    responder(json(201, creado));
    expect(await screen.findByRole('button', { name: 'Generar reporte de roedores' })).toBeEnabled();
  });

  it('H-008: si la visita ya tiene un reporte lo dice y permite abrirlo; al elegir otra visita el aviso se quita', async () => {
    const message = 'Ya existe un reporte de roedores de la visita del 15/10/2026. Ábralo en Documentos o anúlelo antes de generar otro.';
    fetchMock.mockImplementation(async () => json(409, { statusCode: 409, codigo: 'REPORTE_YA_EXISTE', documentoId: creado.id, message }));
    const abrir = vi.fn();
    const cliente = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const con = (visitaId: string) => (
      <QueryClientProvider client={cliente}>
        <GenerarReporteRoedores proyectoId={PROYECTO_ID} rol="SUPERVISOR" visita={{ id: visitaId, fecha: '2026-10-15' }} onAbrirDocumento={abrir} />
      </QueryClientProvider>
    );
    const { rerender } = render(con(VISITA_2));
    fireEvent.click(screen.getByRole('button', { name: /Generar reporte/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir el reporte' }));
    expect(abrir).toHaveBeenCalledWith(creado.id);

    rerender(con('e9999999-9999-4999-8999-999999999999'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('el Técnico Operador no ve el botón', () => {
    montar('TECNICO_OPERADOR');
    expect(screen.queryByRole('button', { name: 'Generar reporte de roedores' })).toBeNull();
  });

  it('si la sede no tiene visitas con estaciones muestra el motivo del servidor', async () => {
    fetchMock.mockResolvedValue(
      json(409, { statusCode: 409, message: 'El proyecto todavía no tiene visitas con estaciones registradas en su mapa murino' }),
    );
    montar('SUPERVISOR');
    fireEvent.click(screen.getByRole('button', { name: 'Generar reporte de roedores' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('El proyecto todavía no tiene visitas con estaciones registradas en su mapa murino');
  });
});
