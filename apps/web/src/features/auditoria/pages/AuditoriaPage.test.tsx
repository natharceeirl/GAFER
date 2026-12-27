import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { EventoAuditoriaListado } from '@gafer/contracts';
import { AuditoriaPage } from './AuditoriaPage';
import { useSesion } from '../../../shared/api/sesion';

const fetchMock = vi.fn();
const guardar = vi.fn();

function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

function evento(parcial: Partial<EventoAuditoriaListado> = {}): EventoAuditoriaListado {
  return {
    id: 'e1111111-1111-4111-8111-111111111111',
    actorId: null,
    actorUsuario: 'SUP.UNO',
    actorRol: 'SUPERVISOR',
    modulo: 'DOCUMENTOS',
    accion: 'TRANSICION',
    entidad: 'documento',
    entidadId: 'd-1',
    payloadAnterior: { estado: 'ENVIADO_A_REVISION' },
    payloadNuevo: { estado: 'APROBADO' },
    detalles: {},
    createdAt: '2026-05-02T15:04:05.000Z',
    ...parcial,
  };
}

const editarCliente = evento({
  id: 'e2222222-2222-4222-8222-222222222222',
  actorUsuario: 'ADMIN.UNO',
  actorRol: 'ADMINISTRADOR',
  modulo: 'MANTENIMIENTO',
  accion: 'ACTUALIZAR_CLIENTE',
  entidad: 'cliente',
  entidadId: 'c-1',
  payloadAnterior: { razonSocial: 'Kappa', estado: 'ACTIVO' },
  payloadNuevo: { razonSocial: 'Kappa S.A.', estado: 'ACTIVO' },
  createdAt: '2026-05-01T13:00:00.000Z',
});

function pagina(items: EventoAuditoriaListado[], total = items.length, offset = 0) {
  return { total, limit: 20, offset, items };
}

/** Responde la consulta y la exportación; guarda las URL pedidas. */
function simularApi({ consulta, exportar }: { consulta?: (url: URL) => Response; exportar?: () => Response } = {}) {
  fetchMock.mockImplementation(async (url: string) => {
    const u = new URL(String(url));
    if (u.pathname === '/api/auditoria/exportar') {
      return exportar ? exportar() : new Response('﻿Fecha;Usuario\r\n', { status: 200, headers: { 'Content-Type': 'text/csv' } });
    }
    return consulta ? consulta(u) : json(200, pagina([evento(), editarCliente]));
  });
}

const urls = () => fetchMock.mock.calls.map((c) => new URL(String(c[0])));

function montar() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <AuditoriaPage guardarArchivo={guardar} />
    </QueryClientProvider>,
  );
}

describe('AuditoriaPage (GAF-75)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    guardar.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('muestra los eventos del API con fecha (hora de Lima), usuario, rol, módulo, acción y entidad', async () => {
    simularApi();
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando eventos…');
    const filas = await screen.findAllByRole('row');
    const primera = filas[1];
    expect(within(primera).getByText('2026-05-02 10:04:05')).toBeInTheDocument();
    expect(within(primera).getByText('SUP.UNO')).toBeInTheDocument();
    expect(within(primera).getByText('Supervisor')).toBeInTheDocument();
    expect(within(primera).getByText('Documentos')).toBeInTheDocument();
    expect(within(primera).getByText('TRANSICION')).toBeInTheDocument();
    expect(within(primera).getByText('documento · d-1')).toBeInTheDocument();
    expect(screen.getByText('2 eventos')).toBeInTheDocument();
    expect(urls()[0].search).toBe('?limit=20&offset=0');
  });

  it('aplica los filtros al buscar y vuelve a la primera página', async () => {
    simularApi();
    montar();
    await screen.findByText('SUP.UNO');

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-05-01' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-05-31' } });
    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'sup.uno' } });
    fireEvent.change(screen.getByLabelText('Rol'), { target: { value: 'SUPERVISOR' } });
    fireEvent.change(screen.getByLabelText('Módulo'), { target: { value: 'DOCUMENTOS' } });
    fireEvent.change(screen.getByLabelText('Acción'), { target: { value: 'TRANSICION' } });
    fireEvent.change(screen.getByLabelText('Entidad'), { target: { value: 'documento' } });
    fireEvent.change(screen.getByLabelText('ID de la entidad'), { target: { value: 'd-1' } });
    fireEvent.change(screen.getByLabelText('Buscar texto'), { target: { value: 'APROBADO' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(Object.fromEntries(urls()[1].searchParams)).toEqual({
      desde: '2026-05-01',
      hasta: '2026-05-31',
      actorUsuario: 'sup.uno',
      actorRol: 'SUPERVISOR',
      modulo: 'DOCUMENTOS',
      accion: 'TRANSICION',
      entidad: 'documento',
      entidadId: 'd-1',
      texto: 'APROBADO',
      limit: '20',
      offset: '0',
    });
  });

  it('ordena por fecha descendente y permite buscar solo en la página cargada', async () => {
    simularApi({ consulta: () => json(200, pagina([editarCliente, evento()], 45)) });
    montar();

    const tabla = within(await screen.findByRole('table', { name: 'Eventos de auditoría' }));
    expect(tabla.getByRole('columnheader', { name: 'Fecha (Lima)' })).toHaveAttribute('aria-sort', 'descending');
    expect(tabla.getAllByRole('row')[1]).toHaveTextContent('SUP.UNO');
    fireEvent.click(tabla.getByRole('button', { name: 'Fecha (Lima)' }));
    expect(tabla.getAllByRole('row')[1]).toHaveTextContent('ADMIN.UNO');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en la tabla' }), { target: { value: 'c-1' } });
    expect(tabla.getByRole('cell', { name: 'cliente · c-1' })).toBeInTheDocument();
    expect(tabla.queryByRole('cell', { name: 'SUP.UNO' })).not.toBeInTheDocument();
    expect(screen.getByText('Eventos 1–20 de 45')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('pagina de 20 en 20', async () => {
    simularApi({ consulta: (u) => json(200, pagina([evento()], 45, Number(u.searchParams.get('offset')))) });
    montar();
    await screen.findByText('Eventos 1–20 de 45');

    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));

    await screen.findByText('Eventos 21–40 de 45');
    expect(urls().at(-1)?.searchParams.get('offset')).toBe('20');
  });

  it('sin resultados lo dice', async () => {
    simularApi({ consulta: () => json(200, pagina([])) });
    montar();

    expect(await screen.findByText('Ningún evento coincide con los filtros.')).toBeInTheDocument();
  });

  it('si la consulta falla muestra el error y permite reintentar', async () => {
    let intentos = 0;
    simularApi({ consulta: () => (++intentos === 1 ? json(500, { message: 'x' }) : json(200, pagina([evento()]))) });
    montar();

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('El servidor no pudo completar la operación.');
    fireEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('SUP.UNO')).toBeInTheDocument();
  });

  it('al abrir un evento muestra el detalle con el valor anterior y el nuevo, campo por campo', async () => {
    simularApi();
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle de ACTUALIZAR_CLIENTE' }));

    const detalle = screen.getByRole('dialog', { name: 'Detalle del evento' });
    expect(within(detalle).getByText('ADMIN.UNO')).toBeInTheDocument();
    const razon = within(detalle).getByText('razonSocial').closest('tr') as HTMLElement;
    expect(within(razon).getByText('Kappa')).toBeInTheDocument();
    expect(within(razon).getByText('Kappa S.A.')).toBeInTheDocument();
    expect(razon).toHaveClass('aud-diff__fila--modificado');
    expect(within(detalle).getByText('estado').closest('tr')).toHaveClass('aud-diff__fila--igual');

    fireEvent.click(within(detalle).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('una corrección de contenido ({ campo, valor }) muestra el campo y los valores anterior y nuevo legibles', async () => {
    const correccion = evento({
      id: 'e3333333-3333-4333-8333-333333333333',
      accion: 'CORREGIR_CONTENIDO',
      payloadAnterior: { campo: 'conclusiones', valor: 'Texto anterior' },
      payloadNuevo: { campo: 'conclusiones', valor: 'Texto corregido' },
      detalles: { campo: 'conclusiones', version: 2 },
    });
    const seleccion = evento({
      id: 'e4444444-4444-4444-8444-444444444444',
      accion: 'SELECCIONAR_CONTENIDO_PDF',
      payloadAnterior: { campo: 'anexos', valor: { producto: 'Producto Demo', incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'] } },
      payloadNuevo: { campo: 'anexos', valor: { producto: 'Producto Demo', incluidos: ['FICHA_TECNICA'] } },
    });
    simularApi({ consulta: () => json(200, pagina([correccion, seleccion])) });
    montar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle de CORREGIR_CONTENIDO' }));
    let detalle = screen.getByRole('dialog', { name: 'Detalle del evento' });
    const fila = within(within(detalle).getByRole('table')).getByText('conclusiones').closest('tr') as HTMLElement;
    expect(within(fila).getByText('Texto anterior')).toBeInTheDocument();
    expect(within(fila).getByText('Texto corregido')).toBeInTheDocument();
    expect(within(detalle).queryByText('valor')).not.toBeInTheDocument();
    fireEvent.click(within(detalle).getByRole('button', { name: 'Cerrar' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle de SELECCIONAR_CONTENIDO_PDF' }));
    detalle = screen.getByRole('dialog', { name: 'Detalle del evento' });
    const anexos = within(detalle).getByText('anexos').closest('tr') as HTMLElement;
    expect(within(anexos).getByText(/incluidos: FICHA_TECNICA, HOJA_MSDS/)).toBeInTheDocument();
    expect(within(anexos).getByText(/incluidos: FICHA_TECNICA$/)).toBeInTheDocument();
  });

  it('exporta a CSV con los filtros aplicados', async () => {
    simularApi();
    montar();
    await screen.findByText('SUP.UNO');
    fireEvent.change(screen.getByLabelText('Módulo'), { target: { value: 'MANTENIMIENTO' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    await waitFor(() => expect(guardar).toHaveBeenCalledTimes(1));
    const exportacion = urls().find((u) => u.pathname === '/api/auditoria/exportar') as URL;
    expect(Object.fromEntries(exportacion.searchParams)).toEqual({ modulo: 'MANTENIMIENTO' });
    expect(guardar.mock.calls[0][1]).toMatch(/^auditoria-\d{8}-\d{4}\.csv$/);
  });

  it('si la exportación excede el máximo muestra el mensaje del API', async () => {
    simularApi({
      exportar: () => json(422, { statusCode: 422, message: 'La exportación tiene 50001 eventos y el máximo es 50000. Acote los filtros.' }),
    });
    montar();
    await screen.findByText('SUP.UNO');

    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    expect(await screen.findByText('La exportación tiene 50001 eventos y el máximo es 50000. Acote los filtros.')).toBeInTheDocument();
    expect(guardar).not.toHaveBeenCalled();
  });
});
