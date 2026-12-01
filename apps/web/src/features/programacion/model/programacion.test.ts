import { describe, expect, it } from 'vitest';
import {
  agendaDelDia,
  cambiosDeVisita,
  registroDeVisita,
  serviciosProgramables,
  validarEdicion,
  validarVisita,
  type DatosVisita,
  type VisitaProgramada,
} from './programacion';
import { servicioDeApi } from '../../cliente-expediente/model/servicio-mapper';
import { servicioEjemplo } from '../../cliente-expediente/pruebas/api-expediente-simulada';
import { visitaApi, TECNICO_ID } from '../pruebas/api-programacion-simulada';
import type { ServicioContratadoDetalle } from '@gafer/contracts';

const valida: DatosVisita = {
  clienteId: 'c1',
  proyectoId: 'p1',
  servicioId: 's-p1-drt',
  fecha: '2026-09-24',
  hora: '08:30',
  tecnicoTitularId: '',
  observaciones: '',
};

describe('validarVisita (§8.1)', () => {
  it('acepta una visita sin técnico titular: cualquier técnico puede atenderla (C12)', () => {
    expect(validarVisita(valida, '2026-09-23')).toEqual({});
  });

  it('exige cliente y sede, servicio, fecha y hora', () => {
    const e = validarVisita({ ...valida, proyectoId: '', servicioId: '', fecha: '', hora: '' }, '2026-09-23');
    expect(Object.keys(e).sort()).toEqual(['fecha', 'hora', 'proyectoId', 'servicioId']);
  });

  it('no deja programar en una fecha pasada', () => {
    expect(validarVisita({ ...valida, fecha: '2026-09-22' }, '2026-09-23').fecha).toBeDefined();
    expect(validarVisita({ ...valida, fecha: '2026-09-23' }, '2026-09-23').fecha).toBeUndefined();
  });
});

describe('registroDeVisita (GAF-72)', () => {
  it('envía servicio, fecha, hora y el titular o null; el cliente y la sede salen del servicio en el servidor', () => {
    expect(registroDeVisita(valida)).toEqual({ servicioId: 's-p1-drt', fecha: '2026-09-24', hora: '08:30', tecnicoTitularId: null });
  });

  it('las observaciones viajan recortadas y solo si tienen texto', () => {
    expect(registroDeVisita({ ...valida, tecnicoTitularId: 't1', observaciones: '  Traer EPP ' })).toEqual({
      servicioId: 's-p1-drt',
      fecha: '2026-09-24',
      hora: '08:30',
      tecnicoTitularId: 't1',
      observaciones: 'Traer EPP',
    });
  });
});

describe('cambiosDeVisita y validarEdicion (GAF-72)', () => {
  const original = visitaApi({ fecha: '2026-12-05', hora: '08:30', tecnicoTitularId: TECNICO_ID });

  it('solo incluye lo que cambió; sin titular es null', () => {
    expect(cambiosDeVisita(original, { fecha: '2026-12-05', hora: '08:30', tecnicoTitularId: TECNICO_ID })).toBeNull();
    expect(cambiosDeVisita(original, { fecha: '2026-12-06', hora: '08:30', tecnicoTitularId: TECNICO_ID })).toEqual({ fecha: '2026-12-06' });
    expect(cambiosDeVisita(original, { fecha: '2026-12-05', hora: '09:00', tecnicoTitularId: '' })).toEqual({ hora: '09:00', tecnicoTitularId: null });
  });

  it('una fecha nueva no puede ser pasada; la que ya tenía sí se conserva', () => {
    const vencida = visitaApi({ fecha: '2026-11-01' });
    expect(validarEdicion({ fecha: '2026-11-01', hora: '08:30', tecnicoTitularId: '' }, vencida, '2026-11-30')).toEqual({});
    expect(validarEdicion({ fecha: '2026-11-15', hora: '08:30', tecnicoTitularId: '' }, vencida, '2026-11-30').fecha).toBeDefined();
    expect(validarEdicion({ fecha: '', hora: '', tecnicoTitularId: '' }, vencida, '2026-11-30')).toEqual({
      fecha: expect.any(String),
      hora: expect.any(String),
    });
  });
});

describe('serviciosProgramables (GAF-72)', () => {
  it('ofrece solo servicios activos que no estén concluidos ni cancelados', () => {
    const servicios = [
      servicioEjemplo({ id: 'a' }),
      servicioEjemplo({ id: 'b', estadoTrabajo: 'EJECUTADO' }),
      servicioEjemplo({ id: 'c', estadoTrabajo: 'CONCLUIDO' }),
      servicioEjemplo({ id: 'd', estadoTrabajo: 'CANCELADO' }),
      servicioEjemplo({ id: 'e', estado: 'INACTIVO' }),
    ].map((s) => servicioDeApi(s as unknown as ServicioContratadoDetalle));
    expect(serviciosProgramables(servicios).map((s) => s.id)).toEqual(['a', 'b']);
  });
});

const visitas: VisitaProgramada[] = [
  { id: 'v1', fecha: '2026-09-23', hora: '15:00', clienteId: 'c1', proyectoId: 'p1', servicioId: 's1', tecnicoTitularId: null, observaciones: '', estadoCampo: 'PENDIENTE' },
  { id: 'v2', fecha: '2026-09-23', hora: '08:00', clienteId: 'c1', proyectoId: 'p1', servicioId: 's2', tecnicoTitularId: 'p2', observaciones: '', estadoCampo: 'EN_REVISION' },
  { id: 'v3', fecha: '2026-09-24', hora: '09:00', clienteId: 'c2', proyectoId: 'p2', servicioId: 's3', tecnicoTitularId: null, observaciones: '', estadoCampo: 'PENDIENTE' },
];

describe('agendaDelDia', () => {
  it('devuelve solo las visitas de esa fecha, ordenadas por hora', () => {
    expect(agendaDelDia(visitas, '2026-09-23').map((v) => v.id)).toEqual(['v2', 'v1']);
  });
});
