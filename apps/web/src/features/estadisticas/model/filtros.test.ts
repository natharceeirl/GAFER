import { describe, expect, it } from 'vitest';
import { opcionesClientes, opcionesTipoServicio, TODOS } from './filtros';

describe('opciones de los filtros del panel', () => {
  it('tipos de servicio: «Todos» y los 7 tipos con su código y nombre', () => {
    const opciones = opcionesTipoServicio();
    expect(opciones[0]).toEqual({ valor: TODOS, texto: 'Todos' });
    expect(opciones).toHaveLength(8);
    expect(opciones[3]).toEqual({ valor: 'DRT', texto: 'DRT — Desratización' });
  });

  it('clientes: «Todos» y la cartera por código corto', () => {
    expect(
      opcionesClientes([
        { id: 'b', codigoCorto: 'SIGMA', razonSocial: 'Sigma S.A.' },
        { id: 'a', codigoCorto: 'KAPPA', razonSocial: 'Kappa S.A.' },
      ]),
    ).toEqual([
      { valor: TODOS, texto: 'Todos' },
      { valor: 'a', texto: 'KAPPA · Kappa S.A.' },
      { valor: 'b', texto: 'SIGMA · Sigma S.A.' },
    ]);
  });
});
