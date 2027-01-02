import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from './App';
import { asignarClavePersonal } from '../features/mantenimiento/api/personal-api';
import { useSesion } from '../shared/api/sesion';
import { useToasts } from '../shared/lib/toast';

vi.mock('../features/mantenimiento/api/personal-api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../features/mantenimiento/api/personal-api')>(),
  asignarClavePersonal: vi.fn(),
}));

const usuario = (cargo: 'ADMINISTRADOR' | 'SUPERVISOR') => ({
  id: '3f0c6d5e-0d1a-4f43-9d0e-2f3a8f6f9a11',
  dni: '12345678',
  nombres: 'Rosa',
  apellidos: 'Agárate',
  cargo,
  usuario: 'r.salas',
});

beforeEach(() => {
  sessionStorage.clear();
  window.localStorage.clear();
  useSesion.getState().cerrar();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const ruta = new URL(url).pathname;
    const datos = ruta.endsWith('/catalogos-texto') || ruta.endsWith('/etiquetas-catalogo')
      ? []
      : { total: 0, limit: 100, offset: 0, items: [] };
    return new Response(JSON.stringify(datos), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
});

afterEach(() => {
  act(() => {
    useSesion.getState().cerrar();
    useToasts.setState({ toasts: [] });
  });
  vi.unstubAllGlobals();
});

describe('App: acceso según la sesión del API', () => {
  it('sin sesión muestra el ingreso con usuario y contraseña', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Ingreso al sistema' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Rol de acceso' })).not.toBeInTheDocument();
  });

  it('con sesión toma el rol del usuario del API y permite cerrar la sesión', () => {
    useSesion.getState().iniciar('jwt', usuario('SUPERVISOR'));
    render(<App />);

    const menu = within(screen.getByRole('navigation', { name: 'Menú principal' }));
    expect(menu.getByText('Supervisor')).toBeInTheDocument();
    expect(menu.getByRole('list', { name: 'Operación' })).toBeVisible();
    expect(menu.getByRole('list', { name: 'Gestión' })).toBeVisible();
    expect(menu.queryByRole('list', { name: 'Control' })).not.toBeInTheDocument();
    expect(menu.queryByRole('button', { name: 'Auditoría' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(useSesion.getState().token).toBeNull();
    expect(screen.getByRole('heading', { name: 'Ingreso al sistema' })).toBeInTheDocument();
  });

  it('el Administrador ve las opciones agrupadas por Operación, Gestión y Control', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);

    const menu = within(screen.getByRole('navigation', { name: 'Menú principal' }));
    const opcionesPorGrupo = {
      Operación: ['Panel de control', 'Programación', 'Clientes', 'Documentos', 'Mapa Murino'],
      Gestión: ['Inventario', 'Mantenimiento'],
      Control: ['Auditoría'],
    };
    for (const [titulo, opciones] of Object.entries(opcionesPorGrupo)) {
      expect(menu.getByText(titulo)).toBeVisible();
      const grupo = within(menu.getByRole('list', { name: titulo }));
      expect(grupo.getAllByRole('button')).toEqual(opciones.map((name) => grupo.getByRole('button', { name })));
    }
  });

  it('al cambiar de pantalla el contenido vuelve arriba: el contenedor con scroll se reinicia', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    const { container } = render(<App />);
    const contenidoAntes = container.querySelector('.app-shell__stage');

    fireEvent.click(screen.getByRole('button', { name: 'Programación' }));

    const contenidoDespues = container.querySelector('.app-shell__stage');
    expect(contenidoAntes).not.toBeNull();
    expect(contenidoDespues).not.toBe(contenidoAntes);
  });

  it('permanecer en la misma pantalla conserva el contenedor del contenido', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    const { container } = render(<App />);
    const contenidoAntes = container.querySelector('.app-shell__stage');

    fireEvent.click(screen.getByRole('button', { name: 'Panel de control' }));

    expect(container.querySelector('.app-shell__stage')).toBe(contenidoAntes);
  });
});

describe('App: acceso directo «Ver documentos pendientes» en el panel de control', () => {
  it.each(['ADMINISTRADOR', 'SUPERVISOR'] as const)('%s: abre Documentos filtrado en «En revisión»', async (cargo) => {
    useSesion.getState().iniciar('jwt', usuario(cargo));
    render(<App />);

    expect(screen.queryByRole('button', { name: 'Nuevo cliente' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver documentos pendientes' }));

    expect(await screen.findByRole('heading', { name: 'Documentos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Documentos' })).toHaveClass('app-shell__nav-btn--activo');
    expect(screen.getByRole('button', { name: /^En revisión/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('entrar a Documentos desde el menú muestra todos los estados', async () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver documentos pendientes' }));
    await screen.findByRole('heading', { name: 'Documentos' });

    fireEvent.click(screen.getByRole('button', { name: 'Panel de control' }));
    fireEvent.click(screen.getByRole('button', { name: 'Documentos' }));

    expect(screen.getByRole('button', { name: /^Todos/ })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('App: barra lateral plegable', () => {
  it('empieza desplegada y la barra plegada conserva la navegación y los controles de sesión', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);

    const ocultar = screen.getByRole('button', { name: 'Ocultar menú' });
    expect(ocultar).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Programación' })).toBeInTheDocument();

    fireEvent.click(ocultar);

    const menu = within(screen.getByRole('navigation', { name: 'Menú principal' }));
    for (const nombre of ['Panel de control', 'Programación', 'Clientes', 'Documentos', 'Mapa Murino', 'Mantenimiento', 'Inventario', 'Auditoría']) {
      const boton = menu.getByRole('button', { name: nombre });
      expect(boton).toBeVisible();
      expect(boton).toBeEnabled();
      expect(boton).toHaveAttribute('title', nombre);
      expect(boton.querySelector('svg')).toBeInTheDocument();
    }
    expect(menu.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    expect(menu.getByRole('button', { name: /Cambiar a modo/ })).toBeVisible();
    expect(menu.getByRole('button', { name: 'Mi cuenta' })).toBeVisible();
    expect(menu.getByText('Operación')).not.toBeVisible();
    expect(menu.getByText('Gestión')).not.toBeVisible();
    expect(menu.getByText('Control')).not.toBeVisible();
    const mostrar = screen.getByRole('button', { name: 'Mostrar menú' });
    expect(mostrar).toHaveAttribute('aria-expanded', 'false');

    const programacion = menu.getByRole('button', { name: 'Programación' });
    fireEvent.click(programacion);
    expect(screen.getByRole('heading', { name: 'Programación de visitas' })).toBeVisible();
    expect(programacion).toHaveAttribute('aria-current', 'page');
    expect(mostrar).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(mostrar);
    expect(screen.getByRole('button', { name: 'Ocultar menú' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('con la barra oculta el contenido sigue en pantalla', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    const { container } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));

    expect(container.querySelector('.app-shell__stage')).not.toBeNull();
    expect(container.querySelector('.app-shell--barra-oculta')).not.toBeNull();
  });

  it('recuerda la preferencia al recargar', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));
    unmount();

    render(<App />);

    expect(screen.getByRole('button', { name: 'Mostrar menú' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Programación' })).toBeVisible();
  });

  it('la preferencia es de cada usuario: otro usuario en el mismo navegador la ve desplegada', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));
    unmount();

    useSesion.getState().iniciar('jwt', { ...usuario('SUPERVISOR'), usuario: 'd.rivas' });
    render(<App />);

    expect(screen.getByRole('button', { name: 'Ocultar menú' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Programación' })).toBeInTheDocument();
  });

  it('al cambiar de usuario sin recargar no se hereda la preferencia del anterior', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar menú' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    window.localStorage.setItem('gafer-barra-lateral:r.salas', 'oculta');

    act(() => {
      useSesion.getState().iniciar('jwt', { ...usuario('SUPERVISOR'), usuario: 'd.rivas' });
    });

    expect(screen.getByRole('button', { name: 'Ocultar menú' })).toBeInTheDocument();

    act(() => {
      useSesion.getState().cerrar();
      useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    });

    expect(screen.getByRole('button', { name: 'Mostrar menú' })).toBeInTheDocument();
  });
});

describe('App: elegir en el menú la pantalla en la que ya se está (H-010)', () => {
  const menu = (nombre: string) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Menú principal' })).getByRole('button', { name: nombre }));

  beforeEach(() => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);
  });

  it('desde un formulario de Mantenimiento sin cambios vuelve a la lista de su sección', async () => {
    menu('Mantenimiento');
    fireEvent.click(screen.getByRole('button', { name: 'Proveedores' }));
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo proveedor/ }));
    expect(screen.getByRole('heading', { name: 'Nuevo proveedor' })).toBeVisible();

    menu('Mantenimiento');

    expect(screen.queryByRole('heading', { name: 'Nuevo proveedor' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Proveedores' })).toHaveAttribute('aria-current', 'true');
  });

  it.each(['Mantenimiento', 'Documentos'])('con cambios sin guardar pregunta antes de ir a %s', async (destino) => {
    menu('Mantenimiento');
    fireEvent.click(screen.getByRole('button', { name: 'Proveedores' }));
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo proveedor/ }));
    fireEvent.change(screen.getByLabelText(/Razón social/), { target: { value: 'Distribuidora Demo' } });

    menu(destino);
    const dialogo = screen.getByRole('dialog', { name: 'Hay cambios sin guardar' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText(/Razón social/)).toHaveValue('Distribuidora Demo');

    menu(destino);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(screen.queryByLabelText(/Razón social/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: destino })).toBeVisible();

    // Descartado, el menú ya no pregunta.
    menu('Programación');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('«Cerrar sesión» y «Volver sin guardar» preguntan con un formulario a medias', async () => {
    const cerrarSesion = () => fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    menu('Mantenimiento');
    fireEvent.click(screen.getByRole('button', { name: 'Proveedores' }));
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo proveedor/ }));
    fireEvent.change(screen.getByLabelText(/Razón social/), { target: { value: 'Distribuidora Demo' } });

    fireEvent.click(screen.getByRole('button', { name: 'Volver sin guardar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    cerrarSesion();
    expect(screen.getByRole('dialog', { name: 'Hay cambios sin guardar' })).toHaveAccessibleDescription('Si cierra la sesión se perderá lo que escribió.');
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText(/Razón social/)).toHaveValue('Distribuidora Demo');
    expect(useSesion.getState().token).toBe('jwt');

    cerrarSesion();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(screen.getByRole('heading', { name: 'Ingreso al sistema' })).toBeInTheDocument();
  });

  it('si el servidor termina la sesión no pregunta, ni el aviso abierto reaparece al volver a entrar', async () => {
    menu('Mantenimiento');
    fireEvent.click(screen.getByRole('button', { name: 'Proveedores' }));
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo proveedor/ }));
    fireEvent.change(screen.getByLabelText(/Razón social/), { target: { value: 'Distribuidora Demo' } });
    menu('Documentos');
    expect(screen.getByRole('dialog', { name: 'Hay cambios sin guardar' })).toBeInTheDocument();

    act(() => useSesion.getState().terminar('Su sesión terminó.'));
    expect(screen.getByRole('heading', { name: 'Ingreso al sistema' })).toBeInTheDocument();
    const cierre = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cierre);
    expect(cierre.defaultPrevented).toBe(false);

    act(() => useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR')));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('desde el alta de un cliente vuelve a la cartera', async () => {
    menu('Clientes');
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo cliente|Alta rápida/ }));
    expect(screen.queryByRole('heading', { name: 'Clientes' })).not.toBeInTheDocument();
    menu('Clientes');
    expect(await screen.findByRole('button', { name: /Nuevo cliente|Alta rápida/ })).toBeVisible();
  });
});

describe('App: Mi cuenta', () => {
  beforeEach(() => {
    vi.mocked(asignarClavePersonal).mockReset().mockResolvedValue(undefined);
  });

  it('con una contraseña a medio escribir pregunta antes de cerrar la ventana', () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Mi cuenta' }));
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'abc' } });
    fireEvent.keyDown(screen.getByLabelText('Nueva contraseña'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(screen.getByLabelText('Nueva contraseña')).toHaveValue('abc');

    fireEvent.click(screen.getByRole('button', { name: 'Gestionar usuarios y personal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Personal' })).toHaveAttribute('aria-current', 'true');
  });

  it('el Supervisor consulta su cuenta y cierra el diálogo con Escape', () => {
    useSesion.getState().iniciar('jwt', usuario('SUPERVISOR'));
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar menú' }));
    const cuenta = screen.getByRole('button', { name: 'Mi cuenta' });
    fireEvent.click(cuenta);

    const dialogo = screen.getByRole('dialog', { name: 'Mi cuenta' });
    const modal = within(dialogo);
    expect(modal.getByText('Rosa Agárate')).toBeVisible();
    expect(modal.getByText('r.salas')).toBeVisible();
    expect(modal.getByText('Supervisor')).toBeVisible();
    expect(modal.getByText('Para restablecer su contraseña, solicítelo al Administrador.')).toBeVisible();
    expect(modal.queryByRole('form', { name: 'Cambiar mi contraseña' })).not.toBeInTheDocument();
    expect(modal.queryByRole('button', { name: 'Gestionar usuarios y personal' })).not.toBeInTheDocument();

    const cerrar = modal.getByRole('button', { name: 'Cerrar Mi cuenta' });
    expect(cerrar).toHaveFocus();
    fireEvent.keyDown(cerrar, { key: 'Escape' });
    expect(dialogo).not.toBeInTheDocument();
    expect(cuenta).toHaveFocus();
  });

  it('el atajo abre Mantenimiento en Personal, también desde otra sección de Mantenimiento', async () => {
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);

    const cuenta = screen.getByRole('button', { name: 'Mi cuenta' });
    fireEvent.click(cuenta);
    const dialogo = screen.getByRole('dialog', { name: 'Mi cuenta' });
    expect(within(dialogo).getByText('Administrador')).toBeVisible();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Gestionar usuarios y personal' }));

    expect(dialogo).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mantenimiento' })).toBeVisible();
    const secciones = within(screen.getByRole('navigation', { name: 'Secciones de mantenimiento' }));
    expect(secciones.getByRole('button', { name: 'Personal' })).toHaveAttribute('aria-current', 'true');

    fireEvent.click(secciones.getByRole('button', { name: 'Equipos' }));
    fireEvent.click(cuenta);
    fireEvent.click(screen.getByRole('button', { name: 'Gestionar usuarios y personal' }));

    const seccionesActuales = within(screen.getByRole('navigation', { name: 'Secciones de mantenimiento' }));
    expect(seccionesActuales.getByRole('button', { name: 'Personal' })).toHaveAttribute('aria-current', 'true');
    expect(await screen.findByRole('button', { name: 'Nueva persona' })).toBeVisible();
  });

  it('valida la longitud y la confirmación antes de actualizar la contraseña del Administrador', async () => {
    const administrador = usuario('ADMINISTRADOR');
    useSesion.getState().iniciar('jwt', administrador);
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Mi cuenta' }));
    const modal = within(screen.getByRole('dialog', { name: 'Mi cuenta' }));
    const clave = modal.getByLabelText('Nueva contraseña');
    const confirmacion = modal.getByLabelText('Confirmar contraseña');
    const guardar = modal.getByRole('button', { name: 'Guardar contraseña' });

    fireEvent.change(clave, { target: { value: 'Corta123' } });
    fireEvent.change(confirmacion, { target: { value: 'Corta123' } });
    fireEvent.click(guardar);
    expect(clave).toHaveAccessibleDescription('La contraseña debe tener al menos 12 caracteres');
    expect(clave).toHaveFocus();

    const nuevaClave = 'Prueba-local-123';
    fireEvent.change(clave, { target: { value: nuevaClave } });
    fireEvent.click(guardar);
    expect(confirmacion).toHaveAccessibleDescription('Las contraseñas no coinciden.');
    expect(asignarClavePersonal).not.toHaveBeenCalled();

    fireEvent.change(confirmacion, { target: { value: nuevaClave } });
    fireEvent.click(guardar);

    expect(await screen.findByText('Contraseña actualizada.')).toBeVisible();
    expect(asignarClavePersonal).toHaveBeenCalledTimes(1);
    expect(asignarClavePersonal).toHaveBeenCalledWith(administrador.id, nuevaClave);
    expect(clave).toHaveValue('');
    expect(confirmacion).toHaveValue('');
  });
});

describe('App: menú en pantallas angostas', () => {
  const original = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((consulta: string) => ({ ...original(consulta), matches: consulta === '(max-width: 720px)' })) as typeof window.matchMedia;
    useSesion.getState().iniciar('jwt', usuario('ADMINISTRADOR'));
    render(<App />);
  });
  afterEach(() => {
    window.matchMedia = original;
  });
  const boton = () => screen.getByRole('button', { name: 'Abrir menú' });
  function abrir() {
    fireEvent.click(boton());
    return screen.getByRole('dialog', { name: 'Menú' });
  }

  it('una barra con la sección reemplaza al menú; el panel se cierra al elegir y muestra la nueva sección', () => {
    const barra = boton().closest('header') as HTMLElement;
    expect(within(barra).getByText('Panel de control')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Menú principal' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ocultar menú' })).toBeNull();

    const menu = within(abrir());
    expect(menu.getByRole('button', { name: 'Panel de control', current: 'page' })).toHaveFocus();
    for (const nombre of ['Mi cuenta', 'Cerrar sesión', /Cambiar a modo/]) expect(menu.getByRole('button', { name: nombre })).toBeInTheDocument();
    fireEvent.click(menu.getByRole('button', { name: 'Programación' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Programación de visitas' })).toBeInTheDocument();
    expect(within(barra).getByText('Programación')).toBeInTheDocument();
    expect(boton()).toHaveFocus();
  });

  it('se cierra con Escape y al tocar fuera, y devuelve el foco al botón', () => {
    fireEvent.keyDown(abrir(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(boton()).toHaveFocus();
    const panel = abrir();
    fireEvent.click(within(panel).getByRole('navigation'));
    expect(panel).toBeInTheDocument();
    fireEvent.click(panel);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('el foco no sale del panel al tabular', () => {
    const menu = within(abrir());
    const primero = menu.getByRole('button', { name: 'Cerrar menú' });
    const ultimo = menu.getByRole('button', { name: 'Cerrar sesión' });
    ultimo.focus();
    fireEvent.keyDown(ultimo, { key: 'Tab' });
    expect(primero).toHaveFocus();
    fireEvent.keyDown(primero, { key: 'Tab', shiftKey: true });
    expect(ultimo).toHaveFocus();
  });

  it('«Mi cuenta» reemplaza al panel y, al cerrarse, el foco vuelve al botón del menú', () => {
    fireEvent.click(within(abrir()).getByRole('button', { name: 'Mi cuenta' }));
    expect(screen.queryByRole('dialog', { name: 'Menú' })).toBeNull();
    const cuenta = screen.getByRole('dialog', { name: 'Mi cuenta' });
    fireEvent.click(within(cuenta).getByRole('button', { name: 'Cerrar Mi cuenta' }));
    expect(boton()).toHaveFocus();
  });
});
