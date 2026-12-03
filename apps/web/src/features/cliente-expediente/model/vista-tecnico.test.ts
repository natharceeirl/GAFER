import { describe, expect, it } from 'vitest';
import { vistaTecnico } from './vista-tecnico';
import type { ClienteFila } from './clientes-mock';
import type { ProyectoExpediente } from './proyecto-mapper';
import { equipoDePrueba, insumoDePrueba } from '../../mantenimiento/pruebas/fabricas';
import type { VisitaProgramada } from '../../programacion/model/programacion';
import type { VisitaProgramacion } from '@gafer/contracts';
import type { EstacionRoja } from './expediente';

const cliente: ClienteFila = {
  id: 'c1',
  codigoCorto: 'DEMO',
  razonSocial: 'Empresa Demo S.A.C.',
  ruc: '20000000001',
  giro: 'Alimentos',
  direccionFiscal: 'Av. Principal 100',
  contacto: { nombre: 'Contacto Demo', cargo: 'Jefe de Planta', telefono: '900 000 001', correo: 'contacto@demo.pe' },
  ultimoServicio: null,
  proximoVencimiento: null,
  anticipacionAlertaDias: 30,
  estado: 'ACTIVO',
};

const insumos = [
  insumoDePrueba({ id: 'i1', nombreComercial: 'Brodifacoum', principioActivo: 'B', registroDigesa: 'DIG-1', dosisEstandar: '' }),
  insumoDePrueba({ id: 'i4', nombreComercial: 'Deltametrina', principioActivo: 'D', presentacion: 'LIQUIDO', concentracion: '2.5%', registroDigesa: 'DIG-4', dosisEstandar: '', estado: 'INACTIVO' }),
];
const equipos = [
  equipoDePrueba({ id: 'e2', nombre: 'Aspersora', codigoInterno: 'EQ-022', tipo: 'ASPERSION' }),
  equipoDePrueba({ id: 'e3', nombre: 'Termonebulizadora', codigoInterno: 'EQ-007', tipo: 'NEBULIZACION', estadoOperativo: 'MANTENIMIENTO' }),
];

const sede = {
  clienteId: cliente.id,
  provincia: 'Arequipa',
  departamento: 'Arequipa',
  contactoNombre: 'Contacto Sede',
  contactoCargo: 'Jefe de Planta',
  contactoTelefono: '054 223344',
  observaciones: '',
};

const servicioBase = {
  id: 's1',
  proyectoId: 'p1',
  tipoServicio: 'DRT' as const,
  frecuencia: 'QUINCENAL' as const,
  areaTotalM2: 1200,
  areaTratarM2: 800,
  requiereCertificado: true,
  vigenciaDias: 180,
  estado: 'ACTIVO' as const,
  estadoTrabajo: 'PROGRAMADO' as const,
  estadoVisible: 'PROGRAMADO' as const,
  fechaProgramada: null,
  insumosAutorizados: ['i1', 'i4'],
  dosisReferencial: { i1: '1 bloque por estación', i4: '8 ml/L' },
  equiposAutorizados: ['e2', 'e3'],
};

const proyectos: ProyectoExpediente[] = [
  {
    ...sede,
    id: 'p1',
    nombre: 'CSF_SUNNY',
    direccion: 'Parque Industrial',
    distrito: '',
    estado: 'ACTIVO',
    servicios: [servicioBase, { ...servicioBase, id: 's2', tipoServicio: 'LRA', estado: 'INACTIVO' }],
  },
  { ...sede, id: 'p3', nombre: 'OFICINA', direccion: 'Centro', distrito: '', estado: 'INACTIVO', servicios: [] },
];

const atendida = (id: string, fecha: string, servicioId: string, tecnico: string | null, estadoCampo: VisitaProgramacion['estadoCampo'] = 'EN_REVISION') =>
  ({
    id,
    fecha,
    hora: '09:00',
    clienteId: cliente.id,
    proyectoId: 'p1',
    servicioId,
    tecnicoTitularId: null,
    observaciones: '',
    estadoCampo,
    clienteRazonSocial: cliente.razonSocial,
    clienteCodigoCorto: cliente.codigoCorto,
    sedeNombre: 'CSF_SUNNY',
    servicioTipo: 'DRT',
    tecnicoTitularNombre: tecnico,
    editable: false,
  }) satisfies VisitaProgramacion;

const historial: VisitaProgramacion[] = [
  atendida('a', '2026-09-05', 's1', 'Técnico Uno'),
  atendida('b', '2026-09-20', 's1', null, 'PENDIENTE'),
  atendida('c', '2026-08-21', 's1', 'Técnico Dos'),
  atendida('d', '2026-09-10', 's2', 'Técnico Dos'),
];

const estacionesRojo: EstacionRoja[] = [
  { id: 'r1', numero: 4, plano: 'Plano general', proyectoId: 'p1', proyecto: 'CSF_SUNNY', fecha: '2026-09-05' },
  { id: 'r2', numero: 7, plano: 'Plano general', proyectoId: 'p3', proyecto: 'OFICINA', fecha: '2026-09-05' },
];

const visitas: VisitaProgramada[] = [
  { id: 'v1', fecha: '2026-09-23', hora: '09:00', clienteId: cliente.id, proyectoId: 'p1', servicioId: 's1', tecnicoTitularId: null, observaciones: '', estadoCampo: 'PENDIENTE' },
  { id: 'v2', fecha: '2026-09-24', hora: '09:00', clienteId: cliente.id, proyectoId: 'p1', servicioId: 's1', tecnicoTitularId: null, observaciones: '', estadoCampo: 'PENDIENTE' },
];

const base = { cliente, proyectos, historial, visitas, hoy: '2026-09-23', insumos, equipos, estacionesRojo };

describe('vistaTecnico (§3, §8.2): lo que el técnico ve del cliente en la app', () => {
  it('solo muestra sedes activas de un cliente activo', () => {
    expect(vistaTecnico(base).sedes.map((s) => s.nombre)).toEqual(['CSF_SUNNY']);
    expect(vistaTecnico({ ...base, cliente: { ...cliente, estado: 'INACTIVO' } }).sedes).toEqual([]);
  });

  it('precarga insumos autorizados activos con su dosis y los equipos con su estado', () => {
    const servicio = vistaTecnico(base).sedes[0].servicios[0];
    expect(servicio.insumos).toEqual([{ nombre: 'Brodifacoum', dosis: '1 bloque por estación', registroDigesa: 'DIG-1' }]);
    expect(servicio.equipos).toEqual([
      { nombre: 'Aspersora', codigo: 'EQ-022', operativo: true },
      { nombre: 'Termonebulizadora', codigo: 'EQ-007', operativo: false },
    ]);
  });

  it('muestra las etiquetas de tipo y frecuencia y deja fuera los servicios inactivos', () => {
    const servicios = vistaTecnico(base).sedes[0].servicios;
    expect(servicios.map((s) => s.id)).toEqual(['s1']);
    expect(servicios[0]).toMatchObject({ tipoId: 'DRT', tipo: 'DRT — Desratización', frecuencia: 'Quincenal' });
  });

  it('indica la última visita ejecutada del servicio en esa sede', () => {
    expect(vistaTecnico(base).sedes[0].servicios[0].ultimaVisita).toEqual({ fecha: '2026-09-05', tecnico: 'Técnico Uno' });
  });

  it('lleva a cada sede solo sus estaciones en rojo', () => {
    expect(vistaTecnico(base).sedes[0].estacionesRojo.map((e) => e.id)).toEqual(['r1']);
  });

  it('marca las visitas programadas para hoy en la sede', () => {
    expect(vistaTecnico(base).sedes[0].visitasHoy.map((v) => v.id)).toEqual(['v1']);
  });
});
