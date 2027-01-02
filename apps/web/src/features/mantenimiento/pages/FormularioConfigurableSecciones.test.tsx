import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { CatalogosTextoSeccion } from './CatalogosTextoSeccion';
import { EtiquetasCatalogoSeccion } from './EtiquetasCatalogoSeccion';
import { CamposFormularioSeccion } from './CamposFormularioSeccion';
import { useSesion } from '../../../shared/api/sesion';
import { useToasts } from '../../../shared/lib/toast';
import { etiquetaTipoEquipo } from '../model/catalogos-etiquetas';
import { catalogoApi, crearEstadoApi, llamadasA, simularApiMantenimiento, type EstadoApi } from '../pruebas/api-mantenimiento-simulada';
import { esperarToast } from '../../../shared/lib/toast-pruebas';
import { AvisoCambiosSinGuardar } from '../../../shared/ui/molecules/AvisoCambiosSinGuardar';

const fetchMock = vi.fn();

function montar(estado: EstadoApi, elemento: ReactNode) {
  simularApiMantenimiento(fetchMock, estado);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      {elemento}
      <AvisoCambiosSinGuardar />
    </QueryClientProvider>,
  );
}

const tarjeta = (titulo: string) => screen.getByRole('heading', { name: titulo }).closest('.mant-catalogo') as HTMLElement;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  sessionStorage.clear();
  useSesion.setState({ token: 'jwt', usuario: null });
});
afterEach(() => {
  cleanup();
  useToasts.setState({ toasts: [] });
  vi.unstubAllGlobals();
});

describe('Vínculos de hallazgos y acciones correctivas (§7.7)', () => {
  const catalogos = () => [
    catalogoApi('hallazgos', 'Tipos de hallazgo', ['Roedores vivos', 'Cucarachas']),
    catalogoApi('acciones-correctivas', 'Acciones correctivas', ['Refuerzo de cebado']),
    catalogoApi('metodos-aplicacion', 'Métodos de aplicación', ['Aspersión']),
  ];

  it('pide todos los catálogos, incluidos los del formulario de campo', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }), <CatalogosTextoSeccion />);
    fireEvent.click(await screen.findByRole('button', { name: /^Métodos de aplicación/ }));
    expect(llamadasA(fetchMock, 'GET')[0].url).toContain('/mantenimiento/catalogos-texto?todos=true');
    // Un catálogo sin vínculos no ofrece el botón.
    expect(within(tarjeta('Métodos de aplicación')).queryByRole('button', { name: /Servicios donde aparece/ })).toBeNull();
    expect(within(tarjeta('Métodos de aplicación')).queryByText(/Use «Servicios donde aparece»/)).toBeNull();
  });

  it('vincula un hallazgo a tipos de servicio y lo muestra junto al texto', async () => {
    const estado = crearEstadoApi({ catalogos: catalogos() });
    montar(estado, <CatalogosTextoSeccion />);
    await screen.findByRole('heading', { name: 'Tipos de hallazgo' });
    const vinculos = within(tarjeta('Tipos de hallazgo')).getByRole('button', { name: 'Servicios donde aparece Roedores vivos' });
    expect(vinculos).toHaveAccessibleDescription('Use «Servicios donde aparece» para elegir en qué servicios se ofrece cada texto.');
    const fila = () => within(tarjeta('Tipos de hallazgo')).getByText('Roedores vivos').closest('tr') as HTMLElement;
    expect(fila()).toHaveTextContent('Todos los servicios');
    fireEvent.click(vinculos);
    fireEvent.click(screen.getByRole('checkbox', { name: /Desratización/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await within(tarjeta('Tipos de hallazgo')).findByText('Desratización')).toHaveClass('mant-chip');
    expect(fila()).toHaveTextContent('Desratización');
    expect(fila()).not.toHaveTextContent('Todos los servicios');
    expect(llamadasA(fetchMock, 'PUT', '/hallazgos/vinculos')[0].cuerpo).toEqual({ vinculos: { 'Roedores vivos': { servicios: ['DRT'] } } });
  });

  it('una acción correctiva se vincula también a hallazgos', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }), <CatalogosTextoSeccion />);
    fireEvent.click(await screen.findByRole('button', { name: /^Acciones correctivas/ }));
    fireEvent.click(within(tarjeta('Acciones correctivas')).getByRole('button', { name: 'Servicios donde aparece Refuerzo de cebado' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Roedores vivos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await within(tarjeta('Acciones correctivas')).findByText('Responde a: Roedores vivos');
    expect(llamadasA(fetchMock, 'PUT', '/acciones-correctivas/vinculos')[0].cuerpo).toEqual({
      vinculos: { 'Refuerzo de cebado': { hallazgos: ['Roedores vivos'] } },
    });
  });

  it('alterna entre Vínculos, Quitar y Editar sin mostrar dos paneles', async () => {
    montar(crearEstadoApi({ catalogos: catalogos() }), <CatalogosTextoSeccion />);
    await screen.findByRole('heading', { name: 'Tipos de hallazgo' });
    const vinculos = screen.getByRole('button', { name: 'Servicios donde aparece Roedores vivos' });
    const quitar = screen.getByRole('button', { name: 'Quitar Roedores vivos' });
    const editar = screen.getByRole('button', { name: 'Editar Roedores vivos' });

    fireEvent.click(vinculos);
    expect(vinculos).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(quitar);
    expect(screen.queryByRole('group', { name: /Dónde se ofrece/ })).toBeNull();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(editar);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Texto de Roedores vivos' })).toHaveFocus();
    fireEvent.click(vinculos);
    expect(screen.queryByRole('textbox', { name: 'Texto de Roedores vivos' })).toBeNull();
    expect(screen.getByRole('group', { name: /Dónde se ofrece/ })).toBeInTheDocument();
  });
});

describe('EtiquetasCatalogoSeccion (§13)', () => {
  const lista = () => within(screen.getByRole('navigation', { name: 'Etiquetas de códigos' }));
  /** Pasa a otra lista del costado: se muestra una a la vez. */
  async function abrir(titulo: string) {
    await screen.findByRole('navigation', { name: 'Etiquetas de códigos' });
    fireEvent.click(lista().getByRole('button', { name: new RegExp(`^${titulo}`) }));
    return (await screen.findByRole('heading', { name: titulo })).closest('.mant-catalogo') as HTMLElement;
  }

  it('muestra una lista a la vez y «Guardar cambios» solo se habilita si algo cambió', async () => {
    montar(crearEstadoApi(), <EtiquetasCatalogoSeccion />);
    const cebo = await abrir('Tipos de cebo');
    expect(lista().getByRole('button', { current: true })).toHaveTextContent('Tipos de cebo');
    expect(screen.queryByRole('heading', { name: 'Tipos de equipo' })).toBeNull();
    const guardar = within(cebo).getByRole('button', { name: 'Guardar cambios' });
    const pellets = within(cebo).getByLabelText('Etiqueta de PELLETS');
    const original = (pellets as HTMLInputElement).value;
    expect(guardar).toBeDisabled();
    fireEvent.change(pellets, { target: { value: 'Pellets verdes' } });
    expect(guardar).toBeEnabled();
    expect(within(cebo).getByRole('status')).toHaveTextContent('Hay cambios sin guardar');
    fireEvent.change(pellets, { target: { value: original } });
    expect(guardar).toBeDisabled();
  });

  it('avisa antes de perder lo escrito al pasar a otra lista', async () => {
    montar(crearEstadoApi(), <EtiquetasCatalogoSeccion />);
    const cebo = await abrir('Tipos de cebo');
    fireEvent.change(within(cebo).getByLabelText('Etiqueta de PELLETS'), { target: { value: 'Pellets verdes' } });

    fireEvent.click(lista().getByRole('button', { name: /^Tipos de equipo/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Hay cambios sin guardar' })).getByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText('Etiqueta de PELLETS')).toHaveValue('Pellets verdes');

    fireEvent.click(lista().getByRole('button', { name: /^Tipos de equipo/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Descartar cambios' }));
    expect(await screen.findByRole('heading', { name: 'Tipos de equipo' })).toBeInTheDocument();
    // Ya no queda nada pendiente: volver no pregunta y muestra lo guardado.
    await abrir('Tipos de cebo');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('Etiqueta de PELLETS')).not.toHaveValue('Pellets verdes');
    expect(llamadasA(fetchMock, 'PUT')).toHaveLength(0);
  });
  it('cambia la etiqueta de un código fijo y la usan las demás pantallas', async () => {
    montar(crearEstadoApi(), <EtiquetasCatalogoSeccion />);
    const tipos = await abrir('Tipos de equipo');
    expect(within(tipos).getByText('NEBULIZACION')).toBeInTheDocument();
    fireEvent.change(within(tipos).getByLabelText('Etiqueta de NEBULIZACION'), { target: { value: 'Nebulización en frío' } });
    fireEvent.click(within(tipos).getByRole('button', { name: 'Guardar cambios' }));
    await vi.waitFor(() => expect(etiquetaTipoEquipo('NEBULIZACION')).toBe('Nebulización en frío'));
    await esperarToast('Etiquetas de Tipos de equipo guardadas.');
    const [put] = llamadasA(fetchMock, 'PUT', '/etiquetas-catalogo/tipos-equipo');
    expect((put.cuerpo as { opciones: Array<{ codigo: string; etiqueta: string }> }).opciones).toContainEqual({ codigo: 'NEBULIZACION', etiqueta: 'Nebulización en frío' });
    expect(screen.getByText(/no cambian los documentos ya cerrados/)).toBeInTheDocument();
  });

  it('no guarda una etiqueta vacía', async () => {
    montar(crearEstadoApi(), <EtiquetasCatalogoSeccion />);
    const cebo = await abrir('Tipos de cebo');
    fireEvent.change(within(cebo).getByLabelText('Etiqueta de PELLETS'), { target: { value: ' ' } });
    fireEvent.click(within(cebo).getByRole('button', { name: 'Guardar cambios' }));
    expect(await within(cebo).findByRole('alert')).toHaveTextContent('Ninguna etiqueta puede quedar vacía');
    expect(llamadasA(fetchMock, 'PUT')).toHaveLength(0);
  });

  it('agrega, renombra, desactiva y reactiva una opción personalizada sin cambiar las etiquetas fijas', async () => {
    const estado = crearEstadoApi();
    montar(estado, <EtiquetasCatalogoSeccion />);
    await abrir('Tipos de equipo');
    const formulario = await screen.findByRole('form', { name: 'Agregar opción a Tipos de equipo' });
    const tipos = within(tarjeta('Tipos de equipo'));
    fireEvent.change(within(formulario).getByLabelText('Código'), { target: { value: ' dron_1 ' } });
    fireEvent.change(within(formulario).getByLabelText('Etiqueta'), { target: { value: ' Dron ' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Agregar opción' }));
    const etiqueta = await tipos.findByLabelText('Etiqueta de DRON_1');
    const fila = within(etiqueta.closest('tr') as HTMLElement);
    expect(fila.getByText('DRON_1')).toBeInTheDocument();
    expect(fila.getByText('Activa')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'POST', '/catalogos-personalizados/tipos-equipo')[0].cuerpo).toEqual({ codigo: 'DRON_1', etiqueta: 'Dron' });
    await esperarToast('Opción DRON_1 agregada a Tipos de equipo.');
    expect(etiqueta.closest('tr')).toHaveClass('dt__fila--nueva');

    fireEvent.change(etiqueta, { target: { value: 'Dron aspersor' } });
    fireEvent.click(tipos.getByRole('button', { name: 'Guardar cambios' }));
    await vi.waitFor(() => {
      expect(estado.catalogosPersonalizados['tipos-equipo']?.[0].etiqueta).toBe('Dron aspersor');
      expect(tipos.getByRole('button', { name: 'Desactivar DRON_1' })).toBeEnabled();
    });
    const ruta = '/catalogos-personalizados/tipos-equipo/DRON_1';
    const desactivar = tipos.getByRole('button', { name: 'Desactivar DRON_1' });
    fireEvent.click(desactivar);
    let dialogo = screen.getByRole('dialog', { name: 'Desactivar DRON_1' });
    expect(dialogo).toHaveAccessibleDescription(/formularios nuevos.*registros existentes.*reactivarla en cualquier momento/i);
    expect(llamadasA(fetchMock, 'PATCH', ruta).map((llamada) => llamada.cuerpo)).toEqual([{ etiqueta: 'Dron aspersor' }]);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fila.getByText('Activa')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH', ruta)).toHaveLength(1);

    fireEvent.click(desactivar);
    dialogo = screen.getByRole('dialog', { name: 'Desactivar DRON_1' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Desactivar' }));
    expect(await fila.findByText('Inactiva')).toBeInTheDocument();
    expect(estado.catalogosPersonalizados['tipos-equipo']).toEqual([{ codigo: 'DRON_1', etiqueta: 'Dron aspersor', activo: false }]);
    expect(llamadasA(fetchMock, 'PATCH', ruta)[1].cuerpo).toEqual({ activo: false });

    const reactivar = fila.getByRole('button', { name: 'Reactivar DRON_1' });
    await vi.waitFor(() => expect(reactivar).toBeEnabled());
    fireEvent.click(reactivar);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await fila.findByText('Activa')).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH', ruta)[2].cuerpo).toEqual({ activo: true });
    expect(tipos.queryByRole('button', { name: 'Desactivar NEBULIZACION' })).not.toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PUT', '/etiquetas-catalogo/tipos-equipo')).toHaveLength(0);
  });

  it('rechaza duplicados de códigos fijos y de opciones personalizadas inactivas', async () => {
    const estado = crearEstadoApi({ catalogosPersonalizados: {
      'tipos-equipo': [{ codigo: 'DRON', etiqueta: 'Dron', activo: false }],
    } });
    montar(estado, <EtiquetasCatalogoSeccion />);
    await abrir('Tipos de equipo');
    const formulario = await screen.findByRole('form', { name: 'Agregar opción a Tipos de equipo' });
    fireEvent.change(within(formulario).getByLabelText('Etiqueta'), { target: { value: 'Nueva etiqueta' } });
    for (const codigo of [' nebulizacion ', ' dron ']) {
      fireEvent.change(within(formulario).getByLabelText('Código'), { target: { value: codigo } });
      fireEvent.click(within(formulario).getByRole('button', { name: 'Agregar opción' }));
      expect(within(tarjeta('Tipos de equipo')).getByRole('alert')).toHaveTextContent('Ya existe una opción con ese código');
    }
    expect(llamadasA(fetchMock, 'POST', '/catalogos-personalizados/tipos-equipo')).toHaveLength(0);
  });

  it('no acepta códigos de 1 carácter, que los formularios no ofrecerían', async () => {
    montar(crearEstadoApi(), <EtiquetasCatalogoSeccion />);
    await abrir('Tipos de equipo');
    const formulario = await screen.findByRole('form', { name: 'Agregar opción a Tipos de equipo' });
    expect(within(formulario).getByLabelText('Código')).toHaveAttribute('maxLength', '40');
    fireEvent.change(within(formulario).getByLabelText('Código'), { target: { value: 'a' } });
    fireEvent.change(within(formulario).getByLabelText('Etiqueta'), { target: { value: 'Nueva' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Agregar opción' }));
    expect(within(tarjeta('Tipos de equipo')).getByRole('alert')).toHaveTextContent('de 2 a 40');
    expect(llamadasA(fetchMock, 'POST')).toHaveLength(0);
  });

  it('no ofrece agregar tipos de cebo (lista fija en la app), pero deja ver y desactivar los que ya existían', async () => {
    montar(crearEstadoApi({ catalogosPersonalizados: {
      'tipos-cebo': [{ codigo: 'GRANULADO', etiqueta: 'Granulado', activo: true }],
    } }), <EtiquetasCatalogoSeccion />);
    const cebo = within(await abrir('Tipos de cebo'));
    expect(await cebo.findByRole('button', { name: 'Desactivar GRANULADO' })).toBeInTheDocument();
    expect(cebo.queryByRole('form')).toBeNull();
    expect(cebo.getByText(/lista fija de tipos de cebo/)).toBeInTheDocument();
    expect(cebo.getByRole('button', { name: 'Desactivar GRANULADO' })).toBeInTheDocument();
  });
});

describe('CamposFormularioSeccion (§4.5)', () => {
  const campoLista = {
    id: 'aaaaaaaa-0000-4000-8000-000000000001',
    etiqueta: 'Turno',
    bloque: 'CONFORMIDAD',
    tipoServicio: 'DRT',
    tipo: 'LISTA',
    requerido: true,
    opciones: ['Mañana', 'Tarde'],
    orden: 2,
    activo: true,
  };
  const rutaCampo = `/campos-personalizados/${campoLista.id}`;

  async function abrirAlta() {
    const nuevo = await screen.findByRole('button', { name: 'Nuevo campo' });
    fireEvent.click(nuevo);
    return within(screen.getByRole('dialog', { name: 'Nuevo campo' }));
  }

  it('abre el formulario estándar en un diálogo que se cierra con Escape o con el botón Cerrar', async () => {
    montar(crearEstadoApi(), <CamposFormularioSeccion />);
    const nuevo = await screen.findByRole('button', { name: 'Nuevo campo' });
    expect(screen.queryByLabelText('Nombre del campo')).toBeNull();
    fireEvent.click(nuevo);
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo campo' });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    const bloque = within(dialogo).getByRole('group', { name: 'Definición del campo' });
    expect(bloque).toHaveClass('ff-bloque');
    for (const etiqueta of ['Nombre del campo', 'Bloque', 'Tipo de servicio', 'Tipo de dato']) {
      expect(within(bloque).getByLabelText(etiqueta).closest('.ff-campo')).not.toBeNull();
    }
    const nombre = within(dialogo).getByLabelText('Nombre del campo');
    expect(nombre).toHaveFocus();
    fireEvent.change(nombre, { target: { value: 'Borrador' } });
    fireEvent.keyDown(nombre, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(nuevo).toHaveFocus();

    const alta = await abrirAlta();
    expect(alta.getByLabelText('Nombre del campo')).toHaveValue('');
    fireEvent.click(alta.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(nuevo).toHaveFocus();
  });

  it('agrega un campo de lista desde el diálogo y muestra sus opciones en la tabla', async () => {
    montar(crearEstadoApi(), <CamposFormularioSeccion />);
    expect(await screen.findByText('Aún no hay campos agregados al formulario.')).toBeInTheDocument();
    const alta = await abrirAlta();
    fireEvent.change(alta.getByLabelText('Nombre del campo'), { target: { value: 'Turno' } });
    fireEvent.change(alta.getByLabelText('Bloque'), { target: { value: 'CONFORMIDAD' } });
    fireEvent.change(alta.getByLabelText('Tipo de dato'), { target: { value: 'LISTA' } });
    fireEvent.change(alta.getByLabelText('Opciones (una por línea)'), { target: { value: 'Mañana\nTarde\n' } });
    fireEvent.click(alta.getByLabelText('Obligatorio'));
    fireEvent.click(alta.getByRole('button', { name: 'Agregar campo' }));

    const fila = (await screen.findByRole('cell', { name: 'Turno' })).closest('tr') as HTMLElement;
    expect(fila).toHaveTextContent('Conformidad del cliente');
    expect(fila).toHaveTextContent('Todos los servicios');
    expect(fila).toHaveTextContent('Lista de opciones: Mañana, Tarde');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Campo agregado.' }));
    expect(llamadasA(fetchMock, 'POST', '/campos-personalizados')[0].cuerpo).toEqual({
      tipoServicio: null,
      bloque: 'CONFORMIDAD',
      etiqueta: 'Turno',
      tipo: 'LISTA',
      requerido: true,
      opciones: ['Mañana', 'Tarde'],
      orden: 0,
    });
  });

  it('precarga todos los datos y guarda los cambios desde el botón Editar', async () => {
    const estado = crearEstadoApi({ campos: [{ ...campoLista }] });
    montar(estado, <CamposFormularioSeccion />);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Turno' }));
    const editar = within(screen.getByRole('dialog', { name: 'Editar campo' }));
    const nombre = editar.getByLabelText('Nombre del campo');
    const bloque = editar.getByLabelText('Bloque');
    const servicio = editar.getByLabelText('Tipo de servicio');
    const obligatorio = editar.getByLabelText('Obligatorio');
    const opciones = editar.getByLabelText('Opciones (una por línea)');
    expect(nombre).toHaveValue('Turno');
    expect(bloque).toHaveValue('CONFORMIDAD');
    expect(servicio).toHaveValue('DRT');
    expect(editar.getByLabelText('Tipo de dato')).toHaveValue('LISTA');
    expect(obligatorio).toBeChecked();
    expect(opciones).toHaveValue('Mañana\nTarde');

    fireEvent.change(nombre, { target: { value: 'Horario' } });
    fireEvent.change(bloque, { target: { value: 'IDENTIFICACION' } });
    fireEvent.change(servicio, { target: { value: '' } });
    fireEvent.click(obligatorio);
    fireEvent.change(opciones, { target: { value: 'Día\n Noche ' } });
    fireEvent.click(editar.getByRole('button', { name: 'Guardar cambios' }));

    const fila = (await screen.findByRole('cell', { name: 'Horario' })).closest('tr');
    expect(fila).toHaveTextContent('Lista de opciones: Día, Noche');
    expect(llamadasA(fetchMock, 'PATCH', rutaCampo)[0].cuerpo).toEqual({
      etiqueta: 'Horario', bloque: 'IDENTIFICACION', tipoServicio: null, tipo: 'LISTA', requerido: false, opciones: ['Día', 'Noche'],
    });
    expect(estado.campos[0]).toMatchObject({ activo: true, orden: 2 });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'exito', mensaje: 'Campo actualizado.' }));

    const buscar = screen.getByRole('searchbox', { name: 'Buscar en la tabla' });
    fireEvent.change(buscar, { target: { value: 'Tarde' } });
    expect(screen.getByText('No hay campos que coincidan con la búsqueda.')).toBeInTheDocument();
    fireEvent.change(buscar, { target: { value: 'Noche' } });
    expect(screen.getByRole('cell', { name: 'Horario' })).toBeInTheDocument();
  });

  it('pide confirmación al desactivar y reactiva directamente', async () => {
    montar(crearEstadoApi({ campos: [{ ...campoLista }] }), <CamposFormularioSeccion />);
    const desactivar = await screen.findByRole('button', { name: 'Desactivar Turno' });
    fireEvent.click(desactivar);
    const dialogo = screen.getByRole('dialog', { name: 'Desactivar Turno' });
    expect(dialogo).toHaveAccessibleDescription(/visitas nuevas no pedirán.*inspecciones existentes conservarán.*reactivarlo/i);
    expect(llamadasA(fetchMock, 'PATCH', rutaCampo)).toHaveLength(0);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(llamadasA(fetchMock, 'PATCH', rutaCampo)).toHaveLength(0);

    fireEvent.click(desactivar);
    const confirmar = within(screen.getByRole('dialog', { name: 'Desactivar Turno' }));
    fireEvent.click(confirmar.getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByRole('cell', { name: 'Inactivo' })).toBeInTheDocument();
    const activar = screen.getByRole('button', { name: 'Activar Turno' });
    await vi.waitFor(() => expect(activar).toBeEnabled());
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(activar);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('cell', { name: 'Activo' })).toBeInTheDocument();
    expect(llamadasA(fetchMock, 'PATCH', rutaCampo).map(({ cuerpo }) => cuerpo)).toEqual([{ activo: false }, { activo: true }]);
  });

  it('una lista sin opciones no se envía', async () => {
    montar(crearEstadoApi(), <CamposFormularioSeccion />);
    const alta = await abrirAlta();
    fireEvent.change(alta.getByLabelText('Nombre del campo'), { target: { value: 'Turno' } });
    fireEvent.change(alta.getByLabelText('Tipo de dato'), { target: { value: 'LISTA' } });
    fireEvent.click(alta.getByRole('button', { name: 'Agregar campo' }));
    expect(alta.getByRole('alert')).toHaveTextContent('Una lista necesita al menos una opción');
    expect(llamadasA(fetchMock, 'POST')).toHaveLength(0);
  });

  it('muestra el error de guardado y conserva el borrador', async () => {
    montar(crearEstadoApi({ rol: 'SUPERVISOR' }), <CamposFormularioSeccion />);
    const alta = await abrirAlta();
    fireEvent.change(alta.getByLabelText('Nombre del campo'), { target: { value: 'Turno' } });
    fireEvent.click(alta.getByRole('button', { name: 'Agregar campo' }));

    await vi.waitFor(() => {
      expect(useToasts.getState().toasts).toContainEqual(expect.objectContaining({ tipo: 'error' }));
      expect(alta.getByRole('button', { name: 'Agregar campo' })).toBeEnabled();
    });
    expect(screen.getByRole('dialog', { name: 'Nuevo campo' })).toBeInTheDocument();
    expect(alta.getByLabelText('Nombre del campo')).toHaveValue('Turno');
  });
});
