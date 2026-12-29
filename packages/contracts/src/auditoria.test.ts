import { describe, expect, it } from 'vitest';
import {
  ConsultaAuditoriaFiltrosSchema,
  EventoAuditoriaRegistroSchema,
  EventoAuditoriaSchema,
  ExportacionAuditoriaFiltrosSchema,
  LIMITE_EXPORTACION_AUDITORIA,
  ModuloAuditoriaSchema,
  PaginaEventosAuditoriaSchema,
} from './auditoria';
import { esperarFallaEn } from './pruebas';

describe('Auditoria Schemas (Spec §8.4, C6 / GAF-23)', () => {
  const eventoValido = {
    actorId: '11111111-1111-1111-1111-111111111111',
    actorUsuario: 'ADMIN',
    actorRol: 'ADMINISTRADOR',
    modulo: 'MANTENIMIENTO',
    accion: 'ACTUALIZAR_INSUMO',
    entidad: 'insumo',
    entidadId: '22222222-2222-2222-2222-222222222222',
    payloadAnterior: { dosisEstandar: '5 ml/L' },
    payloadNuevo: { dosisEstandar: '10 ml/L' },
    detalles: { motivo: 'Corrección técnica' },
  };

  it('valida registro de evento de auditoría con datos correctos', () => {
    expect(EventoAuditoriaRegistroSchema.safeParse(eventoValido).success).toBe(true);
  });

  it('rechaza módulo inválido o campos obligatorios vacíos', () => {
    esperarFallaEn(
      EventoAuditoriaRegistroSchema,
      { ...eventoValido, modulo: 'INVALIDO' },
      'modulo',
    );
    esperarFallaEn(
      EventoAuditoriaRegistroSchema,
      { ...eventoValido, accion: '' },
      'accion',
    );
    esperarFallaEn(
      EventoAuditoriaRegistroSchema,
      { ...eventoValido, actorUsuario: '' },
      'actorUsuario',
    );
  });

  it('valida evento de auditoría persistido con ID y timestamp', () => {
    const eventoPersistido = {
      ...eventoValido,
      id: '33333333-3333-3333-3333-333333333333',
      createdAt: '2026-10-03T20:00:00.000Z',
    };
    expect(EventoAuditoriaSchema.safeParse(eventoPersistido).success).toBe(true);
  });

  it('valida filtros de consulta con paginación por defecto', () => {
    const filtros = ConsultaAuditoriaFiltrosSchema.parse({
      modulo: 'CONFIGURACION',
    });
    expect(filtros.modulo).toBe('CONFIGURACION');
    expect(filtros.limit).toBe(20);
    expect(filtros.offset).toBe(0);
  });
});

describe('Registro de auditoría completo (GAF-75)', () => {
  it('acepta los módulos que ya escriben eventos, incluido el propio registro', () => {
    for (const modulo of ['PERSONAL', 'AUDITORIA', 'OPERACIONES']) {
      expect(ModuloAuditoriaSchema.safeParse(modulo).success).toBe(true);
    }
  });

  it('filtra por rol, acción, entidad y texto libre, y normaliza la acción a mayúsculas', () => {
    const filtros = ConsultaAuditoriaFiltrosSchema.parse({
      actorRol: 'SUPERVISOR',
      accion: ' transicion ',
      entidad: 'documento',
      entidadId: 'abc',
      texto: '  APROBADO ',
      limit: '50',
      offset: '100',
    });
    expect(filtros).toMatchObject({
      actorRol: 'SUPERVISOR',
      accion: 'TRANSICION',
      texto: 'APROBADO',
      limit: 50,
      offset: 100,
    });
  });

  it('rechaza un rol inexistente, un texto demasiado largo y un rango de fechas invertido', () => {
    esperarFallaEn(ConsultaAuditoriaFiltrosSchema, { actorRol: 'GERENTE' }, 'actorRol');
    esperarFallaEn(ConsultaAuditoriaFiltrosSchema, { texto: 'x'.repeat(201) }, 'texto');
    esperarFallaEn(ConsultaAuditoriaFiltrosSchema, { desde: '2026-05-10', hasta: '2026-05-01' }, 'hasta');
  });

  it('la exportación usa los mismos filtros pero sin paginación, con un tope de 50 000 filas', () => {
    const filtros = ExportacionAuditoriaFiltrosSchema.parse({ modulo: 'DOCUMENTOS', limit: 5, offset: 10 });
    expect(filtros).toEqual({ modulo: 'DOCUMENTOS' });
    expect(LIMITE_EXPORTACION_AUDITORIA).toBe(50_000);
  });

  it('valida la página de eventos que devuelve la consulta, aunque el módulo sea histórico', () => {
    const pagina = {
      total: 1,
      limit: 20,
      offset: 0,
      items: [
        {
          id: '33333333-3333-3333-3333-333333333333',
          actorId: null,
          actorUsuario: 'ADMIN',
          actorRol: 'ADMINISTRADOR',
          modulo: 'operaciones',
          accion: 'SOLICITAR_CORRECCION',
          entidad: 'inspeccion',
          entidadId: 'x',
          payloadAnterior: null,
          payloadNuevo: { estado: 'OBSERVADO' },
          detalles: {},
          createdAt: '2026-10-03T20:00:00.000Z',
        },
      ],
    };
    expect(PaginaEventosAuditoriaSchema.safeParse(pagina).success).toBe(true);
    // El nombre de la entidad es aditivo: una respuesta anterior sin él sigue siendo válida.
    for (const entidadNombre of ['INS-001', null]) {
      expect(PaginaEventosAuditoriaSchema.safeParse({ ...pagina, items: [{ ...pagina.items[0], entidadNombre }] }).success).toBe(true);
    }
  });
});
