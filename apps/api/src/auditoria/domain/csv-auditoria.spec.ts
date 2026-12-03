import type { EventoAuditoriaListado } from '@gafer/contracts';
import { generarCsvAuditoria, nombreArchivoExportacion } from './csv-auditoria';

const evento = (parcial: Partial<EventoAuditoriaListado> = {}): EventoAuditoriaListado => ({
  id: '33333333-3333-4333-8333-333333333333',
  actorId: null,
  actorUsuario: 'ADMIN.UNO',
  actorRol: 'ADMINISTRADOR',
  modulo: 'MANTENIMIENTO',
  accion: 'ACTUALIZAR_CLIENTE',
  entidad: 'cliente',
  entidadId: 'c-1',
  payloadAnterior: { razonSocial: 'Antigua' },
  payloadNuevo: { razonSocial: 'Nueva' },
  detalles: {},
  createdAt: '2026-05-02T15:04:05.000Z',
  ...parcial,
});

describe('CSV del registro de auditoría (GAF-75)', () => {
  it('empieza con BOM UTF-8, usa punto y coma y fin de línea CRLF, con una cabecera en español', () => {
    const csv = generarCsvAuditoria([evento()]);

    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Fecha (Lima);Usuario;Rol;Módulo;Acción;Entidad;ID entidad;Valor anterior;Valor nuevo;Detalles;ID evento',
      '2026-05-02 10:04:05;ADMIN.UNO;ADMINISTRADOR;MANTENIMIENTO;ACTUALIZAR_CLIENTE;cliente;c-1;"{""razonSocial"":""Antigua""}";"{""razonSocial"":""Nueva""}";{};33333333-3333-4333-8333-333333333333',
      '',
    ]);
  });

  it('sin eventos entrega solo la cabecera', () => {
    expect(generarCsvAuditoria([]).slice(1).split('\r\n')).toHaveLength(2);
  });

  it('entrecomilla los valores con punto y coma, comillas o saltos de línea, y deja vacío lo nulo', () => {
    const csv = generarCsvAuditoria([evento({ entidadId: 'a;b', actorUsuario: 'X"Y', payloadAnterior: null, detalles: { motivo: 'línea 1\nlínea 2' } })]);
    const fila = csv.slice(1).split('\r\n')[1];

    expect(fila).toContain(';"X""Y";');
    expect(fila).toContain(';"a;b";;');
    expect(fila).toContain('"{""motivo"":""línea 1\\nlínea 2""}"');
  });

  it('neutraliza valores que Excel interpretaría como fórmula', () => {
    const fila = generarCsvAuditoria([evento({ actorUsuario: '=HYPERLINK("x")', entidadId: '+1', entidad: '@sum', accion: '-2' })])
      .slice(1)
      .split('\r\n')[1];

    expect(fila).toContain(`;"'=HYPERLINK(""x"")";`);
    expect(fila).toContain(";'-2;'@sum;'+1;");
  });

  it('nombra el archivo con la fecha y hora de Lima', () => {
    expect(nombreArchivoExportacion(new Date('2026-05-02T04:30:09Z'))).toBe('auditoria-20260501-233009.csv');
  });
});
