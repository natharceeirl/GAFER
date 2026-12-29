import { nombreEnEvento } from './nombre-entidad';

const evento = (parcial: Partial<Parameters<typeof nombreEnEvento>[0]>) => ({
  entidad: 'cliente',
  entidadId: 'x',
  payloadAnterior: null,
  payloadNuevo: null,
  detalles: {},
  ...parcial,
});

describe('nombreEnEvento: nombre de la entidad con lo que trae el evento', () => {
  it.each([
    ['cliente', { razonSocial: 'Kappa S.A.' }, 'Kappa S.A.'],
    ['INSUMO', { nombreComercial: 'Klerat' }, 'Klerat'],
    ['personal', { nombres: 'Ana', apellidos: 'Torres' }, 'Ana Torres'],
    ['documento', { codigo: 'INFORME-1' }, 'INFORME-1'],
  ])('%s', (entidad, payloadNuevo, nombre) => {
    expect(nombreEnEvento(evento({ entidad, payloadNuevo }))).toBe(nombre);
  });

  it('usa el valor nuevo antes que el anterior y también los detalles', () => {
    expect(nombreEnEvento(evento({ payloadAnterior: { razonSocial: 'Antes' }, payloadNuevo: { razonSocial: 'Después' } }))).toBe('Después');
    expect(nombreEnEvento(evento({ entidad: 'inspeccion', detalles: { codigoInspeccion: 'INS-1' } }))).toBe('INS-1');
  });

  it('sin nombre completo en el evento devuelve null: no confunde al proveedor de una entrada con el insumo', () => {
    expect(nombreEnEvento(evento({ entidad: 'INSUMO', payloadNuevo: { lote: 'L-1', proveedor: 'Agro' } }))).toBeNull();
    expect(nombreEnEvento(evento({ entidad: 'personal', payloadNuevo: { nombres: 'Ana' } }))).toBeNull();
    expect(nombreEnEvento(evento({ entidad: 'documento', payloadNuevo: { codigo: null } }))).toBeNull();
    expect(nombreEnEvento(evento({ entidad: 'visita', payloadNuevo: { fecha: '2026-12-01' } }))).toBeNull();
  });

  it('un catálogo de códigos se nombra por su título y una opción personalizada, además, por su etiqueta', () => {
    expect(nombreEnEvento(evento({ entidad: 'catalogo_etiquetas', entidadId: 'tipos-cebo' }))).toBe('Tipos de cebo');
    expect(nombreEnEvento(evento({ entidad: 'catalogo_personalizado', entidadId: 'tipos-equipo/DRON', payloadNuevo: { etiqueta: 'Dron' } }))).toBe('Tipos de equipo: Dron');
  });
});
