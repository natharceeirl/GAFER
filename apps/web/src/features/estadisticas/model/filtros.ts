import { TIPOS_SERVICIO } from '../../cliente-expediente/model/catalogos-servicio';

/** Valor de «Todos» en los selectores del panel: sin filtro. */
export const TODOS = '';

export interface OpcionFiltro {
  valor: string;
  texto: string;
}

const OPCION_TODOS: OpcionFiltro = { valor: TODOS, texto: 'Todos' };

/** Los 7 tipos de servicio (§4) con su código y nombre, precedidos de «Todos». */
export function opcionesTipoServicio(): OpcionFiltro[] {
  return [OPCION_TODOS, ...TIPOS_SERVICIO.map((t) => ({ valor: t.id, texto: `${t.id} — ${t.nombre}` }))];
}

/** La cartera de clientes ordenada por código corto, precedida de «Todos». */
export function opcionesClientes(clientes: ReadonlyArray<{ id: string; codigoCorto: string; razonSocial: string }>): OpcionFiltro[] {
  return [
    OPCION_TODOS,
    ...[...clientes].sort((a, b) => a.codigoCorto.localeCompare(b.codigoCorto, 'es')).map((c) => ({ valor: c.id, texto: `${c.codigoCorto} · ${c.razonSocial}` })),
  ];
}
