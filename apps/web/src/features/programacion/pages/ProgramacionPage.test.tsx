import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProgramacionPage } from './ProgramacionPage';
import { useSesion } from '../../../shared/api/sesion';
import { fechaCorta, fechaLocal } from '../../../shared/lib/fecha';
import { useToasts } from '../../../shared/lib/toast';
import { servicioEjemplo } from '../../cliente-expediente/pruebas/api-expediente-simulada';
import {
  CLIENTE_ID,
  cuerpoDe,
  json,
  llamadasApi,
  SEDE_ID,
  SERVICIO_ID,
  simularApiProgramacion,
  TECNICO_ID,
  VISITA_ID,
  visitaApi,
} from '../pruebas/api-programacion-simulada';
import { esperarToast } from '../../../shared/lib/toast-pruebas';
import { AvisoCambiosSinGuardar } from '../../../shared/ui/molecules/AvisoCambiosSinGuardar';
import { hayCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

const fetchMock = vi.fn();
const HOY = fechaLocal();
const MANANA = fechaLocal(1);
const ANIO_SIGUIENTE = Number(HOY.slice(0, 4)) + 1;
const FEBRERO = `${ANIO_SIGUIENTE}-02`;
const SERVICIO_DSF_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SERVICIO_DSS_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SERVICIOS_SEDE = [
  servicioEjemplo(),
  servicioEjemplo({ id: SERVICIO_DSF_ID, tipoServicio: 'DSF', frecuencia: 'MENSUAL' }),
  servicioEjemplo({ id: SERVICIO_DSS_ID, tipoServicio: 'DSS', frecuencia: 'SEMANAL' }),
];

function montar(preseleccion?: { clienteId: string; proyectoId: string; servicioId: string | null }) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ProgramacionPage preseleccion={preseleccion} />
      <AvisoCambiosSinGuardar />
    </QueryClientProvider>,
  );
}

async function filaDe(hora: string): Promise<HTMLElement> {
  return (await screen.findByText(hora)).closest('tr') as HTMLElement;
}

async function elegirOpcion(campo: string, consulta: string, opcion: string | RegExp) {
  const control = await screen.findByRole('combobox', { name: campo });
  await waitFor(() => expect(control).toBeEnabled());
  fireEvent.change(control, { target: { value: consulta } });
  fireEvent.click(await screen.findByRole('option', { name: opcion }));
}

async function elegirSede() {
  await elegirOpcion('Cliente', 'energia', /KAPPA/);
  await elegirOpcion('Sede', 'norte', 'PLANTA_NORTE');
}

async function elegirServicioPorFrecuencia() {
  await elegirSede();
  const servicio = screen.getByRole('combobox', { name: 'Servicio' });
  await within(servicio).findByRole('option', { name: /DRT/ });
  fireEvent.change(servicio, { target: { value: SERVICIO_ID } });
}

async function serviciosAProgramar() {
  return within(await screen.findByRole('group', { name: 'Servicios a programar' }));
}

describe('ProgramacionPage (GAF-72)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
    useToasts.setState({ toasts: [] });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('consulta el mes completo, muestra sus visitas y abre el día seleccionado', async () => {
    const fecha = `${FEBRERO}-17`;
    const finFebrero = `${FEBRERO}-${new Date(Date.UTC(ANIO_SIGUIENTE, 2, 0)).getUTCDate()}`;
    simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha, estadoCampo: 'EN_CURSO' })] });
    montar();

    const diaria = screen.getByRole('button', { name: 'Vista diaria' });
    expect(diaria).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Ver agenda del'), { target: { value: `${FEBRERO}-01` } });
    fireEvent.click(screen.getByRole('button', { name: 'Calendario mensual' }));

    const tabla = screen.getByRole('table', { name: `febrero de ${ANIO_SIGUIENTE}` });
    expect(within(tabla).getAllByRole('columnheader').map((dia) => dia.textContent)).toEqual([
      'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo',
    ]);
    const dia = await within(tabla).findByRole('button', { name: /17 de febrero.*1 visita$/ });
    expect(dia).toHaveTextContent('08:30 KAPPA');
    expect(dia).toHaveTextContent(/DRT.*En curso/);
    expect(screen.getByRole('list', { name: 'Visitas del mes por estado' })).toHaveTextContent(/^En curso1$/);
    const consultas = llamadasApi(fetchMock, 'GET', '/operaciones/visitas').map(([url]) => new URL(String(url)).searchParams);
    expect(consultas.some((p) => p.get('desde') === `${FEBRERO}-01` && p.get('hasta') === finFebrero)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }));
    expect(screen.getByRole('table', { name: `marzo de ${ANIO_SIGUIENTE}` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
    expect(screen.getByRole('button', { current: 'date' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mes anterior' }));
    expect(screen.queryByRole('button', { current: 'date' })).toBeNull();

    fireEvent.click(diaria);
    fireEvent.change(screen.getByLabelText('Ver agenda del'), { target: { value: `${FEBRERO}-02` } });
    fireEvent.click(screen.getByRole('button', { name: 'Calendario mensual' }));
    fireEvent.click(await screen.findByRole('button', { name: /17 de febrero.*1 visita$/ }));
    expect(diaria).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Ver agenda del')).toHaveValue(fecha);
    expect(screen.getByLabelText('Ver agenda del')).toHaveFocus();
    expect(screen.getByLabelText(/^Fecha/)).toHaveValue(fecha);
    expect(await filaDe('08:30')).toBeInTheDocument();
  });

  it('H-028: el formulario a medias cuenta como cambio sin guardar; limpio o recién abierto, no', async () => {
    simularApiProgramacion(fetchMock);
    montar({ clienteId: CLIENTE_ID, proyectoId: SEDE_ID, servicioId: SERVICIO_ID });
    fireEvent.click(screen.getByRole('button', { name: 'Calendario mensual' }));
    expect(hayCambiosSinGuardar()).toBe(false);
    fireEvent.change(screen.getByLabelText(/^Observaciones previas/), { target: { value: 'Coordinar ingreso' } });
    expect(hayCambiosSinGuardar()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar formulario' }));
    expect(hayCambiosSinGuardar()).toBe(false);
  });

  it('programa solo las fechas marcadas, informa fallos parciales y reintenta sin duplicar altas', async () => {
    const fechas = [7, 14, 21, 28].map((dia) => `${FEBRERO}-${String(dia).padStart(2, '0')}`);
    let rechazar = true;
    simularApiProgramacion(fetchMock, {
      servicios: [servicioEjemplo({ frecuencia: 'SEMANAL' }), SERVICIOS_SEDE[1]],
      respuestas: { post: ({ fecha }) => rechazar && fecha === fechas[2] ? json(409, { message: 'La sede no está disponible.' }) : undefined },
    });
    montar();
    fireEvent.change(screen.getByLabelText('Ver agenda del'), { target: { value: fechas[0] } });
    fireEvent.click(screen.getByRole('button', { name: 'Calendario mensual' }));
    fireEvent.click(screen.getByRole('button', { name: 'Programar por frecuencia' }));
    await elegirServicioPorFrecuencia();
    expect(screen.getByRole('combobox', { name: 'Servicio' })).not.toHaveAttribute('multiple');
    expect(screen.queryByRole('group', { name: 'Servicios a programar' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: fechas[0] } });
    fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '10:00' } });
    const [primera, excluida, fallida, ultima] = within(screen.getByRole('group', { name: 'Fechas previstas' })).getAllByRole('checkbox');
    expect([primera, excluida, fallida, ultima].map((control) => (control as HTMLInputElement).value)).toEqual(fechas);
    fireEvent.click(excluida);
    expect(excluida).not.toBeChecked();
    expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')).toHaveLength(0);
    const confirmar = screen.getByRole('button', { name: 'Confirmar visitas' });
    fireEvent.click(confirmar);

    expect(await screen.findByText('La sede no está disponible.')).toBeInTheDocument();
    const cuerpos = () => llamadasApi(fetchMock, 'POST', '/operaciones/visitas').map(cuerpoDe);
    expect(cuerpos()).toEqual([fechas[0], fechas[2], fechas[3]].map((fecha) => ({ fecha, servicioId: SERVICIO_ID, hora: '10:00', tecnicoTitularId: null })));
    expect(primera).toBeDisabled();
    expect(ultima).toBeDisabled();
    expect(fallida).toBeChecked();
    expect(fallida).toBeEnabled();
    expect(useToasts.getState().toasts).toEqual(expect.arrayContaining([
      expect.objectContaining({ tipo: 'exito', mensaje: '2 visitas programadas.' }),
      expect.objectContaining({ tipo: 'error', mensaje: expect.stringContaining('No se pudo programar 1 visita') }),
    ]));
    expect(await screen.findByRole('button', { name: /\b7 de febrero.*1 visita$/ })).toHaveTextContent('10:00 KAPPA');

    rechazar = false;
    fireEvent.click(confirmar);
    await waitFor(() => expect(screen.queryByText('La sede no está disponible.')).toBeNull());
    expect(cuerpos()).toHaveLength(4);
    expect(cuerpos().at(-1)).toMatchObject({ fecha: fechas[2] });
    expect(fallida).toBeDisabled();
    expect(confirmar).toBeDisabled();
  });

  it('propone la segunda fecha si en el mes no cabe otra, explica por qué falta una y limita el rango a 12 meses', async () => {
    simularApiProgramacion(fetchMock, { servicios: [servicioEjemplo({ frecuencia: 'QUINCENAL' })] });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Programar por frecuencia' }));
    await elegirServicioPorFrecuencia();
    const inicio = screen.getByLabelText('Fecha de inicio');
    fireEvent.change(inicio, { target: { value: `${FEBRERO}-26` } });
    const previstas = within(screen.getByRole('group', { name: 'Fechas previstas' }));

    // En febrero no cabe otra: se propone hasta la segunda fecha, ya en marzo.
    const hasta = screen.getByLabelText('Programar hasta');
    const segunda = new Date(Date.UTC(ANIO_SIGUIENTE, 1, 26 + 15)).toISOString().slice(0, 10);
    expect(hasta).toHaveValue(segunda);
    expect(previstas.getByText(/una visita cada 15 días, contando desde la fecha de inicio/)).toBeInTheDocument();
    expect(previstas.getAllByRole('checkbox').map((c) => (c as HTMLInputElement).value)).toEqual([`${FEBRERO}-26`, segunda]);

    fireEvent.change(hasta, { target: { value: `${FEBRERO}-28` } });
    const [fecha] = previstas.getAllByRole('checkbox');
    expect(previstas.getAllByRole('checkbox')).toHaveLength(1);
    expect(previstas.getByText(/solo cabe la visita de inicio: la siguiente sería el .* mar /)).toBeInTheDocument();
    fireEvent.click(fecha);
    expect(previstas.getByRole('status')).toHaveTextContent('0 de 1 fechas por confirmar. Marque al menos una fecha para continuar.');
    expect(screen.getByRole('button', { name: 'Confirmar visitas' })).toBeDisabled();

    fireEvent.change(hasta, { target: { value: `${ANIO_SIGUIENTE + 1}-02-27` } });
    expect(hasta).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/máximo 12 meses/)).toBeInTheDocument();
    expect(previstas.queryByRole('checkbox')).toBeNull();

    fireEvent.change(inicio, { target: { value: '' } });
    expect(previstas.getByText(/Elija un servicio y una fecha de inicio a partir de hoy/)).toBeInTheDocument();
    expect(previstas.queryByRole('checkbox')).toBeNull();
  });

  it('omite solo los duplicados exactos del lote y bloquea un segundo envío de las mismas fechas', async () => {
    const fechas = [7, 14, 21, 28].map((dia) => `${FEBRERO}-${String(dia).padStart(2, '0')}`);
    simularApiProgramacion(fetchMock, {
      servicios: [servicioEjemplo({ frecuencia: 'SEMANAL' })],
      visitas: [
        visitaApi({ fecha: fechas[0], hora: '10:00' }),
        Object.assign(visitaApi({ fecha: fechas[1], hora: '10:00' }), { estado: 'CANCELADA' }),
        visitaApi({ fecha: fechas[2], hora: '10:15' }),
        visitaApi({ fecha: fechas[3], hora: '10:00', servicioId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }),
      ],
    });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Programar por frecuencia' }));
    await elegirServicioPorFrecuencia();
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: fechas[0] } });
    const hora = screen.getByLabelText(/^Hora/);
    fireEvent.change(hora, { target: { value: '10:00' } });
    const previstas = within(screen.getByRole('group', { name: 'Fechas previstas' }));
    const repetida = await previstas.findByRole('checkbox', { name: /, 7 feb .*ya tiene una visita ese día a las 10:00/ });
    expect(repetida).toBeDisabled();
    expect(repetida).not.toBeChecked();
    expect(previstas.getByRole('status')).toHaveTextContent('3 de 4 fechas por confirmar. Se omitirá 1 fecha ya programada.');

    const confirmar = screen.getByRole('button', { name: 'Confirmar visitas' });
    fireEvent.click(confirmar);
    await waitFor(() => expect(previstas.getAllByText(/^No disponible/)).toHaveLength(4));
    await waitFor(() => expect(hora).toBeEnabled());
    expect(previstas.getByRole('status')).toHaveTextContent('0 de 4 fechas por confirmar. Se omitirán 4 fechas ya programadas.');
    expect(confirmar).toBeDisabled();
    fireEvent.click(confirmar);
    expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas').map(cuerpoDe)).toEqual(
      fechas.slice(1).map((fecha) => ({ fecha, hora: '10:00', servicioId: SERVICIO_ID, tecnicoTitularId: null })),
    );

    fireEvent.change(hora, { target: { value: '11:00' } });
    expect(repetida).toBeEnabled();
    expect(repetida).toBeChecked();
  });

  it('un servicio mensual se programa varios meses y revisa lo ya programado en todo el rango', async () => {
    simularApiProgramacion(fetchMock, {
      servicios: [servicioEjemplo({ frecuencia: 'MENSUAL' })],
      visitas: [visitaApi({ fecha: `${ANIO_SIGUIENTE}-04-30`, hora: '10:00' })],
    });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Programar por frecuencia' }));
    await elegirServicioPorFrecuencia();
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: `${ANIO_SIGUIENTE}-03-31` } });
    fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText('Programar hasta'), { target: { value: `${ANIO_SIGUIENTE}-06-30` } });

    const previstas = within(screen.getByRole('group', { name: 'Fechas previstas' }));
    expect(previstas.getAllByRole('checkbox').map((c) => (c as HTMLInputElement).value))
      .toEqual(['03-31', '04-30', '05-31', '06-30'].map((dia) => `${ANIO_SIGUIENTE}-${dia}`));
    expect(await previstas.findByRole('checkbox', { name: /, 30 abr .*No disponible/ })).toBeDisabled();
    const consulta = new URL(String(llamadasApi(fetchMock, 'GET', '/operaciones/visitas').at(-1)?.[0])).searchParams;
    expect(Object.fromEntries(consulta)).toMatchObject({ servicioId: SERVICIO_ID, desde: `${ANIO_SIGUIENTE}-03-31`, hasta: `${ANIO_SIGUIENTE}-06-30` });
  });

  it('un servicio puntual ofrece una sola fecha, sin «Programar hasta», y dice por qué', async () => {
    simularApiProgramacion(fetchMock, { servicios: [servicioEjemplo({ frecuencia: 'PUNTUAL' })] });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Programar por frecuencia' }));
    await elegirServicioPorFrecuencia();
    const previstas = within(screen.getByRole('group', { name: 'Fechas previstas' }));
    expect(previstas.getAllByRole('checkbox')).toHaveLength(1);
    expect(previstas.getByText(/El servicio es puntual/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Programar hasta')).toBeNull();
  });

  it('avisa cuando una frecuencia diaria supera el máximo de fechas por envío', async () => {
    simularApiProgramacion(fetchMock, { servicios: [servicioEjemplo({ frecuencia: 'DIARIA' })] });
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Programar por frecuencia' }));
    await elegirServicioPorFrecuencia();
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: `${ANIO_SIGUIENTE}-01-01` } });
    fireEvent.change(screen.getByLabelText('Programar hasta'), { target: { value: `${ANIO_SIGUIENTE}-12-31` } });
    const previstas = within(screen.getByRole('group', { name: 'Fechas previstas' }));
    expect(previstas.getAllByRole('checkbox')).toHaveLength(60);
    expect(previstas.getByText(/primeras 60 fechas, el máximo por envío/)).toBeInTheDocument();
  });

  describe('agenda', () => {
    it('muestra las visitas reales del día con cliente, sede, servicio, titular y estado', async () => {
      simularApiProgramacion(fetchMock, {
        visitas: [
          visitaApi({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', fecha: HOY, hora: '15:00', tecnicoTitularId: null, tecnicoTitularNombre: null }),
          visitaApi({ fecha: HOY }),
        ],
      });
      montar();

      expect(screen.getByText('Cargando visitas…')).toBeInTheDocument();
      const fila = await filaDe('08:30');
      expect(within(fila).getByText(/KAPPA/)).toBeInTheDocument();
      expect(within(fila).getByText(/PLANTA_NORTE/)).toBeInTheDocument();
      expect(within(fila).getByText(/DRT/)).toBeInTheDocument();
      expect(within(fila).getByText('Juan Perez Gomez')).toBeInTheDocument();
      expect(within(fila).getByText('Pendiente')).toBeInTheDocument();
      expect(within(await filaDe('15:00')).getByText('Sin titular · cualquier técnico')).toBeInTheDocument();
      const tabla = within(screen.getByRole('table', { name: 'Agenda de visitas' }));
      expect(tabla.getAllByRole('row')[1]).toBe(fila);
      fireEvent.click(tabla.getByRole('button', { name: 'Hora' }));
      expect(tabla.getAllByRole('row')[2]).toBe(fila);
      fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en la tabla' }), { target: { value: 'perez' } });
      expect(fila).toBeInTheDocument();
      expect(tabla.queryByText('15:00')).not.toBeInTheDocument();

      const [consulta] = llamadasApi(fetchMock, 'GET', '/operaciones/visitas');
      const parametros = new URL(String(consulta[0])).searchParams;
      expect(parametros.get('desde')).toBe(HOY);
      expect(parametros.get('hasta')).toBe(HOY);
    });

    it('sin visitas en la fecha lo dice; al cambiar la fecha consulta esa fecha', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: MANANA })] });
      montar();

      expect(await screen.findByText('No hay visitas programadas para esta fecha.')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Ver agenda del'), { target: { value: MANANA } });
      expect(await screen.findByText('08:30')).toBeInTheDocument();
    });

    it('si falla la lectura muestra el error y permite reintentar', async () => {
      simularApiProgramacion(fetchMock, { respuestas: { lista: json(500, {}) } });
      montar();

      const alerta = await screen.findByRole('alert');
      expect(alerta).toHaveTextContent('El servidor no pudo completar la operación');
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      fireEvent.click(within(alerta).getByRole('button', { name: 'Reintentar' }));
      expect(await screen.findByText('08:30')).toBeInTheDocument();
    });

    it('una visita con inspección iniciada no ofrece cambios', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY, editable: false, estadoCampo: 'EN_CURSO' })] });
      montar();

      const fila = await filaDe('08:30');
      expect(within(fila).getByText('Con inspección iniciada: no se puede cambiar')).toBeInTheDocument();
      expect(within(fila).queryByRole('button', { name: 'Editar' })).toBeNull();
      expect(within(fila).queryByRole('button', { name: 'Cancelar visita' })).toBeNull();
    });

    it('una atención en sede sin visita programada se marca como tal y no ofrece cambios (GAF-114)', async () => {
      simularApiProgramacion(fetchMock, {
        visitas: [visitaApi({ fecha: HOY, editable: false, estadoCampo: 'EN_CURSO', origen: 'ATENCION_EN_SEDE' })],
      });
      montar();

      const fila = await filaDe('08:30');
      expect(within(fila).getByText('Atención sin programar')).toBeInTheDocument();
      expect(within(fila).getByText('Atención ya realizada en la sede, sin visita programada: no se puede cambiar')).toBeInTheDocument();
      expect(within(fila).queryByRole('button', { name: 'Editar' })).toBeNull();
    });

    it('una visita programada no lleva la marca de atención sin programar', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      montar();
      expect(within(await filaDe('08:30')).queryByText('Atención sin programar')).toBeNull();
    });
  });

  describe('programar', () => {
    it('valida la selección, permite seleccionar todos o limpiar y programa los servicios marcados', async () => {
      simularApiProgramacion(fetchMock, { servicios: SERVICIOS_SEDE });
      montar();
      await elegirSede();
      const servicios = await serviciosAProgramar();
      const primera = servicios.getByRole('checkbox', { name: 'DRT — Desratización · Quincenal' });
      const segunda = servicios.getByRole('checkbox', { name: 'DSF — Desinfección · Mensual' });
      const tercera = servicios.getByRole('checkbox', { name: 'DSS — Desinsectación · Semanal' });
      const programar = screen.getByRole('button', { name: 'Programar visita' });
      const hora = screen.getByLabelText(/^Hora/);
      fireEvent.change(hora, { target: { value: '09:15' } });
      fireEvent.click(programar);
      expect(screen.getByRole('alert')).toHaveTextContent('Seleccione al menos un servicio.');
      expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')).toHaveLength(0);

      fireEvent.click(screen.getByRole('button', { name: 'Seleccionar todos' }));
      expect(servicios.getAllByRole('checkbox', { checked: true })).toHaveLength(3);
      fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
      expect(servicios.getAllByRole('checkbox', { checked: false })).toHaveLength(3);
      fireEvent.click(primera);
      fireEvent.click(segunda);
      fireEvent.click(programar);

      await esperarToast('2 visitas programadas.');
      expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas').map(cuerpoDe)).toEqual(
        [SERVICIO_ID, SERVICIO_DSF_ID].map((servicioId) => ({ servicioId, fecha: HOY, hora: '09:15', tecnicoTitularId: null })),
      );
      expect(primera).toBeChecked();
      expect(segunda).toBeChecked();
      expect(tercera).not.toBeChecked();
      expect(hora).toHaveValue('');
    });

    it('omite el duplicado exacto y programa los demás servicios, incluidos los de una visita cancelada', async () => {
      simularApiProgramacion(fetchMock, {
        servicios: SERVICIOS_SEDE,
        visitas: [
          visitaApi({ fecha: MANANA }),
          Object.assign(visitaApi({ id: SERVICIO_DSF_ID, fecha: MANANA, servicioId: SERVICIO_DSF_ID }), { estado: 'CANCELADA' }),
          visitaApi({ id: SERVICIO_DSS_ID, fecha: MANANA, hora: '08:45', servicioId: SERVICIO_DSS_ID }),
        ],
      });
      montar();
      await elegirSede();
      fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar todos' }));
      fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: MANANA } });
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '08:30' } });
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));

      const mensaje = '2 visitas programadas (1 duplicada omitida).';
      await esperarToast(mensaje);
      expect(screen.queryByText(mensaje)).toBeNull();
      expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas').map(cuerpoDe)).toEqual(
        [SERVICIO_DSF_ID, SERVICIO_DSS_ID].map((servicioId) => ({ servicioId, fecha: MANANA, hora: '08:30', tecnicoTitularId: null })),
      );
    });

    it('bloquea el envío cuando todos los servicios seleccionados son duplicados', async () => {
      simularApiProgramacion(fetchMock, {
        servicios: SERVICIOS_SEDE.slice(0, 2),
        visitas: [visitaApi({ fecha: HOY }), visitaApi({ id: SERVICIO_DSF_ID, fecha: HOY, servicioId: SERVICIO_DSF_ID })],
      });
      montar();
      await elegirSede();
      fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar todos' }));
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '08:30' } });
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));

      const mensaje = 'Ya existen visitas para todos los servicios seleccionados en la fecha y hora elegidas.';
      expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
      // Un solo aviso: el error queda en el formulario, sin toast repetido.
      expect(useToasts.getState().toasts.filter((t) => t.tipo === 'error')).toEqual([]);
      expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')).toHaveLength(0);
    });

    it('continúa después de un servicio rechazado y permite reintentarlo sin duplicar los ya programados', async () => {
      let rechazar = true;
      simularApiProgramacion(fetchMock, {
        servicios: SERVICIOS_SEDE,
        respuestas: { post: ({ servicioId }) => rechazar && servicioId === SERVICIO_DSF_ID ? json(409, { message: 'El servicio está cerrado.' }) : undefined },
      });
      montar();
      await elegirSede();
      fireEvent.click(await screen.findByRole('button', { name: 'Seleccionar todos' }));
      const hora = screen.getByLabelText(/^Hora/);
      fireEvent.change(hora, { target: { value: '08:30' } });
      const programar = screen.getByRole('button', { name: 'Programar visita' });
      fireEvent.click(programar);

      expect(await screen.findByRole('alert')).toHaveTextContent(/DSF.*El servicio está cerrado/);
      await esperarToast('2 visitas programadas.');
      expect(hora).toHaveValue('08:30');
      const idsEnviados = () => llamadasApi(fetchMock, 'POST', '/operaciones/visitas').map(cuerpoDe);
      expect(idsEnviados()).toEqual([SERVICIO_ID, SERVICIO_DSF_ID, SERVICIO_DSS_ID].map((servicioId) => expect.objectContaining({ servicioId })));

      rechazar = false;
      fireEvent.click(programar);
      await esperarToast('1 visita programada (2 duplicadas omitidas).');
      expect(idsEnviados()).toHaveLength(4);
      expect(idsEnviados().at(-1)).toMatchObject({ servicioId: SERVICIO_DSF_ID });
      expect(hora).toHaveValue('');
    });

    it('bloquea el duplicado exacto aunque la agenda muestre otro día', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: MANANA })] });
      montar();
      await elegirSede();
      await serviciosAProgramar();
      fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: MANANA } });
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '08:30' } });
      const programar = screen.getByRole('button', { name: 'Programar visita' });
      fireEvent.click(programar);

      const mensaje = 'Ya existe una visita para este servicio en la fecha y hora elegidas.';
      expect(await screen.findByRole('alert')).toHaveTextContent(mensaje);
      // Un solo aviso: el error queda en el formulario, sin toast repetido.
      expect(useToasts.getState().toasts.filter((t) => t.tipo === 'error')).toEqual([]);
      expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')).toHaveLength(0);
      expect(screen.getByLabelText('Ver agenda del')).toHaveValue(HOY);

      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '08:45' } });
      expect(screen.queryByRole('alert')).toBeNull();
      fireEvent.click(programar);
      await esperarToast(/Visita programada.*08:45/);
    });

    it('preselecciona el único servicio programable y ofrece técnicos activos como titulares', async () => {
      simularApiProgramacion(fetchMock, {
        servicios: [
          servicioEjemplo(),
          servicioEjemplo({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', tipoServicio: 'DSF', estadoTrabajo: 'CONCLUIDO' }),
          servicioEjemplo({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', tipoServicio: 'LRA', estado: 'INACTIVO' }),
        ],
      });
      montar();
      await elegirSede();

      const servicios = await serviciosAProgramar();
      expect(servicios.getAllByRole('checkbox')).toHaveLength(1);
      const servicio = servicios.getByRole('checkbox', { name: /DRT/ });
      expect(servicio).toBeChecked();
      expect(screen.queryByRole('button', { name: 'Seleccionar todos' })).toBeNull();
      fireEvent.click(servicio);
      expect(servicio).not.toBeChecked();
      const tecnico = screen.getByRole('combobox', { name: 'Técnico titular (opcional)' });
      await waitFor(() => expect(tecnico).toBeEnabled());
      expect(tecnico).toHaveAttribute('placeholder', 'Sin titular');
      fireEvent.click(tecnico);
      const titulares = within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent);
      expect(titulares).toEqual(['Juan Perez Gomez', 'Ana Torres Ruiz']);
    });

    it('desde el alta rápida llega con el cliente, la sede y el servicio recién creados ya elegidos', async () => {
      simularApiProgramacion(fetchMock, { servicios: SERVICIOS_SEDE });
      montar({ clienteId: CLIENTE_ID, proyectoId: SEDE_ID, servicioId: SERVICIO_ID });

      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('KAPPA · Kappa Energía S.A.'));
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Sede' })).toHaveValue('PLANTA_NORTE'));
      const servicios = await serviciosAProgramar();
      expect(servicios.getAllByRole('checkbox', { checked: true })).toEqual([servicios.getByRole('checkbox', { name: /DRT/ })]);

      fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: MANANA } });
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '10:00' } });
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));
      await esperarToast(`Visita programada: KAPPA · PLANTA_NORTE, ${fechaCorta(MANANA)} a las 10:00.`);
      expect(cuerpoDe(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')[0])).toMatchObject({ servicioId: SERVICIO_ID });
    });

    it('programa la visita en el servidor y la muestra en la agenda de esa fecha', async () => {
      simularApiProgramacion(fetchMock);
      montar();
      await elegirSede();
      const servicios = await serviciosAProgramar();
      fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: MANANA } });
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '09:15' } });
      await elegirOpcion('Técnico titular (opcional)', 'perez', 'Juan Perez Gomez');
      fireEvent.change(screen.getByLabelText('Observaciones previas (opcional)'), { target: { value: '  Traer EPP  ' } });
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));

      await esperarToast(`Visita programada: KAPPA · PLANTA_NORTE, ${fechaCorta(MANANA)} a las 09:15.`);
      expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: expect.stringContaining('Visita programada') }));
      const [alta] = llamadasApi(fetchMock, 'POST', '/operaciones/visitas');
      expect(cuerpoDe(alta)).toEqual({ servicioId: SERVICIO_ID, fecha: MANANA, hora: '09:15', tecnicoTitularId: TECNICO_ID, observaciones: 'Traer EPP' });
      expect(await screen.findByText('09:15')).toBeInTheDocument();
      expect(screen.getByLabelText('Ver agenda del')).toHaveValue(MANANA);
      expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('KAPPA · Kappa Energía S.A.');
      expect(screen.getByRole('combobox', { name: 'Sede' })).toHaveValue('PLANTA_NORTE');
      expect(servicios.getByRole('checkbox', { name: /DRT/ })).toBeChecked();
      expect(screen.getByRole('combobox', { name: 'Técnico titular (opcional)' })).toHaveValue('Juan Perez Gomez');
      expect(screen.getByLabelText(/^Fecha/)).toHaveValue(MANANA);
      expect(screen.getByLabelText(/^Hora/)).toHaveValue('');
      expect(screen.getByLabelText('Observaciones previas (opcional)')).toHaveValue('');
    });

    it('limpia todos los campos y vuelve a la fecha de hoy', async () => {
      simularApiProgramacion(fetchMock);
      montar();
      await elegirSede();
      await serviciosAProgramar();
      await elegirOpcion('Técnico titular (opcional)', 'perez', 'Juan Perez Gomez');
      fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: MANANA } });
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '09:15' } });
      fireEvent.change(screen.getByLabelText('Observaciones previas (opcional)'), { target: { value: 'Traer EPP' } });
      fireEvent.click(screen.getByRole('button', { name: 'Limpiar formulario' }));

      for (const name of ['Cliente', 'Sede', 'Técnico titular (opcional)']) {
        expect(screen.getByRole('combobox', { name })).toHaveValue('');
      }
      expect(screen.queryByRole('group', { name: 'Servicios a programar' })).toBeNull();
      expect(screen.getByLabelText(/^Fecha/)).toHaveValue(HOY);
      expect(screen.getByLabelText(/^Hora/)).toHaveValue('');
      expect(screen.getByLabelText('Observaciones previas (opcional)')).toHaveValue('');
      expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')).toHaveLength(0);
    });

    it('sin titular envía tecnicoTitularId null', async () => {
      simularApiProgramacion(fetchMock);
      montar();
      await elegirSede();
      await serviciosAProgramar();
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '07:00' } });
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));

      await esperarToast(/Visita programada/);
      expect(cuerpoDe(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')[0])).toEqual({
        servicioId: SERVICIO_ID,
        fecha: HOY,
        hora: '07:00',
        tecnicoTitularId: null,
      });
    });

    it('valida en la pantalla antes de enviar', async () => {
      simularApiProgramacion(fetchMock);
      montar();
      await screen.findByRole('combobox', { name: 'Cliente' });
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));

      expect(await screen.findByText('Seleccione el cliente y la sede.')).toBeInTheDocument();
      expect(llamadasApi(fetchMock, 'POST', '/operaciones/visitas')).toHaveLength(0);
    });

    it('muestra en su campo el error 400 del servidor', async () => {
      simularApiProgramacion(fetchMock, {
        respuestas: {
          post: json(400, {
            message: ['tecnicoTitularId: El técnico titular está inactivo.'],
            errors: [{ path: 'tecnicoTitularId', message: 'El técnico titular está inactivo.' }],
          }),
        },
      });
      montar();
      await elegirSede();
      await serviciosAProgramar();
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '07:00' } });
      await elegirOpcion('Técnico titular (opcional)', 'torres', 'Ana Torres Ruiz');
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));

      expect(await screen.findByText('El técnico titular está inactivo.')).toBeInTheDocument();
      expect(screen.getByLabelText('Técnico titular (opcional)')).toHaveAttribute('aria-invalid', 'true');
      // Un solo aviso: el error queda en el formulario, sin toast repetido.
      expect(useToasts.getState().toasts.filter((t) => t.tipo === 'error')).toEqual([]);
    });

    it('muestra el mensaje 409 del servidor', async () => {
      simularApiProgramacion(fetchMock, {
        respuestas: { post: json(409, { message: 'El servicio está CONCLUIDO: no admite visitas. Reábralo desde su ficha antes de programar.' }) },
      });
      montar();
      await elegirSede();
      await serviciosAProgramar();
      fireEvent.change(screen.getByLabelText(/^Hora/), { target: { value: '07:00' } });
      fireEvent.click(screen.getByRole('button', { name: 'Programar visita' }));

      expect(await screen.findByText(/El servicio está CONCLUIDO/)).toBeInTheDocument();
    });
  });

  describe('reprogramar, cambiar titular y cancelar', () => {
    beforeAll(() => {
      // jsdom no implementa la apertura ni el cierre de los diálogos nativos.
      HTMLDialogElement.prototype.showModal ??= function () {
        this.setAttribute('open', '');
        this.querySelector('button')?.focus();
      };
      HTMLDialogElement.prototype.close ??= function () {
        this.removeAttribute('open');
      };
    });

    it('reprograma fecha y hora enviando solo lo que cambió', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      montar();
      fireEvent.click(within(await filaDe('08:30')).getByRole('button', { name: 'Editar' }));
      fireEvent.change(screen.getByLabelText(/^Nueva fecha/), { target: { value: MANANA } });
      fireEvent.change(screen.getByLabelText(/^Nueva hora/), { target: { value: '11:45' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() => expect(llamadasApi(fetchMock, 'PATCH', `/operaciones/visitas/${VISITA_ID}`)).toHaveLength(1));
      expect(cuerpoDe(llamadasApi(fetchMock, 'PATCH', `/operaciones/visitas/${VISITA_ID}`)[0])).toEqual({ fecha: MANANA, hora: '11:45' });
      expect(await screen.findByText('No hay visitas programadas para esta fecha.')).toBeInTheDocument();
      expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Visita actualizada.' }));
    });

    it('edita en un modal con cliente, sede y servicio, sin tocar la fila, y Escape devuelve el foco sin guardar', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      montar();
      const fila = await filaDe('08:30');
      const contenido = fila.textContent;
      const editar = within(fila).getByRole('button', { name: 'Editar' });
      fireEvent.click(editar);

      const modal = screen.getByRole('dialog', { name: 'Editar visita' });
      expect(modal).toHaveAttribute('aria-modal', 'true');
      expect(modal).toHaveAccessibleDescription(/Kappa Energía S\.A\..*PLANTA_NORTE.*DRT/);
      expect(within(modal).getByLabelText(/^Nueva fecha/)).toHaveFocus();
      expect(fila.textContent).toBe(contenido);

      fireEvent.change(within(modal).getByLabelText(/^Nueva hora/), { target: { value: '12:00' } });
      fireEvent(modal, new Event('cancel', { cancelable: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(editar).toHaveFocus();
      expect(llamadasApi(fetchMock, 'PATCH', `/operaciones/visitas/${VISITA_ID}`)).toHaveLength(0);
    });

    it('quita el titular', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      montar();
      fireEvent.click(within(await filaDe('08:30')).getByRole('button', { name: 'Editar' }));
      fireEvent.change(screen.getByLabelText('Técnico titular'), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(await screen.findByText('Sin titular · cualquier técnico')).toBeInTheDocument();
      expect(cuerpoDe(llamadasApi(fetchMock, 'PATCH', `/operaciones/visitas/${VISITA_ID}`)[0])).toEqual({ tecnicoTitularId: null });
    });

    it('sin cambios no llama al servidor', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      montar();
      fireEvent.click(within(await filaDe('08:30')).getByRole('button', { name: 'Editar' }));
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(await screen.findByText('No hay cambios para guardar.')).toBeInTheDocument();
      expect(llamadasApi(fetchMock, 'PATCH', `/operaciones/visitas/${VISITA_ID}`)).toHaveLength(0);
    });

    it('muestra el 409 si la inspección se inició mientras tanto', async () => {
      simularApiProgramacion(fetchMock, {
        visitas: [visitaApi({ fecha: HOY })],
        respuestas: { patch: json(409, { message: 'La visita ya tiene una inspección iniciada: no se puede reprogramar, cambiar ni cancelar.' }) },
      });
      montar();
      fireEvent.click(within(await filaDe('08:30')).getByRole('button', { name: 'Editar' }));
      fireEvent.change(screen.getByLabelText(/^Nueva hora/), { target: { value: '10:00' } });
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      // Un solo aviso: el error queda en el modal, que sigue abierto.
      expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(/ya tiene una inspección iniciada/);
      expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
      expect(useToasts.getState().toasts.filter((t) => t.tipo === 'error')).toEqual([]);
    });

    it('abre la confirmación fuera de la fila y permite volver o cerrar con Escape sin cancelar la visita', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      montar();
      const fila = await filaDe('08:30');
      const contenido = fila.textContent;
      const cancelar = within(fila).getByRole('button', { name: 'Cancelar visita' });
      fireEvent.click(cancelar);

      const modal = screen.getByRole('dialog', { name: '¿Cancelar esta visita?' });
      expect(modal).toHaveAttribute('aria-modal', 'true');
      expect(modal).toHaveAccessibleDescription('El técnico dejará de verla en su agenda.');
      expect(modal.parentElement).toBe(document.body);
      expect(fila.textContent).toBe(contenido);
      expect(within(fila).getByRole('button', { name: 'Cancelar visita' })).toBe(cancelar);
      const volver = within(modal).getByRole('button', { name: 'No, volver' });
      expect(volver).toHaveFocus();
      fireEvent.click(volver);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(cancelar).toHaveFocus();

      fireEvent.click(cancelar);
      // Escape genera el evento `cancel` en un diálogo nativo.
      fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(cancelar).toHaveFocus();
      expect(llamadasApi(fetchMock, 'DELETE', `/operaciones/visitas/${VISITA_ID}`)).toHaveLength(0);
    });

    it('cancela la visita tras confirmar en el diálogo y la saca de la agenda', async () => {
      simularApiProgramacion(fetchMock, { visitas: [visitaApi({ fecha: HOY })] });
      montar();
      fireEvent.click(within(await filaDe('08:30')).getByRole('button', { name: 'Cancelar visita' }));
      expect(llamadasApi(fetchMock, 'DELETE', `/operaciones/visitas/${VISITA_ID}`)).toHaveLength(0);
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, cancelar visita' }));

      expect(await screen.findByText('No hay visitas programadas para esta fecha.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(llamadasApi(fetchMock, 'DELETE', `/operaciones/visitas/${VISITA_ID}`)).toHaveLength(1);
      expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Visita cancelada.' }));
    });

    it('si el servidor rechaza la cancelación muestra su mensaje', async () => {
      simularApiProgramacion(fetchMock, {
        visitas: [visitaApi({ fecha: HOY })],
        respuestas: { delete: json(409, { message: 'La visita ya tiene una inspección iniciada: no se puede reprogramar, cambiar ni cancelar.' }) },
      });
      montar();
      fireEvent.click(within(await filaDe('08:30')).getByRole('button', { name: 'Cancelar visita' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar visita' }));

      expect(await screen.findByText(/ya tiene una inspección iniciada/)).toBeInTheDocument();
      expect(screen.getByText('08:30')).toBeInTheDocument();
      // Un solo aviso: el error queda en el formulario, sin toast repetido.
      expect(useToasts.getState().toasts.filter((t) => t.tipo === 'error')).toEqual([]);
    });
  });
});
