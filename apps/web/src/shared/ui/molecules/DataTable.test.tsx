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
});
