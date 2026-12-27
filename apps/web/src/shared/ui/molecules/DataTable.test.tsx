import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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

    expect(screen.getByText('Mostrando 1–15 de 32')).toBeVisible();
    expect(screen.getByText('Página 1 de 3')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(0, 15).map(clave));
    expect(anterior).toBeDisabled();

    fireEvent.click(siguiente);
    expect(screen.getByText('Mostrando 16–30 de 32')).toBeVisible();
    expect(screen.getByText('Página 2 de 3')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(15, 30).map(clave));

    fireEvent.click(siguiente);
    expect(screen.getByText('Mostrando 31–32 de 32')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(30).map(clave));
    expect(siguiente).toBeDisabled();

    fireEvent.click(anterior);
    expect(screen.getByText('Página 2 de 3')).toBeVisible();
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

    expect(screen.getByText('Mostrando 1–15 de 20')).toBeVisible();
    expect(screen.getByText('Página 1 de 2')).toBeVisible();
    expect(nombresVisibles()).toEqual(filasPaginadas.slice(0, 15).map(clave));

    fireEvent.click(siguiente);
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(screen.getByText('Mostrando 1–15 de 32')).toBeVisible();
  });

  it('vuelve a la primera página al ordenar o recibir menos filas', () => {
    const { rerender } = render(<DataTable {...tablaPaginada} />);
    const siguiente = screen.getByRole('button', { name: 'Siguiente' });
    fireEvent.click(siguiente);
    fireEvent.click(screen.getByRole('button', { name: 'Visitas' }));
    expect(screen.getByText('Mostrando 1–15 de 32')).toBeVisible();

    fireEvent.click(siguiente);
    rerender(<DataTable {...tablaPaginada} filas={filasPaginadas.slice(0, 31)} />);
    expect(screen.getByText('Mostrando 1–15 de 31')).toBeVisible();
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
