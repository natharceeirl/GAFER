import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DashboardPage } from './DashboardPage';
import { useSesion } from '../../../shared/api/sesion';
import { fechaLocal } from '../../../shared/lib/fecha';
import { json, llamadasApi, simularApiProgramacion, visitaApi } from '../../programacion/pruebas/api-programacion-simulada';
import type { Alerta, VisitaProgramacion } from '@gafer/contracts';
import {
  ALERTA_CORRECCION,
  ALERTAS,
  CLIENTE_ID,
  PROYECTO_ID,
  consultasA,
  documentoApi,
  filaCliente,
  filaTecnico,
  json as jsonEstadisticas,
  respuestaConsumoInsumos,
  respuestaDrt,
  respuestaServiciosPorTipo,
  simularApiEstadisticas,
} from '../pruebas/api-estadisticas-simulada';

const fetchMock = vi.fn();
const acciones = { documento: vi.fn(), cliente: vi.fn(), mapa: vi.fn() };

function montar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <main className="app-shell__stage">
        <DashboardPage rol="ADMINISTRADOR" onAbrirDocumento={acciones.documento} onAbrirCliente={acciones.cliente} onAbrirMapa={acciones.mapa} />
      </main>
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

  it('lista las visitas de hoy con cliente, sede, tipo en palabras, titular y estado', async () => {
    // 09:00 en Lima: la visita de las 08:00 todavía pendiente ya está atrasada; la de las 16:00 no.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T14:00:00Z'));
    const dia = fechaLocal();
    const visitas: VisitaProgramacion[] = [
      visitaApi({ id: 'a1', fecha: dia, hora: '08:00', tecnicoTitularId: null, tecnicoTitularNombre: null, sedeNombre: 'ALMACEN_SUR' }),
      visitaApi({ id: 'a2', fecha: dia, hora: '10:30', estadoCampo: 'EN_REVISION' }),
      visitaApi({ id: 'a3', fecha: dia, hora: '16:00', servicioTipo: 'LRA' }),
    ];
    simularApiProgramacion(fetchMock, { visitas });
    try {
      montar();

      expect(within(seccionServicios()).getByRole('status')).toHaveTextContent('Cargando los servicios de hoy…');
      const filas = await within(seccionServicios()).findAllByRole('listitem');
      expect(filas).toHaveLength(3);
      expect(filas[0]).toHaveTextContent('08:00');
      expect(filas[0]).toHaveTextContent('KAPPA · ALMACEN_SUR');
      expect(filas[0]).toHaveTextContent('Sin titular');
      expect(filas[0]).toHaveTextContent('Atrasado');
      expect(filas[0]).not.toHaveTextContent('Pendiente');
      expect(filas[1]).toHaveTextContent('10:30');
      expect(filas[1]).toHaveTextContent('KAPPA · PLANTA_NORTE');
      expect(filas[1]).toHaveTextContent('Desratización');
      expect(filas[1]).not.toHaveTextContent('DRT');
      expect(within(filas[1]).getByText('Juan Perez Gomez')).toHaveAttribute('title', 'Juan Perez Gomez');
      expect(filas[1]).toHaveTextContent('En revisión');
      expect(filas[1]).not.toHaveTextContent('Cerrado');
      expect(filas[2]).toHaveTextContent('Limpieza de reservorios de agua potable');
      expect(filas[2]).toHaveTextContent('Pendiente');
      expect(screen.getByRole('heading', { name: /Servicios de hoy/ })).toHaveTextContent('(1/3 completados)');

      const [llamada] = llamadasApi(fetchMock, 'GET', '/operaciones/visitas');
      const consulta = new URL(String(llamada[0])).searchParams;
      expect(consulta.get('desde')).toBe(dia);
      expect(consulta.get('hasta')).toBe(dia);
    } finally {
      vi.useRealTimers();
    }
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
    const tabla = await screen.findByRole('table', { name: 'Resumen de clientes' });
    fireEvent.click(within(tabla).getByRole('button', { name: /KAPPA.*Kappa Energía S\.A\./ }));
    expect(acciones.cliente).toHaveBeenCalledWith(CLIENTE_ID);
    const [clientes] = consultasA(fetchMock, '/estadisticas/clientes/resumen');
    expect(clientes.get('desde')).toBe(`${hoy.slice(0, 8)}01`);
    expect(clientes.get('hasta')).toBe(hoy);

    fireEvent.click(screen.getByRole('tab', { name: 'Control de actividades' }));
    expect(screen.getByLabelText('Sede')).toBeDisabled();
    expect(await screen.findByText('Juan Perez Gomez', { selector: 'td span' })).toBeInTheDocument();
    expect(consultasA(fetchMock, '/estadisticas/actividades')[0].get('hasta')).toBe(hoy);
  });

  it('la pestaña DRT muestra los gráficos de las planillas DRT con datos del API (GAF-106)', async () => {
    simularApiEstadisticas(fetchMock, { drt: respuestaDrt() });
    montar();
    expect(consultasA(fetchMock, '/estadisticas/drt')).toHaveLength(0);

    const barra = screen.getByRole('tablist', { name: 'Secciones del panel de control' });
    expect(barra.closest('.ticket-header-wrap')).toContainElement(screen.getByRole('heading', { name: 'Panel de control' }));
    const scrollTo = vi.fn();
    screen.getByRole('main').scrollTo = scrollTo;
    fireEvent.click(screen.getByRole('tab', { name: 'DRT' }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(await screen.findByRole('heading', { name: 'Situación actual' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Últimas 5 inspecciones' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Resumen mensual' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Consumo mensual de cebo' })).toBeInTheDocument();
    expect(consultasA(fetchMock, '/estadisticas/drt')[0].get('hasta')).toBe(hoy);
  });
});

describe('DashboardPage: alertas y pendientes desde el API (GAF-69)', () => {
  const hoy = fechaLocal();

  beforeEach(() => {
    fetchMock.mockReset();
    Object.values(acciones).forEach((a) => a.mockReset());
    vi.stubGlobal('fetch', fetchMock);
    HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
    HTMLDialogElement.prototype.close ??= function () { this.open = false; };
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const seccion = (nombre: RegExp) => screen.getByRole('heading', { name: nombre }).closest('section') as HTMLElement;

  it('agrupa las alertas por categoría y cada una enlaza a su mapa, cliente o documento', async () => {
    simularApiEstadisticas(fetchMock, { alertas: Object.values(ALERTAS) });
    montar();

    expect(within(seccion(/Alertas activas/)).getByRole('status')).toHaveTextContent('Cargando las alertas…');
    expect(await within(seccion(/Alertas activas/)).findByRole('button', { name: /Estaciones en aura roja/ })).toHaveTextContent('1');
    expect(screen.getByRole('heading', { name: /Alertas activas/ })).toHaveTextContent('(4)');
    expect(screen.getByRole('tab', { name: /Hoy/ })).toHaveTextContent('4');

    const tarjeta = screen.getByRole('button', { name: /Estaciones en aura roja/ });
    fireEvent.click(tarjeta);
    const dialogo = screen.getByRole('dialog', { name: 'Estaciones en aura roja (1)' });
    const fila = within(dialogo).getByRole('button', { name: /la estación 7 del plano Patio.*Ver mapa/ });
    // 0.4: el panel usa la tabla común; la fecha va en su columna.
    expect(fila.closest('tr')).toHaveTextContent('28 nov 2026');
    expect(fila.closest('tr')).not.toHaveTextContent('2026-11-28');
    expect(within(dialogo).getByRole('columnheader', { name: 'Fecha' })).toBeInTheDocument();
    fireEvent.click(fila);
    expect(acciones.mapa).toHaveBeenCalledWith(CLIENTE_ID, PROYECTO_ID);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tarjeta).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Certificados vencidos o por vencer/ }));
    fireEvent.click(screen.getByRole('button', { name: /vence en 7 días/ }));
    expect(acciones.cliente).toHaveBeenCalledWith(CLIENTE_ID);

    fireEvent.click(screen.getByRole('button', { name: /Documentos en revisión \+48 h/ }));
    fireEvent.click(screen.getByRole('button', { name: /espera revisión hace 50 h/ }));
    expect(acciones.documento).toHaveBeenCalledWith(ALERTAS.documento.entidad.documentoId);

    fireEvent.click(screen.getByRole('button', { name: /Clientes sin servicio 90\+ días/ }));
    fireEvent.click(screen.getByRole('button', { name: /SIGMA: sin servicio hace 95 días/ }));
    expect(acciones.cliente).toHaveBeenLastCalledWith(ALERTAS.sinServicio.entidad.clienteId);
  });

  it('el panel de alertas se cierra con Escape, Cerrar o al pulsar el fondo', async () => {
    simularApiEstadisticas(fetchMock, { alertas: [ALERTAS.documento] });
    montar();
    const tarjeta = await screen.findByRole('button', { name: /Documentos en revisión \+48 h/ });

    fireEvent.click(tarjeta);
    const dialogo = screen.getByRole('dialog', { name: 'Documentos en revisión +48 h (1)' });
    expect(tarjeta).toHaveAttribute('aria-expanded', 'true');
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(within(dialogo).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    // El navegador emite cancel en el diálogo modal al presionar Escape.
    fireEvent(dialogo, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tarjeta).toHaveFocus();

    fireEvent.click(tarjeta);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tarjeta).toHaveFocus();

    fireEvent.click(tarjeta);
    fireEvent.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tarjeta).toHaveAttribute('aria-expanded', 'false');
  });

  it('muestra el stock bajo del inventario en su tarjeta y lleva al Inventario (GAF-79)', async () => {
    const stockBajo: Alerta = {
      id: 'STOCK_BAJO:i1',
      categoria: 'STOCK_BAJO',
      severidad: 'MEDIA',
      entidad: { tipo: 'INSUMO', insumoId: '77777777-7777-4777-8777-777777777777', nombreComercial: 'Producto Demo', inspeccionId: null },
      mensaje: 'Producto Demo: quedan 2 L (umbral mínimo 5 L)',
      fecha: hoy,
    };
    simularApiEstadisticas(fetchMock, { alertas: [stockBajo] });
    const inventario = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage
          rol="SUPERVISOR"
          onAbrirDocumento={acciones.documento}
          onAbrirCliente={acciones.cliente}
          onAbrirMapa={acciones.mapa}
          onAbrirInventario={inventario}
        />
      </QueryClientProvider>,
    );

    const tarjeta = await within(seccion(/Alertas activas/)).findByRole('button', { name: /Insumos con stock bajo/ });
    expect(tarjeta).toHaveTextContent('1');
    // Las categorías sin alertas no ocupan una tarjeta: quedan en una sola línea discreta.
    expect(screen.queryByRole('button', { name: /Consumos sin descontar/ })).not.toBeInTheDocument();
    expect(within(seccion(/Alertas activas/)).getByText(/Sin alertas en:/)).toHaveTextContent('Consumos sin descontar');

    fireEvent.click(tarjeta);
    fireEvent.click(screen.getByRole('button', { name: /Producto Demo: quedan 2 L/ }));
    expect(inventario).toHaveBeenCalledTimes(1);
    expect(acciones.cliente).not.toHaveBeenCalled();
  });

  it('spec §7.5: muestra el mantenimiento programado de equipos y lleva al catálogo de equipos', async () => {
    const mantenimiento: Alerta = {
      id: 'EQUIPO_MANTENIMIENTO:e1',
      categoria: 'EQUIPO_MANTENIMIENTO',
      severidad: 'MEDIA',
      entidad: { tipo: 'EQUIPO', equipoId: '77777777-7777-4777-8777-777777777777', codigoInterno: 'EQ-NEB-01', nombre: 'Nebulizadora' },
      mensaje: 'EQ-NEB-01 (Nebulizadora): el mantenimiento programado vence en 5 días',
      fecha: hoy,
    };
    simularApiEstadisticas(fetchMock, { alertas: [mantenimiento] });
    const equipos = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage rol="ADMINISTRADOR" onAbrirDocumento={acciones.documento} onAbrirCliente={acciones.cliente} onAbrirMapa={acciones.mapa} onAbrirEquipos={equipos} />
      </QueryClientProvider>,
    );

    const tarjeta = await within(seccion(/Alertas activas/)).findByRole('button', { name: /Equipos con mantenimiento programado/ });
    fireEvent.click(tarjeta);
    fireEvent.click(screen.getByRole('button', { name: /EQ-NEB-01 \(Nebulizadora\)/ }));
    expect(equipos).toHaveBeenCalledTimes(1);
    expect(acciones.cliente).not.toHaveBeenCalled();
  });

  it('H-009: quien no tiene acceso a Equipos (Supervisor) lee la alerta sin un enlace que no abre nada', async () => {
    const mantenimiento: Alerta = {
      id: 'EQUIPO_MANTENIMIENTO:e1',
      categoria: 'EQUIPO_MANTENIMIENTO',
      severidad: 'MEDIA',
      entidad: { tipo: 'EQUIPO', equipoId: '77777777-7777-4777-8777-777777777777', codigoInterno: 'EQ-NEB-01', nombre: 'Nebulizadora' },
      mensaje: 'EQ-NEB-01 (Nebulizadora): el mantenimiento programado vence en 5 días',
      fecha: hoy,
    };
    simularApiEstadisticas(fetchMock, { alertas: [mantenimiento] });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage rol="SUPERVISOR" onAbrirDocumento={acciones.documento} onAbrirCliente={acciones.cliente} onAbrirMapa={acciones.mapa} />
      </QueryClientProvider>,
    );

    fireEvent.click(await within(seccion(/Alertas activas/)).findByRole('button', { name: /Equipos con mantenimiento programado/ }));
    expect(screen.getByText(/EQ-NEB-01 \(Nebulizadora\)/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /EQ-NEB-01/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ver equipos/)).not.toBeInTheDocument();
  });

  it('muestra las correcciones pedidas en su tarjeta, abre el informe y las exporta al CSV', async () => {
    simularApiEstadisticas(fetchMock, { alertas: [ALERTA_CORRECCION] });
    const crearUrl = vi.fn<(archivo: Blob) => string>(() => 'blob:alertas');
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = crearUrl;
      static revokeObjectURL = vi.fn();
    });
    const descargar = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      montar();
      const tarjeta = await within(seccion(/Alertas activas/)).findByRole('button', { name: /Correcciones pedidas por técnicos/ });
      expect(tarjeta).toHaveTextContent('1');
      fireEvent.click(tarjeta);
      const fila = screen.getByRole('button', { name: /Inés López pide corregir/ });
      expect(fila).toHaveTextContent(ALERTA_CORRECCION.mensaje);
      fireEvent.click(within(fila).getByText('Abrir documento →'));
      expect(acciones.documento).toHaveBeenCalledWith(ALERTA_CORRECCION.entidad.documentoId);

      fireEvent.click(screen.getByRole('button', { name: 'Exportar alertas' }));
      expect(descargar).toHaveBeenCalledTimes(1);
      const csv = await new Promise<string>((resolver, rechazar) => {
        const lector = new FileReader();
        lector.onload = () => resolver(String(lector.result));
        lector.onerror = () => rechazar(lector.error);
        lector.readAsText(crearUrl.mock.calls[0][0]);
      });
      expect(csv).toContain(`"Media","CORRECCION_SOLICITADA","${ALERTA_CORRECCION.mensaje}","${ALERTA_CORRECCION.fecha}"`);
    } finally {
      descargar.mockRestore();
    }
  });

  it('sin alertas lo dice, y si el API falla permite reintentar', async () => {
    simularApiEstadisticas(fetchMock, { respuestas: { alertas: jsonEstadisticas(500, { statusCode: 500, message: 'Error' }) } });
    montar();

    const alerta = await within(seccion(/Alertas activas/)).findByRole('alert');
    expect(alerta).toHaveTextContent('No se pudieron cargar las alertas.');

    simularApiEstadisticas(fetchMock, { alertas: [] });
    fireEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));
    expect(await within(seccion(/Alertas activas/)).findByText('Sin alertas activas: cartera al día.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar alertas' })).toBeDisabled();
  });

  it('un documento pendiente sin número se distingue por su tipo; con número muestra su código', async () => {
    simularApiEstadisticas(fetchMock, {
      documentos: [
        documentoApi({ id: 'a', tipo: 'INFORME', codigo: null, numeroCorrelativo: null, fecha: hoy }),
        documentoApi({ id: 'b', tipo: 'REPORTE', codigo: null, numeroCorrelativo: null, fecha: hoy }),
        documentoApi({ id: 'c', tipo: 'REPORTE', codigo: 'REPORTE-KAPPA-003-2026', fecha: hoy }),
      ],
    });
    montar();

    const filas = await within(seccion(/Documentos pendientes/)).findAllByRole('button');
    expect(filas.map((f) => f.querySelector('.dashboard-pendiente__codigo')?.textContent)).toEqual(['Informe', 'Reporte', 'REPORTE-KAPPA-003-2026']);
    for (const fila of filas) expect(fila).not.toHaveTextContent(/Sin número|null/);
  });

  it('lista los documentos en revisión y los observados, y abre cada uno', async () => {
    simularApiEstadisticas(fetchMock, {
      documentos: [
        documentoApi({ id: 'doc-revision', codigo: 'INFORME-KAPPA-014-2026', fecha: hoy }),
        documentoApi({ id: 'doc-observado', codigo: 'REPORTE-KAPPA-003-2026', estado: 'OBSERVADO', tipo: 'REPORTE' }),
        documentoApi({ id: 'doc-aprobado', codigo: 'INFORME-KAPPA-010-2026', estado: 'APROBADO' }),
      ],
    });
    montar();

    const filas = await within(seccion(/Documentos pendientes/)).findAllByRole('button');
    expect(filas.map((f) => f.textContent)).toEqual([expect.stringContaining('INFORME-KAPPA-014-2026'), expect.stringContaining('REPORTE-KAPPA-003-2026')]);
    expect(filas[0]).toHaveTextContent('Hoy');
    expect(filas[1]).toHaveTextContent('24 nov 2026');
    expect(filas[1]).not.toHaveTextContent('2026-11-24');
    expect(screen.getByRole('heading', { name: /Documentos pendientes/ })).toHaveTextContent('(2)');
    expect(consultasA(fetchMock, '/documentos').map((c) => c.get('estado')).sort()).toEqual(['ENVIADO_A_REVISION', 'OBSERVADO']);

    fireEvent.click(filas[1]);
    expect(acciones.documento).toHaveBeenCalledWith('doc-observado');
  });

  it('avisa cuando no hay documentos pendientes y muestra el error del API', async () => {
    simularApiEstadisticas(fetchMock, { documentos: [] });
    montar();
    expect(await within(seccion(/Documentos pendientes/)).findByText('Ningún documento en revisión ni observado.')).toBeInTheDocument();
    cleanup();

    simularApiEstadisticas(fetchMock, { respuestas: { documentos: jsonEstadisticas(500, { statusCode: 500, message: 'Error' }) } });
    montar();
    expect(await within(seccion(/Documentos pendientes/)).findByRole('alert')).toHaveTextContent('No se pudieron cargar los documentos pendientes.');
  });

  it('la acción principal del encabezado lleva a los documentos pendientes de revisión', () => {
    simularApiEstadisticas(fetchMock, {});
    const verPendientes = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage
          rol="ADMINISTRADOR"
          onAbrirDocumento={acciones.documento}
          onAbrirCliente={acciones.cliente}
          onAbrirMapa={acciones.mapa}
          onVerDocumentosPendientes={verPendientes}
        />
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('button', { name: 'Nuevo cliente' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver documentos pendientes' }));
    expect(verPendientes).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Exportar alertas' })).toBeInTheDocument();
  });

  it('la pestaña de estadísticas usa datos reales, incluidos los servicios por tipo y el consumo de insumos', async () => {
    simularApiEstadisticas(fetchMock, {
      serviciosPorTipo: respuestaServiciosPorTipo(),
      consumoInsumos: respuestaConsumoInsumos(),
      alertas: Object.values(ALERTAS),
      clientes: [filaCliente({ codigoCorto: 'KAPPA', proximoVencimiento: hoy })],
      tecnicos: [filaTecnico(), filaTecnico({ tecnicoId: null, tecnicoNombre: null, visitasProgramadas: 1, visitasEjecutadas: 0 })],
      sinServicio: {
        '': [{ clienteId: '99999999-9999-4999-8999-999999999999', codigoCorto: 'SIGMA', razonSocial: 'Sigma', ultimoServicio: '2026-08-30', desde: '2026-08-30', dias: 95 }],
      },
    });
    montar();
    fireEvent.click(screen.getByRole('tab', { name: 'Estadísticas' }));

    // Ejecutados vs. programados: una consulta por mes (6 por defecto) y el total del período.
    expect(await screen.findByText('Cumplimiento del calendario: 18 de 30 (60 %)')).toBeInTheDocument();
    const meses = consultasA(fetchMock, '/estadisticas/actividades').filter((c) => c.get('desde')?.endsWith('-01'));
    expect(meses.length).toBeGreaterThanOrEqual(6);
    expect(meses.some((c) => c.get('hasta') === hoy)).toBe(true);

    const tecnicos = screen.getByRole('heading', { name: 'Servicios por técnico' }).closest('section') as HTMLElement;
    expect(await within(tecnicos).findByText('Juan Perez Gomez')).toBeInTheDocument();

    const vencimientos = screen.getByRole('heading', { name: 'Vencimientos de certificados' }).closest('section') as HTMLElement;
    expect(await within(vencimientos).findByText('KAPPA')).toBeInTheDocument();

    const rojas = screen.getByRole('heading', { name: 'Estaciones con aura roja' }).closest('section') as HTMLElement;
    expect(await within(rojas).findByText(/estación 7/)).toBeInTheDocument();
    const sinServicio = screen.getByRole('heading', { name: 'Clientes sin servicio en 90+ días' }).closest('section') as HTMLElement;
    expect(await within(sinServicio).findByText('SIGMA')).toBeInTheDocument();

    // Servicios por tipo y consumo de insumos vuelven con datos del API.
    const porTipo = screen.getByRole('heading', { name: 'Servicios por tipo' }).closest('section') as HTMLElement;
    expect(await within(porTipo).findByRole('list', { name: 'Tipos de servicio' })).toHaveTextContent('Desratización3');
    const consumo = screen.getByRole('heading', { name: 'Consumo mensual de insumos' }).closest('section') as HTMLElement;
    expect(await within(consumo).findByRole('img', { name: /consumo de Cipermetrina 25 EC en L/ })).toBeInTheDocument();
    expect(consultasA(fetchMock, '/estadisticas/servicios-por-tipo')[0].get('hasta')).toBe(hoy);
    expect(consultasA(fetchMock, '/estadisticas/consumo-insumos')[0].get('hasta')).toBe(hoy);
  });
});
