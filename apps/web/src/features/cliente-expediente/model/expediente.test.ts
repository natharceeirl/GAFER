import { describe, expect, it } from 'vitest';
import type { Alerta, VisitaProgramacion } from '@gafer/contracts';
import {
  alertaVencimiento,
  carpetaDelCliente,
  correlativos,
  estacionesRojasDelCliente,
  historialPorProyecto,
  periodoDelHistorial,
} from './expediente';
import type { DocumentoFila } from '../../documentos/model/documento-mapper';

const doc = (p: Partial<DocumentoFila> & Pick<DocumentoFila, 'id' | 'codigo' | 'fecha'>): DocumentoFila => ({
  clienteId: 'cli-demo',
  cliente: 'Empresa Demo S.A.C.',
  proyecto: 'PLANTA_NORTE',
  tipo: 'INFORME',
  estado: 'APROBADO',
  pdfEstado: null,
  ...p,
});

const documentos: DocumentoFila[] = [
  doc({ id: '1', codigo: 'REPORTE-DEMO-001-2025', fecha: '2025-12-10', tipo: 'REPORTE' }),
  doc({ id: '2', codigo: 'INFORME-DEMO-001-2026', fecha: '2026-01-15' }),
  doc({ id: '3', codigo: 'INFORME-DEMO-002-2026', fecha: '2026-02-20', proyecto: 'ALMACEN', estado: 'ENVIADO' }),
  doc({ id: '4', codigo: 'REPORTE-DEMO-002-2026', fecha: '2026-03-05', tipo: 'REPORTE', estado: 'ENVIADO_A_REVISION' }),
  doc({ id: '5', codigo: 'INFORME-DEMO-003-2026', fecha: '2026-03-06', estado: 'BORRADOR' }),
];

describe('carpeta y numeración (§2, §3) con los documentos del API', () => {
  it('la carpeta solo lleva los documentos aprobados o enviados, del más reciente al más antiguo', () => {
    expect(carpetaDelCliente(documentos).map((d) => d.codigo)).toEqual([
      'INFORME-DEMO-002-2026',
      'INFORME-DEMO-001-2026',
      'REPORTE-DEMO-001-2025',
    ]);
  });

  it('ordena la carpeta como PROYECTO / TIPO / AÑO', () => {
    const [ultimo] = carpetaDelCliente(documentos);
    expect(ultimo).toMatchObject({ id: '3', nombre: 'INFORME-DEMO-002-2026.pdf', ruta: 'ALMACEN / INFORME / 2026', fecha: '2026-02-20' });
  });

  it('informa el último correlativo emitido de cada tipo de documento, en cualquier estado', () => {
    expect(correlativos(documentos)).toEqual({ INFORME: 'INFORME-DEMO-003-2026', REPORTE: 'REPORTE-DEMO-002-2026' });
    expect(correlativos([])).toEqual({ INFORME: null, REPORTE: null });
  });

  it('un documento aún sin número (se asigna al aprobar) no cuenta como correlativo emitido', () => {
    const conPendiente = [...documentos, doc({ id: '6', codigo: null, fecha: '2026-04-01', estado: 'ENVIADO_A_REVISION' })];
    expect(correlativos(conPendiente)).toEqual({ INFORME: 'INFORME-DEMO-003-2026', REPORTE: 'REPORTE-DEMO-002-2026' });
  });
});

const visita = (p: Partial<VisitaProgramacion> & Pick<VisitaProgramacion, 'id' | 'fecha'>): VisitaProgramacion => ({
  hora: '09:00',
  clienteId: 'c1',
  proyectoId: 'p1',
  servicioId: 's1',
  tecnicoTitularId: null,
  observaciones: '',
  estadoCampo: 'EN_REVISION',
  clienteRazonSocial: 'Empresa Demo S.A.C.',
  clienteCodigoCorto: 'DEMO',
  sedeNombre: 'PLANTA_NORTE',
  servicioTipo: 'DRT',
  tecnicoTitularNombre: 'Técnico Demo',
  editable: false,
  origen: 'PROGRAMADA',
  ...p,
});

describe('historialPorProyecto (§3) con las visitas del API', () => {
  it('agrupa por sede las visitas ya atendidas en campo, de la más reciente a la más antigua', () => {
    const visitas = [
      visita({ id: '1', fecha: '2025-12-10' }),
      visita({ id: '2', fecha: '2026-01-15', servicioTipo: 'LRA' }),
      visita({ id: '3', fecha: '2026-02-01', estadoCampo: 'PENDIENTE' }),
      visita({ id: '4', fecha: '2026-02-20', sedeNombre: 'ALMACEN', servicioTipo: 'DSF', tecnicoTitularNombre: null }),
      visita({ id: '5', fecha: '2026-03-05', estadoCampo: 'EN_CURSO' }),
    ];
    const grupos = historialPorProyecto(visitas);
    expect(grupos.map((g) => [g.proyecto, g.servicios.map((x) => x.id)])).toEqual([
      ['ALMACEN', ['4']],
      ['PLANTA_NORTE', ['2', '1']],
    ]);
    expect(grupos[0].servicios[0]).toEqual({ id: '4', fecha: '2026-02-20', tipo: 'DSF', tecnico: null });
  });

  it('periodoDelHistorial pide el último año hasta hoy', () => {
    expect(periodoDelHistorial('2026-12-03')).toEqual({ desde: '2025-12-03', hasta: '2026-12-03' });
  });
});

const ID_ESTACION = '11111111-1111-4111-8111-111111111111';
const ID_PLANO = '22222222-2222-4222-8222-222222222222';
const ID_SEDE = '33333333-3333-4333-8333-333333333333';
const ID_CLIENTE = '44444444-4444-4444-8444-444444444444';

const estacionRoja = (clienteId: string, numero: number): Alerta => ({
  id: `ESTACION_AURA_ROJA:${numero}`,
  categoria: 'ESTACION_AURA_ROJA',
  severidad: 'ALTA',
  entidad: {
    tipo: 'ESTACION',
    estacionId: ID_ESTACION,
    numero,
    planoId: ID_PLANO,
    planoNombre: 'Plano general',
    proyectoId: ID_SEDE,
    proyectoNombre: 'PLANTA_NORTE',
    clienteId,
    codigoCorto: 'DEMO',
  },
  mensaje: 'Estación en rojo',
  fecha: '2026-11-28',
});

describe('estacionesRojasDelCliente (alertas ESTACION_AURA_ROJA del panel)', () => {
  it('se queda con las estaciones en rojo del cliente, ordenadas por sede, plano y número', () => {
    const alertas: Alerta[] = [
      estacionRoja(ID_CLIENTE, 9),
      estacionRoja('55555555-5555-4555-8555-555555555555', 1),
      estacionRoja(ID_CLIENTE, 2),
      {
        id: 'CLIENTE_SIN_SERVICIO:x',
        categoria: 'CLIENTE_SIN_SERVICIO',
        severidad: 'BAJA',
        entidad: { tipo: 'CLIENTE', clienteId: ID_CLIENTE, codigoCorto: 'DEMO', servicioId: null },
        mensaje: 'x',
        fecha: '2026-08-01',
      },
    ];
    expect(estacionesRojasDelCliente(alertas, ID_CLIENTE)).toEqual([
      { id: 'ESTACION_AURA_ROJA:2', numero: 2, plano: 'Plano general', proyectoId: ID_SEDE, proyecto: 'PLANTA_NORTE', fecha: '2026-11-28' },
      { id: 'ESTACION_AURA_ROJA:9', numero: 9, plano: 'Plano general', proyectoId: ID_SEDE, proyecto: 'PLANTA_NORTE', fecha: '2026-11-28' },
    ]);
    expect(estacionesRojasDelCliente(undefined, ID_CLIENTE)).toEqual([]);
  });
});

describe('alertaVencimiento (§3, anticipación configurable)', () => {
  it('avisa solo dentro de la anticipación elegida', () => {
    expect(alertaVencimiento('2026-10-14', '2026-09-23', 30)).toEqual({ dias: 21, vencido: false });
    expect(alertaVencimiento('2026-10-14', '2026-09-23', 15)).toBeNull();
    expect(alertaVencimiento('2026-09-12', '2026-09-23', 15)).toEqual({ dias: -11, vencido: true });
    expect(alertaVencimiento(null, '2026-09-23', 30)).toBeNull();
  });
});
