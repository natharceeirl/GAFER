import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { EstadoDocumento } from '@gafer/contracts';
import { useSesion } from '../../../shared/api/sesion';
import type { CorreccionReporteApi } from '../model/documento-mapper';
import { contenidoReporteApi, detalleApi, ID_DOC, json, llamadasApi, simularApiDocumentos } from '../pruebas/api-documentos-simulada';
import { DocumentoDetailPage } from './DocumentoDetailPage';
import { esperarToast, limpiarToasts } from '../../../shared/lib/toast-pruebas';

beforeEach(() => limpiarToasts());

const fetchMock = vi.fn();
const onCorregirInforme = vi.fn();
const onAbrirDocumento = vi.fn();

const PROYECTO = 'b1111111-1111-4111-8111-111111111111';
const VISITA = 'e1111111-1111-4111-8111-111111111111';
const INFORME = 'c1111111-1111-4111-8111-111111111111';

function correccion(informeEstado: EstadoDocumento | null = 'ENVIADO_A_REVISION'): CorreccionReporteApi {
  return {
    proyectoId: PROYECTO,
    visitaId: VISITA,
    fechaVisita: '2026-11-24',
    informeVisita: informeEstado ? { id: INFORME, codigo: informeEstado === 'APROBADO' ? 'INFORME-KAPPA-014-2026' : null, estado: informeEstado } : null,
  };
}

function reporte(estado: EstadoDocumento = 'ENVIADO_A_REVISION', informeEstado: EstadoDocumento | null = 'ENVIADO_A_REVISION') {
  return detalleApi({ tipo: 'REPORTE', codigo: null, numeroCorrelativo: null, estado, correccionReporte: correccion(informeEstado) });
}

function montar(rol: 'ADMINISTRADOR' | 'SUPERVISOR' = 'SUPERVISOR') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <DocumentoDetailPage
        id={ID_DOC}
        rol={rol}
        onVolver={() => undefined}
        onAbrirDocumento={onAbrirDocumento}
        onCorregirInforme={onCorregirInforme}
      />
    </QueryClientProvider>,
  );
}

const seccion = async () => (await screen.findByRole('heading', { name: 'Corregir el reporte' })).closest('section') as HTMLElement;

describe('DocumentoDetailPage: corregir el reporte de roedores antes de aprobarlo (spec §4)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    onCorregirInforme.mockReset();
    onAbrirDocumento.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:borrador'), revokeObjectURL: vi.fn() });
    useSesion.setState({ token: 'jwt', usuario: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  describe.each(['ADMINISTRADOR', 'SUPERVISOR'] as const)('%s', (rol) => {
    it.each(['ENVIADO_A_REVISION', 'OBSERVADO'] as const)('en %s ofrece corregirlo y explica de dónde sale cada parte', async (estado) => {
      simularApiDocumentos(fetchMock, { detalle: reporte(estado) });
      montar(rol);
      const panel = await seccion();
      expect(panel).toHaveTextContent(/salen del informe de la visita (del \d|de hoy|de ayer).*trae a este reporte lo que el Mapa Murino tiene ahora/);
      expect(within(panel).getByRole('button', { name: 'Corregir observaciones, personal e insumos' })).toBeEnabled();
      expect(within(panel).queryByRole('button', { name: /Mapa Murino/ })).toBeNull();
      expect(within(panel).getByRole('button', { name: 'Actualizar estaciones y mapa' })).toBeEnabled();
      // E5: explica qué es este borrador.
      expect(screen.getByText(/Es el Reporte de Inspección de Roedores de la §6\.2/)).toBeInTheDocument();
    });
  });

  it.each(['APROBADO', 'ENVIADO', 'ANULADO'] as const)('un reporte %s no ofrece corregirlo', async (estado) => {
    simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'REPORTE', estado }) });
    montar();
    await screen.findByRole('region', { name: 'Acciones del documento' });
    expect(screen.queryByRole('heading', { name: 'Corregir el reporte' })).toBeNull();
  });

  it('un informe no muestra el panel del reporte', async () => {
    simularApiDocumentos(fetchMock, { detalle: detalleApi({ tipo: 'INFORME', estado: 'ENVIADO_A_REVISION', correccionReporte: correccion() }) });
    montar();
    await screen.findByRole('region', { name: 'Acciones del documento' });
    expect(screen.queryByRole('heading', { name: 'Corregir el reporte' })).toBeNull();
  });

  it('abre el informe de la visita directamente para editar su contenido', async () => {
    simularApiDocumentos(fetchMock, { detalle: reporte() });
    montar();
    fireEvent.click(within(await seccion()).getByRole('button', { name: 'Corregir observaciones, personal e insumos' }));
    expect(onCorregirInforme).toHaveBeenCalledWith(INFORME);
  });

  it('si el informe de la visita ya está aprobado lo dice y enlaza a él', async () => {
    simularApiDocumentos(fetchMock, { detalle: reporte('ENVIADO_A_REVISION', 'APROBADO') });
    montar();
    const panel = await seccion();
    expect(panel).toHaveTextContent('El informe de la visita ya está aprobado: para corregirlo, el Administrador debe reabrirlo.');
    expect(within(panel).queryByRole('button', { name: 'Corregir observaciones, personal e insumos' })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Ver el informe INFORME-KAPPA-014-2026' }));
    expect(onAbrirDocumento).toHaveBeenCalledWith(INFORME);
    expect(onCorregirInforme).not.toHaveBeenCalled();
  });

  it('si la visita no tiene informe, lo dice', async () => {
    simularApiDocumentos(fetchMock, { detalle: reporte('ENVIADO_A_REVISION', null) });
    montar();
    const panel = await seccion();
    expect(panel).toHaveTextContent('La visita no tiene informe');
    expect(within(panel).queryByRole('button', { name: 'Corregir observaciones, personal e insumos' })).toBeNull();
  });

  it('actualiza las estaciones y el mapa tras confirmar, lo deja en el historial y renueva el contenido y la vista previa', async () => {
    simularApiDocumentos(fetchMock, { detalle: reporte('OBSERVADO') });
    montar();
    const panel = await seccion();
    fireEvent.click(screen.getByRole('button', { name: 'Vista previa PDF (borrador)' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Actualizar estaciones y mapa' }));

    const dialogo = screen.getByRole('dialog', { name: 'Actualizar estaciones y mapa' });
    expect(dialogo).toHaveTextContent('Se reemplazarán las estaciones y el mapa de este reporte');
    expect(dialogo).toHaveTextContent('queda en el historial');
    expect(dialogo).toHaveTextContent('volverá a revisión');
    // Cancelar no llama al API.
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(llamadasApi(fetchMock, 'POST', '/regenerar-reporte')).toHaveLength(0);

    fireEvent.click(within(panel).getByRole('button', { name: 'Actualizar estaciones y mapa' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Actualizar estaciones y mapa' })).getByRole('button', { name: 'Confirmar actualización' }));

    await esperarToast('Estaciones y mapa actualizados con lo que tiene el Mapa Murino.');
    expect(llamadasApi(fetchMock, 'POST', `/${ID_DOC}/regenerar-reporte`)).toHaveLength(1);
    const historial = screen.getByRole('list', { name: 'Historial de estados' });
    await waitFor(() => expect(historial).toHaveTextContent('Reporte regenerado con los datos actuales del mapa murino'));
    // Pide una vista previa nueva: la anterior ya no vale.
    await waitFor(() => expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(1));
    expect(await screen.findByTitle('Vista previa (borrador) de Sin número (se asigna al aprobar)')).toBeInTheDocument();
  });

  it('muestra el error del API si no se puede regenerar', async () => {
    simularApiDocumentos(fetchMock, {
      detalle: reporte(),
      regenerar: json(409, { message: 'El reporte ya está aprobado y su contenido es definitivo: para regenerarlo, el Administrador debe reabrirlo primero' }),
    });
    montar();
    fireEvent.click(within(await seccion()).getByRole('button', { name: 'Actualizar estaciones y mapa' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Actualizar estaciones y mapa' })).getByRole('button', { name: 'Confirmar actualización' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('reabrirlo primero');
    expect(llamadasApi(fetchMock, 'POST', '/vista-previa')).toHaveLength(0);
  });

  describe('se abre como un informe', () => {
    it.each(['ENVIADO_A_REVISION', 'OBSERVADO'] as const)('en %s muestra primero su contenido y deja el borrador del PDF en la otra vista', async (estado) => {
      simularApiDocumentos(fetchMock, { detalle: reporte(estado) });
      montar();
      const vistas = await screen.findByRole('group', { name: 'Vistas del reporte' });
      expect(within(vistas).getByRole('button', { name: 'Contenido', pressed: true })).toBeInTheDocument();
      expect(await screen.findByRole('region', { name: 'Estaciones de Planta baja' })).toBeVisible();
      expect(screen.queryByRole('heading', { name: 'PDF del documento' })).toBeNull();
      fireEvent.click(within(vistas).getByRole('button', { name: 'Vista previa PDF (borrador)' }));
      expect(screen.getByRole('heading', { name: 'PDF del documento' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Estaciones de Planta baja', hidden: true })).not.toBeVisible();
    });

    it('muestra lo que imprime el PDF: visita, resumen, estaciones, insumos, textos y acciones pendientes', async () => {
      simularApiDocumentos(fetchMock, { detalle: reporte() });
      montar();
      const contenido = (await screen.findByRole('region', { name: 'Resumen de estaciones' })).closest('section') as HTMLElement;
      expect(contenido).toHaveTextContent('Hora08:00 a 09:30');
      expect(contenido).toHaveTextContent('3 de 12 programadas');
      expect(contenido).toHaveTextContent('Se evidencia consumo en una estación de control.');
      expect(contenido).toHaveTextContent('Planos sin estaciones registradas en esta visita: Azotea.');
      expect(within(contenido).getByRole('row', { name: /^E-1 Cebo raticida Bloque de 10 g 20 g 50% Con actividad Amarilla \(sube\) Cebo roído/ })).toBeInTheDocument();
      expect(within(contenido).getByRole('row', { name: /^Bloque de 10 g L-1 .* 1 10 g$/ })).toBeInTheDocument();
      expect(contenido).toHaveTextContent('Restos de comida junto al almacén');
      expect(contenido).toHaveTextContent(/Sellar la puerta \(recomendada desde el .*; 3 visitas\)/);
      expect(contenido).toHaveTextContent('María Paredes · Técnico Operador');
      // Los textos se corrigen en el informe de la visita, no aquí.
      expect(within(contenido).queryByRole('button', { name: 'Editar contenido' })).toBeNull();
    });

    it('sin inspección en la visita lo dice y muestra las estaciones', async () => {
      simularApiDocumentos(fetchMock, { detalle: reporte('ENVIADO_A_REVISION', null), contenidoReporte: contenidoReporteApi({ visita: null, accionesPendientes: [] }) });
      montar();
      expect(await screen.findByText(/La visita no tiene una inspección registrada/)).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Estaciones de Planta baja' })).toBeInTheDocument();
    });
  });
});
