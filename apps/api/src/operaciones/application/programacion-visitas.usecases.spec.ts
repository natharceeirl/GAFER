import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { VisitaProgramacion } from '@gafer/contracts';
import { ProgramarVisitaUseCase } from './programar-visita.usecase';
import { ActualizarVisitaUseCase } from './actualizar-visita.usecase';
import { CancelarVisitaUseCase } from './cancelar-visita.usecase';
import { VisitaProgramacionRepository } from '../domain/ports/visita-programacion.repository';
import { ServicioProgramable } from '../domain/visita-programada';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';

const ACTOR = { actorId: 'a1b2c3d4-0000-4000-8000-000000000001', actorUsuario: 'SUP.GAFER', actorRol: 'SUPERVISOR' };
const HOY = '2026-11-30';
const SERVICIO_ID = '44444444-4444-4444-8444-444444444444';
const TECNICO_ID = '55555555-5555-4555-8555-555555555555';
const VISITA_ID = '11111111-1111-4111-8111-111111111111';

const servicio: ServicioProgramable = {
  servicioId: SERVICIO_ID,
  proyectoId: 'p1',
  clienteId: 'c1',
  estado: 'ACTIVO',
  estadoTrabajo: 'PROGRAMADO',
  proyectoActivo: true,
  clienteActivo: true,
};

function visita(parcial: Partial<VisitaProgramacion> = {}): VisitaProgramacion {
  return {
    id: VISITA_ID,
    fecha: '2026-12-05',
    hora: '08:30',
    clienteId: 'c1',
    proyectoId: 'p1',
    servicioId: SERVICIO_ID,
    tecnicoTitularId: null,
    observaciones: '',
    estadoCampo: 'PENDIENTE',
    clienteRazonSocial: 'Kappa Renovación S.A.',
    clienteCodigoCorto: 'KAPPA',
    sedeNombre: 'PLANTA_CHILCA',
    servicioTipo: 'DRT',
    tecnicoTitularNombre: null,
    editable: true,
    origen: 'PROGRAMADA',
    ...parcial,
  };
}

function repoFalso(): jest.Mocked<VisitaProgramacionRepository> {
  return {
    buscarServicio: jest.fn().mockResolvedValue(servicio),
    buscarTecnico: jest.fn().mockResolvedValue({ id: TECNICO_ID, cargo: 'TECNICO_OPERADOR', estado: 'ACTIVO' }),
    listarTecnicosActivos: jest.fn(),
    crear: jest.fn().mockImplementation(async (n) => visita({ ...n })),
    buscarPorId: jest.fn().mockResolvedValue(visita()),
    listar: jest.fn(),
    actualizarSiEditable: jest.fn().mockImplementation(async (_id, cambios) => ({ tipo: 'OK', valor: visita({ ...cambios }) })),
    eliminarSiEditable: jest.fn().mockResolvedValue({ tipo: 'OK', valor: null }),
  };
}

async function errorDe(promesa: Promise<unknown>): Promise<any> {
  return promesa.then(
    () => {
      throw new Error('Se esperaba un error');
    },
    (e) => e,
  );
}

describe('Programación de visitas (GAF-72)', () => {
  let repo: jest.Mocked<VisitaProgramacionRepository>;
  let auditoria: { registrarEvento: jest.Mock };

  beforeEach(() => {
    repo = repoFalso();
    auditoria = { registrarEvento: jest.fn().mockResolvedValue(null) };
  });

  describe('ProgramarVisitaUseCase', () => {
    const programar = () => new ProgramarVisitaUseCase(repo, auditoria as unknown as AuditoriaService);
    const registro = { servicioId: SERVICIO_ID, fecha: '2026-12-05', hora: '08:30' };

    it('crea la visita con el cliente y la sede del servicio, sin titular, y la audita', async () => {
      const creada = await programar().ejecutar({ ...registro, ...ACTOR }, HOY);

      expect(repo.crear).toHaveBeenCalledWith({
        servicioId: SERVICIO_ID,
        proyectoId: 'p1',
        clienteId: 'c1',
        fecha: '2026-12-05',
        hora: '08:30',
        tecnicoTitularId: null,
        observaciones: '',
      });
      expect(creada.id).toBe(VISITA_ID);
      expect(auditoria.registrarEvento).toHaveBeenCalledWith({
        ...ACTOR,
        modulo: 'OPERACIONES',
        accion: 'PROGRAMAR_VISITA',
        entidad: 'visita',
        entidadId: VISITA_ID,
        payloadAnterior: null,
        payloadNuevo: { servicioId: SERVICIO_ID, fecha: '2026-12-05', hora: '08:30', tecnicoTitularId: null, observaciones: '' },
      });
    });

    it('con titular válido lo guarda', async () => {
      await programar().ejecutar({ ...registro, tecnicoTitularId: TECNICO_ID, observaciones: 'Traer EPP', ...ACTOR }, HOY);

      expect(repo.buscarTecnico).toHaveBeenCalledWith(TECNICO_ID);
      expect(repo.crear).toHaveBeenCalledWith(expect.objectContaining({ tecnicoTitularId: TECNICO_ID, observaciones: 'Traer EPP' }));
    });

    it('404 si el servicio no existe, sin crear ni auditar', async () => {
      repo.buscarServicio.mockResolvedValue(null);

      expect(await errorDe(programar().ejecutar({ ...registro, ...ACTOR }, HOY))).toBeInstanceOf(NotFoundException);
      expect(repo.crear).not.toHaveBeenCalled();
      expect(auditoria.registrarEvento).not.toHaveBeenCalled();
    });

    it('409 si el servicio está concluido', async () => {
      repo.buscarServicio.mockResolvedValue({ ...servicio, estadoTrabajo: 'CONCLUIDO' });

      const error = await errorDe(programar().ejecutar({ ...registro, ...ACTOR }, HOY));
      expect(error).toBeInstanceOf(ConflictException);
      expect(error.message).toMatch(/está concluido/);
      expect(repo.crear).not.toHaveBeenCalled();
    });

    it('400 señalando el campo si la fecha es pasada o el titular no es un técnico activo', async () => {
      const pasada = await errorDe(programar().ejecutar({ ...registro, fecha: '2026-11-29', ...ACTOR }, HOY));
      expect(pasada).toBeInstanceOf(BadRequestException);
      expect(pasada.getResponse()).toEqual(expect.objectContaining({ errors: [{ path: 'fecha', message: expect.stringMatching(/pasada/) }] }));

      repo.buscarTecnico.mockResolvedValue({ id: TECNICO_ID, cargo: 'SUPERVISOR', estado: 'ACTIVO' });
      const titular = await errorDe(programar().ejecutar({ ...registro, tecnicoTitularId: TECNICO_ID, ...ACTOR }, HOY));
      expect(titular.getResponse()).toEqual(expect.objectContaining({ errors: [{ path: 'tecnicoTitularId', message: expect.any(String) }] }));
      expect(repo.crear).not.toHaveBeenCalled();
    });
  });

  describe('ActualizarVisitaUseCase', () => {
    const actualizar = () => new ActualizarVisitaUseCase(repo, auditoria as unknown as AuditoriaService);

    it('reprograma fecha y hora y audita el antes y el después', async () => {
      const res = await actualizar().ejecutar({ id: VISITA_ID, cambios: { fecha: '2026-12-10', hora: '10:00' }, ...ACTOR }, HOY);

      expect(repo.actualizarSiEditable).toHaveBeenCalledWith(VISITA_ID, { fecha: '2026-12-10', hora: '10:00' });
      expect(res.fecha).toBe('2026-12-10');
      expect(auditoria.registrarEvento).toHaveBeenCalledWith({
        ...ACTOR,
        modulo: 'OPERACIONES',
        accion: 'ACTUALIZAR_VISITA',
        entidad: 'visita',
        entidadId: VISITA_ID,
        payloadAnterior: { fecha: '2026-12-05', hora: '08:30' },
        payloadNuevo: { fecha: '2026-12-10', hora: '10:00' },
      });
    });

    it('asigna y quita el titular; quitarlo no consulta técnicos', async () => {
      await actualizar().ejecutar({ id: VISITA_ID, cambios: { tecnicoTitularId: TECNICO_ID }, ...ACTOR }, HOY);
      expect(repo.buscarTecnico).toHaveBeenCalledWith(TECNICO_ID);

      repo.buscarTecnico.mockClear();
      repo.buscarPorId.mockResolvedValue(visita({ tecnicoTitularId: TECNICO_ID }));
      await actualizar().ejecutar({ id: VISITA_ID, cambios: { tecnicoTitularId: null }, ...ACTOR }, HOY);
      expect(repo.buscarTecnico).not.toHaveBeenCalled();
      expect(repo.actualizarSiEditable).toHaveBeenLastCalledWith(VISITA_ID, { tecnicoTitularId: null });
      expect(auditoria.registrarEvento).toHaveBeenLastCalledWith(
        expect.objectContaining({ payloadAnterior: { tecnicoTitularId: TECNICO_ID }, payloadNuevo: { tecnicoTitularId: null } }),
      );
    });

    it('una visita vencida y sin iniciar puede cambiar de titular sin mover la fecha', async () => {
      repo.buscarPorId.mockResolvedValue(visita({ fecha: '2026-11-20' }));

      await expect(actualizar().ejecutar({ id: VISITA_ID, cambios: { tecnicoTitularId: TECNICO_ID }, ...ACTOR }, HOY)).resolves.toBeDefined();
    });

    it('404 si la visita no existe', async () => {
      repo.buscarPorId.mockResolvedValue(null);
      expect(await errorDe(actualizar().ejecutar({ id: VISITA_ID, cambios: { hora: '09:00' }, ...ACTOR }, HOY))).toBeInstanceOf(NotFoundException);
    });

    it('409 si la visita ya tiene la inspección iniciada, sin tocarla ni auditar', async () => {
      repo.buscarPorId.mockResolvedValue(visita({ editable: false, estadoCampo: 'EN_CURSO' }));

      const error = await errorDe(actualizar().ejecutar({ id: VISITA_ID, cambios: { fecha: '2026-12-10' }, ...ACTOR }, HOY));
      expect(error).toBeInstanceOf(ConflictException);
      expect(repo.actualizarSiEditable).not.toHaveBeenCalled();
      expect(auditoria.registrarEvento).not.toHaveBeenCalled();
    });

    it('409 si la inspección se inició entre la lectura y el cambio', async () => {
      repo.actualizarSiEditable.mockResolvedValue({ tipo: 'NO_EDITABLE' });

      expect(await errorDe(actualizar().ejecutar({ id: VISITA_ID, cambios: { hora: '09:00' }, ...ACTOR }, HOY))).toBeInstanceOf(ConflictException);
      expect(auditoria.registrarEvento).not.toHaveBeenCalled();
    });

    it('400 si se reprograma a una fecha pasada; 409 si el servicio ya se canceló', async () => {
      const pasada = await errorDe(actualizar().ejecutar({ id: VISITA_ID, cambios: { fecha: '2026-11-01' }, ...ACTOR }, HOY));
      expect(pasada).toBeInstanceOf(BadRequestException);

      repo.buscarServicio.mockResolvedValue({ ...servicio, estadoTrabajo: 'CANCELADO' });
      const cancelado = await errorDe(actualizar().ejecutar({ id: VISITA_ID, cambios: { hora: '09:00' }, ...ACTOR }, HOY));
      expect(cancelado).toBeInstanceOf(ConflictException);
      expect(repo.actualizarSiEditable).not.toHaveBeenCalled();
    });
  });

  describe('CancelarVisitaUseCase', () => {
    const cancelar = () => new CancelarVisitaUseCase(repo, auditoria as unknown as AuditoriaService);

    it('elimina la visita sin inspección y audita lo que había', async () => {
      await cancelar().ejecutar({ id: VISITA_ID, ...ACTOR });

      expect(repo.eliminarSiEditable).toHaveBeenCalledWith(VISITA_ID);
      expect(auditoria.registrarEvento).toHaveBeenCalledWith({
        ...ACTOR,
        modulo: 'OPERACIONES',
        accion: 'CANCELAR_VISITA',
        entidad: 'visita',
        entidadId: VISITA_ID,
        payloadAnterior: {
          servicioId: SERVICIO_ID,
          proyectoId: 'p1',
          clienteId: 'c1',
          fecha: '2026-12-05',
          hora: '08:30',
          tecnicoTitularId: null,
          observaciones: '',
        },
        payloadNuevo: null,
      });
    });

    it('cancela aunque el servicio ya esté cancelado (limpieza de la agenda)', async () => {
      repo.buscarServicio.mockResolvedValue({ ...servicio, estadoTrabajo: 'CANCELADO' });
      await expect(cancelar().ejecutar({ id: VISITA_ID, ...ACTOR })).resolves.toBeUndefined();
    });

    it('404 si no existe; 409 si tiene inspección, antes o durante la eliminación', async () => {
      repo.buscarPorId.mockResolvedValueOnce(null);
      expect(await errorDe(cancelar().ejecutar({ id: VISITA_ID, ...ACTOR }))).toBeInstanceOf(NotFoundException);

      repo.buscarPorId.mockResolvedValueOnce(visita({ editable: false }));
      expect(await errorDe(cancelar().ejecutar({ id: VISITA_ID, ...ACTOR }))).toBeInstanceOf(ConflictException);
      expect(repo.eliminarSiEditable).not.toHaveBeenCalled();

      repo.eliminarSiEditable.mockResolvedValue({ tipo: 'NO_EDITABLE' });
      expect(await errorDe(cancelar().ejecutar({ id: VISITA_ID, ...ACTOR }))).toBeInstanceOf(ConflictException);
      expect(auditoria.registrarEvento).not.toHaveBeenCalled();
    });
  });
});
