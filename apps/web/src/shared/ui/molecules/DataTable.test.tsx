import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataTable, type ColumnaTabla } from './DataTable';

interface Fila {
  nombre: string;
  visitas?: number | null;
}

const filas: Fila[] = [
  { nombre: 'Álvaro', visitas: 10 },
  { nombre: 'Beatriz', visitas: null },
  { nombre: 'Camila', visitas: 2 },
  { nombre: 'Diego' },
];
const columnas: ColumnaTabla<Fila>[] = [
  { id: 'nombre', etiqueta: 'Nombre', render: (fila) => fila.nombre, valorOrden: (fila) => fila.nombre },
  { id: 'visitas', etiqueta: 'Visitas', render: (fila) => fila.visitas ?? '—', valorOrden: (fila) => fila.visitas },
];
const clave = (fila: Fila) => fila.nombre;
const filasPaginadas: Fila[] = Array.from({ length: 32 }, (_, indice) => ({
  nombre: `Grupo ${indice < 20 ? 'A' : 'B'} ${indice + 1}`,
  visitas: indice + 1,
}));
const tablaPaginada = { filas: filasPaginadas, columnas, clave, ariaLabel: 'Clientes' };

function nombresVisibles() {
  const tabla = screen.getByRole('table', { name: 'Clientes' });
  return within(tabla).getAllByRole('row').slice(1).map((fila) => within(fila).getAllByRole('cell')[0]?.textContent);
}

describe('DataTable', () => {
  it('aplica el orden inicial y deja los valores vacíos al final en ambas direcciones', () => {
    render(
      <DataTable filas={filas} columnas={columnas} clave={clave} ariaLabel="Clientes" ordenInicial={{ columnaId: 'visitas', direccion: 'asc' }} />,
    );
    const encabezado = screen.getByRole('columnheader', { name: 'Visitas' });
    expect(encabezado).toHaveAttribute('aria-sort', 'ascending');
    expect(nombresVisibles()).toEqual(['Camila', 'Álvaro', 'Beatriz', 'Diego']);

    fireEvent.click(within(encabezado).getByRole('button'));

    expect(encabezado).toHaveAttribute('aria-sort', 'descending');
    expect(nombresVisibles()).toEqual(['Álvaro', 'Camila', 'Beatriz', 'Diego']);
    expect(filas.map(clave)).toEqual(['Álvaro', 'Beatriz', 'Camila', 'Diego']);

    fireEvent.click(screen.getByRole('button', { name: 'Nombre' }));
    expect(encabezado).toHaveAttribute('aria-sort', 'none');
    expect(screen.getByRole('columnheader', { name: 'Nombre' })).toHaveAttribute('aria-sort', 'ascending');
    expect(nombresVisibles()).toEqual(['Álvaro', 'Beatriz', 'Camila', 'Diego']);
  });

  it('busca sin distinguir mayúsculas ni tildes y permite volver a mostrar todas las filas', () => {
    render(
      <DataTable
        filas={filas}
        columnas={columnas}
        clave={clave}
        ariaLabel="Clientes"
        busqueda={{ textoBusqueda: clave }}
        accionesToolbar={<button type="button">Exportar</button>}
        mensajeVacio="Sin clientes"
      />,
    );
    const campo = screen.getByRole('searchbox', { name: 'Buscar en la tabla' });
    expect(screen.getByRole('button', { name: 'Exportar' })).toBeVisible();
    fireEvent.change(campo, { target: { value: ' ALVARO ' } });
    expect(nombresVisibles()).toEqual(['Álvaro']);

    fireEvent.change(campo, { target: { value: 'Rosa' } });
    expect(screen.getByRole('cell', { name: 'Sin clientes' })).toHaveAttribute('colspan', '2');

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(campo).toHaveFocus();
    expect(nombresVisibles()).toHaveLength(4);
  });

  it('avanza y retrocede por las páginas y deshabilita los botones en los límites', () => {
    render(<DataTable {...tablaPaginada} />);
    const anterior = screen.getByRole('button', { name: 'Anterior' });
    const siguiente = screen.getByRole('button', { name: 'Siguiente' });

    expect(screen.getByText('Mostrando 1–10 de 32')).toBeVisible();
    expect(screen.getByText('Página 1 de 4')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(0, 10).map(clave));
    expect(anterior).toBeDisabled();

    fireEvent.click(siguiente);
    expect(screen.getByText('Mostrando 11–20 de 32')).toBeVisible();
    expect(screen.getByText('Página 2 de 4')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(10, 20).map(clave));

    fireEvent.click(siguiente);
    fireEvent.click(siguiente);
    expect(screen.getByText('Mostrando 31–32 de 32')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(30).map(clave));
    expect(siguiente).toBeDisabled();

    fireEvent.click(anterior);
    expect(screen.getByText('Página 3 de 4')).toBeVisible();
  });

  it('vuelve a la primera página al cambiar las filas por página', () => {
    render(<DataTable {...tablaPaginada} paginacion={{ tamanoInicial: 8, opciones: [8, 12] }} />);
    const selector = screen.getByRole('combobox', { name: 'Filas por página' });
    expect(selector).toHaveValue('8');
    expect(nombresVisibles()).toHaveLength(8);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    fireEvent.change(selector, { target: { value: '12' } });

    expect(selector).toHaveValue('12');
    expect(screen.getByText('Mostrando 1–12 de 32')).toBeVisible();
    expect(screen.getByText('Página 1 de 3')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(0, 12).map(clave));
  });

  it('vuelve a la primera página al buscar o limpiar la búsqueda', () => {
    render(<DataTable {...tablaPaginada} busqueda={{ textoBusqueda: clave }} />);
    const siguiente = screen.getByRole('button', { name: 'Siguiente' });
    fireEvent.click(siguiente);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en la tabla' }), { target: { value: 'Grupo A' } });

    expect(screen.getByText('Mostrando 1–10 de 20')).toBeVisible();
    expect(screen.getByText('Página 1 de 2')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(0, 10).map(clave));

    fireEvent.click(siguiente);
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(screen.getByText('Mostrando 1–10 de 32')).toBeVisible();
  });

  it('vuelve a la primera página al ordenar o recibir menos filas', () => {
    const { rerender } = render(<DataTable {...tablaPaginada} />);
    const siguiente = screen.getByRole('button', { name: 'Siguiente' });
    fireEvent.click(siguiente);
    fireEvent.click(screen.getByRole('button', { name: 'Visitas' }));
    expect(screen.getByText('Mostrando 1–10 de 32')).toBeVisible();

    fireEvent.click(siguiente);
    rerender(<DataTable {...tablaPaginada} filas={filasPaginadas.slice(0, 31)} />);
    expect(screen.getByText('Mostrando 1–10 de 31')).toBeVisible();
  });

  it('muestra todas las filas si hay diez o menos o si la paginación está desactivada', () => {
    const { rerender } = render(
      <DataTable {...tablaPaginada} filas={filasPaginadas.slice(0, 10)} paginacion={{ tamanoInicial: 5 }} />,
    );
    expect(screen.queryByRole('navigation', { name: 'Paginación de Clientes' })).not.toBeInTheDocument();
    expect(nombresVisibles()).toHaveLength(10);

    rerender(<DataTable {...tablaPaginada} paginacion={false} />);
    expect(screen.queryByRole('navigation', { name: 'Paginación de Clientes' })).not.toBeInTheDocument();
    expect(nombresVisibles()).toHaveLength(32);
  });
});

describe('DataTable: registro nuevo, «Más recientes» y detalle (0.4)', () => {
  interface Alta {
    nombre: string;
    alta: string | null;
  }
  const altas: Alta[] = Array.from({ length: 30 }, (_, i) => ({ nombre: `Persona ${String(i + 1).padStart(2, '0')}`, alta: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00Z` }));
  const columnasAlta: ColumnaTabla<Alta>[] = [{ id: 'nombre', etiqueta: 'Nombre', render: (f) => f.nombre, valorOrden: (f) => f.nombre }];
  const base = { filas: altas, columnas: columnasAlta, clave: (f: Alta) => f.nombre, ariaLabel: 'Clientes' };

  it('muestra primera y resaltada la fila recién creada, aunque el orden la deje en otra página', () => {
    render(<DataTable {...base} ordenInicial={{ columnaId: 'nombre', direccion: 'asc' }} resaltarId="Persona 27" />);
    expect(nombresVisibles()[0]).toBe('Persona 27');
    const fila = screen.getByRole('row', { name: /Persona 27/ });
    expect(fila).toHaveClass('dt__fila--nueva');
    expect(fila).toHaveAttribute('aria-description', 'Recién guardado');
    expect(nombresVisibles()).toHaveLength(10);
  });

  it('ofrece el orden «Más recientes» por fecha de alta y lo puede dejar como inicial', () => {
    const { unmount } = render(<DataTable {...base} recientes={{ valor: (f) => f.alta }} />);
    const boton = screen.getByRole('button', { name: 'Más recientes' });
    expect(boton).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(boton);
    expect(boton).toHaveAttribute('aria-pressed', 'true');
    expect(nombresVisibles()[0]).toBe('Persona 30');
    fireEvent.click(screen.getByRole('button', { name: /^Nombre/ }));
    expect(screen.getByRole('button', { name: 'Más recientes' })).toHaveAttribute('aria-pressed', 'false');
    expect(nombresVisibles()[0]).toBe('Persona 01');
    unmount();

    render(<DataTable {...base} recientes={{ valor: (f) => f.alta, inicial: true }} />);
    expect(screen.getByRole('button', { name: 'Más recientes' })).toHaveAttribute('aria-pressed', 'true');
    expect(nombresVisibles()[0]).toBe('Persona 30');
  });

  it('despliega un detalle por fila sin agregar columnas', () => {
    render(<DataTable filas={filas} columnas={columnas} clave={clave} ariaLabel="Clientes" detalle={(f) => <p>Detalle de {f.nombre}</p>} />);
    expect(screen.queryByText('Detalle de Camila')).toBeNull();
    const boton = screen.getByRole('button', { name: 'Ver detalle de Camila' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(boton);
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Detalle de Camila')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
  });
});

describe('DataTable: un solo desplazamiento vertical', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** jsdom no mide: el ancho de la tabla y el del marco se fijan a mano. */
  function simularAnchos(tabla: number, marco: number) {
    const avisos: Array<() => void> = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(aviso: () => void) {
        avisos.push(aviso);
      }
      observe() {}
      disconnect() {}
    });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(tabla);
    const ancho = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(marco);
    return (nuevo: number) => act(() => {
      ancho.mockReturnValue(nuevo);
      avisos.forEach((aviso) => aviso());
    });
  }

  it('si las columnas caben, el marco no es una región con desplazamiento propio', () => {
    simularAnchos(800, 800);
    render(<DataTable {...tablaPaginada} />);
    expect(screen.queryByRole('region', { name: 'Desplazamiento de Clientes' })).toBeNull();
  });

  it('si no caben, ofrece solo el desplazamiento horizontal, alcanzable con el teclado', () => {
    const cambiarMarco = simularAnchos(800, 500);
    render(<DataTable {...tablaPaginada} />);
    const region = screen.getByRole('region', { name: 'Desplazamiento de Clientes' });
    expect(region).toHaveClass('dt-scroll--horizontal');
    expect(region).toHaveAttribute('tabindex', '0');

    cambiarMarco(900);
    expect(screen.queryByRole('region', { name: 'Desplazamiento de Clientes' })).toBeNull();
  });
});
