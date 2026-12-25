import { describe, expect, it } from 'vitest';
import type { DocumentoFila } from './documento-mapper';
import { clientesDeDocumentos, contarPorEstado, filtrarDocumentos, FILTROS_VACIOS, hayFiltrosActivos } from './filtros-bandeja';

const doc = (p: Partial<DocumentoFila> & Pick<DocumentoFila, 'id'>): DocumentoFila => ({
  codigo: `INFORME-KAPPA-${p.id}-2026`,
  clienteId: 'cli-kappa',
  cliente: 'Kappa Renovación S.A.',
  proyecto: 'Planta Chilca',
  tipo: 'INFORME',
  estado: 'ENVIADO_A_REVISION',
  fecha: '2026-11-24',
  pdfEstado: null,
  ...p,
});

const documentos: DocumentoFila[] = [
  doc({ id: '001' }),
  doc({ id: '002', estado: 'APROBADO', tipo: 'REPORTE', codigo: 'REPORTE-KAPPA-002-2026', fecha: '2026-11-10', pdfEstado: 'GENERADO' }),
  doc({ id: '003', estado: 'OBSERVADO', clienteId: 'cli-sigma', cliente: 'Sigma Alimentos S.A.C.', proyecto: 'Almacén Lurín', fecha: '2026-10-02' }),
  doc({ id: '004', estado: 'ENVIADO', tipo: 'CERTIFICADO', codigo: 'CERTIFICADO-SIGMA-004-2026', clienteId: 'cli-sigma', cliente: 'Sigma Alimentos S.A.C.', fecha: '2026-12-01' }),
  doc({ id: '005', estado: 'BORRADOR', fecha: '2026-12-03' }),
];

const ids = (lista: DocumentoFila[]) => lista.map((d) => d.id);

describe('filtrarDocumentos', () => {
  it('sin filtros devuelve todos, en el mismo orden', () => {
    expect(ids(filtrarDocumentos(documentos, FILTROS_VACIOS))).toEqual(['001', '002', '003', '004', '005']);
  });

  it('filtra por estado, tipo y cliente a la vez', () => {
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, estado: 'APROBADO' }))).toEqual(['002']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, tipo: 'CERTIFICADO' }))).toEqual(['004']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, clienteId: 'cli-sigma' }))).toEqual(['003', '004']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, clienteId: 'cli-sigma', estado: 'ENVIADO' }))).toEqual(['004']);
  });

  it('el rango de fechas incluye ambos extremos y cada extremo es opcional', () => {
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, desde: '2026-11-10', hasta: '2026-12-01' }))).toEqual(['001', '002', '004']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, desde: '2026-12-01' }))).toEqual(['004', '005']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, hasta: '2026-10-31' }))).toEqual(['003']);
  });

  it('el texto busca en código, cliente y sede sin distinguir mayúsculas ni tildes', () => {
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, texto: 'reporte-kappa' }))).toEqual(['002']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, texto: 'sigma' }))).toEqual(['003', '004']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, texto: '  ALMACEN lurin ' }))).toEqual(['003']);
    expect(ids(filtrarDocumentos(documentos, { ...FILTROS_VACIOS, texto: 'renovacion' }))).toHaveLength(3);
  });

  it('un documento aún sin número (se asigna al aprobar) se encuentra por cliente o por «sin número»', () => {
    const conSinNumero = [...documentos, doc({ id: '006', codigo: null })];
    expect(ids(filtrarDocumentos(conSinNumero, { ...FILTROS_VACIOS, texto: 'sin numero' }))).toEqual(['006']);
    expect(ids(filtrarDocumentos(conSinNumero, { ...FILTROS_VACIOS, texto: 'kappa-006' }))).toEqual([]);
    expect(ids(filtrarDocumentos(conSinNumero, { ...FILTROS_VACIOS, texto: 'renovacion' }))).toContain('006');
  });
});

describe('contarPorEstado', () => {
  it('cuenta cada estado y el total', () => {
    expect(contarPorEstado(documentos)).toEqual({
      TODOS: 5,
      BORRADOR: 1,
      CERRADO: 0,
      ENVIADO_A_REVISION: 1,
      OBSERVADO: 1,
      APROBADO: 1,
      ENVIADO: 1,
      ANULADO: 0,
    });
  });

  it('sin documentos todo es cero', () => {
    expect(contarPorEstado([]).TODOS).toBe(0);
    expect(contarPorEstado([]).APROBADO).toBe(0);
  });
});

describe('hayFiltrosActivos', () => {
  it('solo los filtros de la barra cuentan: el estado se elige aparte', () => {
    expect(hayFiltrosActivos(FILTROS_VACIOS)).toBe(false);
    expect(hayFiltrosActivos({ ...FILTROS_VACIOS, estado: 'APROBADO' })).toBe(false);
    expect(hayFiltrosActivos({ ...FILTROS_VACIOS, texto: '   ' })).toBe(false);
    expect(hayFiltrosActivos({ ...FILTROS_VACIOS, texto: 'kappa' })).toBe(true);
    expect(hayFiltrosActivos({ ...FILTROS_VACIOS, tipo: 'REPORTE' })).toBe(true);
    expect(hayFiltrosActivos({ ...FILTROS_VACIOS, desde: '2026-11-01' })).toBe(true);
  });
});

describe('clientesDeDocumentos', () => {
  it('lista cada cliente una sola vez, en orden alfabético', () => {
    expect(clientesDeDocumentos(documentos)).toEqual([
      { id: 'cli-kappa', nombre: 'Kappa Renovación S.A.' },
      { id: 'cli-sigma', nombre: 'Sigma Alimentos S.A.C.' },
    ]);
  });
});
