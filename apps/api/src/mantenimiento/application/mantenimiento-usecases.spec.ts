import { BadRequestException } from '@nestjs/common';
import { RegistrarClienteUseCase } from './registrar-cliente.usecase';
import { RegistrarProyectoUseCase } from './registrar-proyecto.usecase';
import { ActualizarProyectoUseCase } from './actualizar-proyecto.usecase';
import { RegistrarPersonalUseCase } from './registrar-personal.usecase';
import { Cliente } from '../domain/cliente';
import { Proyecto } from '../domain/proyecto';
import { Personal } from '../domain/personal';
import { ClienteRepository } from '../domain/ports/cliente.repository';
import { ProyectoRepository } from '../domain/ports/proyecto.repository';
import { PersonalRepository } from '../domain/ports/personal.repository';

describe('Mantenimiento Use Cases (T2.2)', () => {
  let mockClienteRepo: jest.Mocked<ClienteRepository>;
  let mockProyectoRepo: jest.Mocked<ProyectoRepository>;
  let mockPersonalRepo: jest.Mocked<PersonalRepository>;

  beforeEach(() => {
    mockClienteRepo = {
      guardar: jest.fn().mockResolvedValue(undefined),
      buscarPorId: jest.fn(),
      buscarPorRuc: jest.fn(),
      buscarPorCodigoCorto: jest.fn(),
      listarTodos: jest.fn(),
    };

    mockProyectoRepo = {
      guardar: jest.fn().mockResolvedValue(undefined),
      buscarPorId: jest.fn(),
      buscarPorClienteId: jest.fn(),
      buscarPorClienteYNombre: jest.fn(),
    };

    mockPersonalRepo = {
      guardar: jest.fn().mockResolvedValue(undefined),
      buscarPorId: jest.fn(),
      buscarPorDni: jest.fn(),
      buscarPorUsuario: jest.fn(),
      listarActivos: jest.fn(),
    };
  });

  describe('RegistrarClienteUseCase', () => {
    it('should register a new client successfully when RUC and codigoCorto are unique', async () => {
      mockClienteRepo.buscarPorRuc.mockResolvedValue(null);
      mockClienteRepo.buscarPorCodigoCorto.mockResolvedValue(null);

      const useCase = new RegistrarClienteUseCase(mockClienteRepo);
      const cliente = await useCase.execute({
        id: 'c1',
        razonSocial: 'SIGMA I S.A.',
        ruc: '20512345671',
        codigoCorto: 'SIGMA',
        direccionFiscal: 'Mollendo',
        giroNegocio: 'Energía',
        contactoNombre: 'Pedro Alvarez',
        contactoCargo: 'Gerente',
        contactoTelefono: '958112233',
        contactoCorreo: 'palvarez@sigma.pe',
      });

      expect(cliente.ruc).toBe('20512345671');
      expect(mockClienteRepo.guardar).toHaveBeenCalledTimes(1);
    });

    it('should throw an error if RUC is already registered', async () => {
      mockClienteRepo.buscarPorRuc.mockResolvedValue(
        new Cliente({
          id: 'c0',
          razonSocial: 'Existente',
          ruc: '20512345671',
          codigoCorto: 'EXIST',
          direccionFiscal: 'Lima',
          giroNegocio: 'Varios',
          contactoNombre: 'Admin',
          contactoCargo: 'Jefe',
          contactoTelefono: '999',
          contactoCorreo: 'admin@exist.pe',
        }),
      );

      const useCase = new RegistrarClienteUseCase(mockClienteRepo);
      await expect(
        useCase.execute({
          id: 'c1',
          razonSocial: 'SIGMA I S.A.',
          ruc: '20512345671',
          codigoCorto: 'SIGMA',
          direccionFiscal: 'Mollendo',
          giroNegocio: 'Energía',
          contactoNombre: 'Pedro Alvarez',
          contactoCargo: 'Gerente',
          contactoTelefono: '958112233',
          contactoCorreo: 'palvarez@sigma.pe',
        }),
      ).rejects.toThrow('Ya existe un cliente registrado con el RUC: 20512345671');
    });

    it('should throw an error if codigoCorto is already registered', async () => {
      mockClienteRepo.buscarPorRuc.mockResolvedValue(null);
      mockClienteRepo.buscarPorCodigoCorto.mockResolvedValue(
        new Cliente({
          id: 'c0',
          razonSocial: 'Otro',
          ruc: '20999999906',
          codigoCorto: 'SIGMA',
          direccionFiscal: 'Lima',
          giroNegocio: 'Varios',
          contactoNombre: 'Admin',
          contactoCargo: 'Jefe',
          contactoTelefono: '999',
          contactoCorreo: 'admin@otro.pe',
        }),
      );

      const useCase = new RegistrarClienteUseCase(mockClienteRepo);
      await expect(
        useCase.execute({
          id: 'c1',
          razonSocial: 'SIGMA I S.A.',
          ruc: '20512345671',
          codigoCorto: 'SIGMA',
          direccionFiscal: 'Mollendo',
          giroNegocio: 'Energía',
          contactoNombre: 'Pedro Alvarez',
          contactoCargo: 'Gerente',
          contactoTelefono: '958112233',
          contactoCorreo: 'palvarez@sigma.pe',
        }),
      ).rejects.toThrow('Ya existe un cliente con el código corto: SIGMA');
    });
  });

  describe('Personas naturales bajo el cliente VARIOS (spec §7.1)', () => {
    const cliente = (codigoCorto: string, ruc: string) =>
      new Cliente({
        id: 'c1',
        razonSocial: codigoCorto,
        ruc,
        codigoCorto,
        direccionFiscal: 'Mollendo',
        giroNegocio: 'Varios',
        contactoNombre: 'Contacto',
        contactoCargo: 'Cargo',
        contactoTelefono: '958112233',
        contactoCorreo: 'contacto@ejemplo.pe',
      });
    const sede = { id: 'p1', clienteId: 'c1', nombre: 'JUAN_PEREZ', direccionSede: 'Calle 1', distrito: 'D', provincia: 'P', departamento: 'A', contactoNombre: 'Juan Pérez', contactoCargo: 'Titular', contactoTelefono: '958123456' };

    it('una sede del cliente VARIOS exige el DNI de la persona natural', async () => {
      mockClienteRepo.buscarPorId.mockResolvedValue(cliente('VARIOS', '12345678910'));
      mockProyectoRepo.buscarPorClienteYNombre.mockResolvedValue(null);
      const useCase = new RegistrarProyectoUseCase(mockProyectoRepo, mockClienteRepo);

      await expect(useCase.execute(sede)).rejects.toThrow(/DNI/);
      const conDni = await useCase.execute({ ...sede, dniPersona: '45891234' });
      expect(conDni.dniPersona).toBe('45891234');
    });

    it('una sede de otro cliente no lleva DNI', async () => {
      mockClienteRepo.buscarPorId.mockResolvedValue(cliente('SIGMA', '20512345671'));
      mockProyectoRepo.buscarPorClienteYNombre.mockResolvedValue(null);
      await expect(new RegistrarProyectoUseCase(mockProyectoRepo, mockClienteRepo).execute({ ...sede, dniPersona: '45891234' })).rejects.toThrow(
        /solo.*VARIOS/,
      );
    });

    it('al editar no se puede quitar el DNI de una persona natural ni ponerlo en otra sede', async () => {
      const useCase = new ActualizarProyectoUseCase(mockProyectoRepo, mockClienteRepo);
      mockProyectoRepo.buscarPorId.mockResolvedValue(new Proyecto({ ...sede, dniPersona: '45891234' }));
      mockClienteRepo.buscarPorId.mockResolvedValue(cliente('VARIOS', '12345678910'));
      await expect(useCase.execute({ id: 'p1', dniPersona: null })).rejects.toThrow(/DNI/);
      expect((await useCase.execute({ id: 'p1', dniPersona: '41234567' })).dniPersona).toBe('41234567');

      mockProyectoRepo.buscarPorId.mockResolvedValue(new Proyecto(sede));
      mockClienteRepo.buscarPorId.mockResolvedValue(cliente('SIGMA', '20512345671'));
      await expect(useCase.execute({ id: 'p1', dniPersona: '45891234' })).rejects.toThrow(/solo.*VARIOS/);
    });
  });

  describe('RegistrarProyectoUseCase', () => {
    it('should register a project when client exists and name is unique in client', async () => {
      mockClienteRepo.buscarPorId.mockResolvedValue(
        new Cliente({
          id: 'c1',
          razonSocial: 'SIGMA I S.A.',
          ruc: '20512345671',
          codigoCorto: 'SIGMA',
          direccionFiscal: 'Mollendo',
          giroNegocio: 'Energía',
          contactoNombre: 'Pedro Alvarez',
          contactoCargo: 'Gerente',
          contactoTelefono: '958112233',
          contactoCorreo: 'palvarez@sigma.pe',
        }),
      );
      mockProyectoRepo.buscarPorClienteYNombre.mockResolvedValue(null);

      const useCase = new RegistrarProyectoUseCase(mockProyectoRepo, mockClienteRepo);
      const proyecto = await useCase.execute({
        id: 'p1',
        clienteId: 'c1',
        nombre: 'ALMACEN_CENTRAL',
        direccionSede: 'Av. Industrial 456',
        distrito: 'Islay',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Juan',
        contactoCargo: 'Jefe Almacen',
        contactoTelefono: '954112233',
      });

      expect(proyecto.nombre).toBe('ALMACEN_CENTRAL');
      expect(mockProyectoRepo.guardar).toHaveBeenCalledTimes(1);
    });

    it('should throw an error if client does not exist', async () => {
      mockClienteRepo.buscarPorId.mockResolvedValue(null);

      const useCase = new RegistrarProyectoUseCase(mockProyectoRepo, mockClienteRepo);
      await expect(
        useCase.execute({
          id: 'p1',
          clienteId: 'c_inexistente',
          nombre: 'SEDE_1',
          direccionSede: 'Dir',
          distrito: 'D',
          provincia: 'P',
          departamento: 'D',
          contactoNombre: 'C',
          contactoCargo: 'J',
          contactoTelefono: '9',
        }),
      ).rejects.toThrow('No se encontró el cliente con ID: c_inexistente');
    });
  });

  describe('RegistrarPersonalUseCase', () => {
    it('should throw an error if DNI already exists', async () => {
      mockPersonalRepo.buscarPorDni.mockResolvedValue(
        new Personal({
          id: 'u0',
          dni: '45892312',
          nombres: 'Jorge',
          apellidos: 'Castro',
          cargo: 'SUPERVISOR',
          telefono: '999',
        }),
      );

      const useCase = new RegistrarPersonalUseCase(mockPersonalRepo);
      await expect(
        useCase.execute({
          id: 'u1',
          dni: '45892312',
          nombres: 'Nuevo',
          apellidos: 'Tecnico',
          cargo: 'TECNICO_OPERADOR',
          telefono: '988888888',
        }),
      ).rejects.toThrow('Ya existe un colaborador registrado con el DNI: 45892312');
    });
  });

  describe('ActualizarProyectoUseCase', () => {
    it('actualiza datos de sede correctamente', async () => {
      const { ActualizarProyectoUseCase } = await import('./actualizar-proyecto.usecase');
      const proyecto = new Proyecto({
        id: 'p1',
        clienteId: 'c1',
        nombre: 'SEDE_ORIGINAL',
        direccionSede: 'Calle 1',
        distrito: 'Distrito 1',
        provincia: 'Provincia 1',
        departamento: 'Dept 1',
        contactoNombre: 'Juan',
        contactoCargo: 'Jefe',
        contactoTelefono: '958123456',
      });
      mockProyectoRepo.buscarPorId.mockResolvedValue(proyecto);
      mockProyectoRepo.buscarPorClienteYNombre.mockResolvedValue(null);

      const useCase = new ActualizarProyectoUseCase(mockProyectoRepo, mockClienteRepo);
      const res = await useCase.execute({
        id: 'p1',
        nombre: 'SEDE_MODIFICADA',
        direccionSede: 'Calle 2',
      });

      expect(res.nombre).toBe('SEDE_MODIFICADA');
      expect(res.direccionSede).toBe('Calle 2');
      expect(mockProyectoRepo.guardar).toHaveBeenCalled();
    });

    it('rechaza si nombre está duplicado en el mismo cliente', async () => {
      const { ActualizarProyectoUseCase } = await import('./actualizar-proyecto.usecase');
      const proyecto = new Proyecto({
        id: 'p1',
        clienteId: 'c1',
        nombre: 'SEDE_ORIGINAL',
        direccionSede: 'Calle 1',
        distrito: 'Distrito 1',
        provincia: 'Provincia 1',
        departamento: 'Dept 1',
        contactoNombre: 'Juan',
        contactoCargo: 'Jefe',
        contactoTelefono: '958123456',
      });
      const proyectoExistente = new Proyecto({
        id: 'p2',
        clienteId: 'c1',
        nombre: 'SEDE_EXISTENTE',
        direccionSede: 'Calle 3',
        distrito: 'Distrito 1',
        provincia: 'Provincia 1',
        departamento: 'Dept 1',
        contactoNombre: 'Juan',
        contactoCargo: 'Jefe',
        contactoTelefono: '958123456',
      });
      mockProyectoRepo.buscarPorId.mockResolvedValue(proyecto);
      mockProyectoRepo.buscarPorClienteYNombre.mockResolvedValue(proyectoExistente);

      const useCase = new ActualizarProyectoUseCase(mockProyectoRepo, mockClienteRepo);
      await expect(
        useCase.execute({ id: 'p1', nombre: 'SEDE_EXISTENTE' }),
      ).rejects.toThrow('El cliente ya posee una sede registrada con el nombre: SEDE_EXISTENTE');
    });

    describe('coherencia de montoPresupuestado y moneda en actualización parcial (GAF-105)', () => {
      const crearProyecto = (extra: { montoPresupuestado?: number; moneda?: 'PEN' | 'USD' } = {}) =>
        new Proyecto({
          id: 'p1',
          clienteId: 'c1',
          nombre: 'SEDE_ORIGINAL',
          direccionSede: 'Calle 1',
          distrito: 'Distrito 1',
          provincia: 'Provincia 1',
          departamento: 'Dept 1',
          contactoNombre: 'Juan',
          contactoCargo: 'Jefe',
          contactoTelefono: '958123456',
          ...extra,
        });

      async function ejecutar(almacenado: Proyecto, cambios: { montoPresupuestado?: number | null; moneda?: 'PEN' | 'USD' | null }) {
        const { ActualizarProyectoUseCase } = await import('./actualizar-proyecto.usecase');
        mockProyectoRepo.buscarPorId.mockResolvedValue(almacenado);
        return new ActualizarProyectoUseCase(mockProyectoRepo, mockClienteRepo).execute({ id: 'p1', ...cambios });
      }

      async function errorDe(promesa: Promise<unknown>) {
        const error = await promesa.then(
          () => null,
          (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(BadRequestException);
        return (error as BadRequestException).getResponse() as { message: string[]; errors: { path: string; message: string }[] };
      }

      it('nombra el campo moneda cuando solo llega moneda y la sede no tiene presupuesto', async () => {
        const cuerpo = await errorDe(ejecutar(crearProyecto(), { moneda: 'USD' }));
        expect(cuerpo.errors).toEqual([{ path: 'moneda', message: 'No se puede especificar una moneda sin un presupuesto' }]);
        expect(cuerpo.message).toEqual(['moneda: No se puede especificar una moneda sin un presupuesto']);
        expect(mockProyectoRepo.guardar).not.toHaveBeenCalled();
      });

      it('nombra el campo moneda cuando solo llega el presupuesto y la sede no tiene moneda', async () => {
        const cuerpo = await errorDe(ejecutar(crearProyecto(), { montoPresupuestado: 100 }));
        expect(cuerpo.errors[0].path).toBe('moneda');
      });

      it('nombra montoPresupuestado cuando el valor es negativo', async () => {
        const cuerpo = await errorDe(ejecutar(crearProyecto(), { montoPresupuestado: -1, moneda: 'PEN' }));
        expect(cuerpo.errors[0].path).toBe('montoPresupuestado');
      });

      it('acepta solo moneda si la sede ya tiene presupuesto, y solo presupuesto si ya tiene moneda', async () => {
        const soloMoneda = await ejecutar(crearProyecto({ montoPresupuestado: 100, moneda: 'PEN' }), { moneda: 'USD' });
        expect(soloMoneda.moneda).toBe('USD');
        expect(soloMoneda.montoPresupuestado).toBe(100);
        const soloMonto = await ejecutar(crearProyecto({ montoPresupuestado: 100, moneda: 'PEN' }), { montoPresupuestado: 250 });
        expect(soloMonto.montoPresupuestado).toBe(250);
        expect(soloMonto.moneda).toBe('PEN');
      });
    });
  });

  describe('RegistrarServicioContratadoUseCase', () => {
    it('debe registrar un servicio contratado si la sede existe y está activa', async () => {
      const { RegistrarServicioContratadoUseCase } = await import(
        './registrar-servicio-contratado.usecase'
      );
      const mockServicioRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn(),
        buscarPorProyectoId: jest.fn(),
      };
      const mockProyecto = new Proyecto({
        id: 'p1',
        clienteId: 'c1',
        nombre: 'SEDE_CENTRAL',
        direccionSede: 'Av. Industrial 123',
        distrito: 'Cerro Colorado',
        provincia: 'Arequipa',
        departamento: 'Arequipa',
        contactoNombre: 'Juan',
        contactoCargo: 'Jefe',
        contactoTelefono: '958111222',
        estado: 'ACTIVO',
      });
      mockProyectoRepo.buscarPorId.mockResolvedValue(mockProyecto);

      const useCase = new RegistrarServicioContratadoUseCase(mockServicioRepo, mockProyectoRepo);
      const res = await useCase.execute({
        id: 's1',
        proyectoId: 'p1',
        tipoServicio: 'DSF',
        frecuencia: 'MENSUAL',
        areaTotalM2: 1000,
        areaTratarM2: 500,
      });

      expect(res.id).toBe('s1');
      expect(mockServicioRepo.guardar).toHaveBeenCalled();
    });

    it('debe lanzar NotFoundException si la sede no existe', async () => {
      const { RegistrarServicioContratadoUseCase } = await import(
        './registrar-servicio-contratado.usecase'
      );
      const { NotFoundException } = await import('@nestjs/common');
      const mockServicioRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn(),
        buscarPorProyectoId: jest.fn(),
      };
      mockProyectoRepo.buscarPorId.mockResolvedValue(null);

      const useCase = new RegistrarServicioContratadoUseCase(mockServicioRepo, mockProyectoRepo);
      await expect(
        useCase.execute({
          id: 's1',
          proyectoId: 'p-inexistente',
          tipoServicio: 'DSF',
          frecuencia: 'MENSUAL',
          areaTotalM2: 1000,
          areaTratarM2: 500,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('debe lanzar BadRequestException si la sede está inactiva', async () => {
      const { RegistrarServicioContratadoUseCase } = await import(
        './registrar-servicio-contratado.usecase'
      );
      const { BadRequestException } = await import('@nestjs/common');
      const mockServicioRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn(),
        buscarPorProyectoId: jest.fn(),
      };
      const mockProyectoInactivo = new Proyecto({
        id: 'p1',
        clienteId: 'c1',
        nombre: 'SEDE_INACTIVA',
        direccionSede: 'Av. Industrial 123',
        distrito: 'Cerro Colorado',
        provincia: 'Arequipa',
        departamento: 'Arequipa',
        contactoNombre: 'Juan',
        contactoCargo: 'Jefe',
        contactoTelefono: '958111222',
        estado: 'INACTIVO',
      });
      mockProyectoRepo.buscarPorId.mockResolvedValue(mockProyectoInactivo);

      const useCase = new RegistrarServicioContratadoUseCase(mockServicioRepo, mockProyectoRepo);
      await expect(
        useCase.execute({
          id: 's1',
          proyectoId: 'p1',
          tipoServicio: 'DSF',
          frecuencia: 'MENSUAL',
          areaTotalM2: 1000,
          areaTratarM2: 500,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('ActualizarServicioContratadoUseCase', () => {
    it('actualiza datos del servicio contratado correctamente', async () => {
      const { ActualizarServicioContratadoUseCase } = await import(
        './actualizar-servicio-contratado.usecase'
      );
      const { ServicioContratado } = await import('../domain/servicio-contratado');
      const servicio = new ServicioContratado({
        id: 's1',
        proyectoId: 'p1',
        tipoServicio: 'DSF',
        frecuencia: 'MENSUAL',
        areaTotalM2: 1000,
        areaTratarM2: 500,
      });

      const mockServicioRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(servicio),
        buscarPorProyectoId: jest.fn(),
      };

      const useCase = new ActualizarServicioContratadoUseCase(mockServicioRepo);
      const res = await useCase.execute({
        id: 's1',
        frecuencia: 'QUINCENAL',
        areaTratarM2: 800,
        insumosAutorizados: ['i1'],
        equiposAutorizados: ['e1'],
        dosisReferencial: { i1: '5 ml/L' },
      });

      expect(res.frecuencia).toBe('QUINCENAL');
      expect(res.areaTratarM2).toBe(800);
      expect(res.insumosAutorizados).toEqual(['i1']);
      expect(mockServicioRepo.guardar).toHaveBeenCalled();
    });

    describe('coherencia de monto y moneda en actualización parcial (GAF-105)', () => {
      async function ejecutar(
        almacenado: { monto?: number; moneda?: 'PEN' | 'USD' },
        cambios: { monto?: number | null; moneda?: 'PEN' | 'USD' | null },
      ) {
        const { ActualizarServicioContratadoUseCase } = await import('./actualizar-servicio-contratado.usecase');
        const { ServicioContratado } = await import('../domain/servicio-contratado');
        const servicio = new ServicioContratado({
          id: 's1',
          proyectoId: 'p1',
          tipoServicio: 'DSF',
          frecuencia: 'MENSUAL',
          areaTotalM2: 1000,
          areaTratarM2: 500,
          ...almacenado,
        });
        const repo = {
          guardar: jest.fn().mockResolvedValue(undefined),
          buscarPorId: jest.fn().mockResolvedValue(servicio),
          buscarPorProyectoId: jest.fn(),
        };
        const resultado = await new ActualizarServicioContratadoUseCase(repo).execute({ id: 's1', ...cambios }).then(
          (r) => ({ r, error: null as unknown }),
          (error: unknown) => ({ r: null, error }),
        );
        return { ...resultado, repo };
      }

      it('nombra el campo moneda cuando solo llega moneda y el servicio no tiene monto', async () => {
        const { error, repo } = await ejecutar({}, { moneda: 'USD' });
        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).getResponse()).toMatchObject({
          message: ['moneda: No se puede especificar una moneda sin un monto'],
          errors: [{ path: 'moneda', message: 'No se puede especificar una moneda sin un monto' }],
        });
        expect(repo.guardar).not.toHaveBeenCalled();
      });

      it('nombra el campo moneda cuando solo llega monto y el servicio no tiene moneda', async () => {
        const { error } = await ejecutar({}, { monto: 100 });
        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).getResponse()).toMatchObject({ errors: [{ path: 'moneda' }] });
      });

      it('nombra monto cuando el valor es negativo', async () => {
        const { error } = await ejecutar({}, { monto: -5, moneda: 'PEN' });
        expect((error as BadRequestException).getResponse()).toMatchObject({ errors: [{ path: 'monto' }] });
      });

      it('acepta solo moneda si el servicio ya tiene monto, y solo monto si ya tiene moneda', async () => {
        const soloMoneda = await ejecutar({ monto: 100, moneda: 'PEN' }, { moneda: 'USD' });
        expect(soloMoneda.r).toMatchObject({ monto: 100, moneda: 'USD' });
        const soloMonto = await ejecutar({ monto: 100, moneda: 'PEN' }, { monto: 250 });
        expect(soloMonto.r).toMatchObject({ monto: 250, moneda: 'PEN' });
      });
    });
  });

  describe('ActivarInsumoUseCase', () => {
    it('activa un insumo inactivo correctamente', async () => {
      const { ActivarInsumoUseCase } = await import('./activar-insumo.usecase');
      const { Insumo } = await import('../domain/insumo');
      const insumo = new Insumo({
        id: 'i1',
        nombreComercial: 'Cipermetrina',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-1111',
        concentracion: '25%',
        dosisEstandar: '5ml',
        fichaTecnicaKey: 'k1',
        hojaMsdsKey: 'k2',
        estado: 'INACTIVO',
      });
      const mockInsumoRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(insumo),
        buscarPorDigesa: jest.fn(),
        tieneMovimientos: jest.fn().mockResolvedValue(false),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActivarInsumoUseCase(mockInsumoRepo);
      const res = await useCase.execute('i1');
      expect(res.getEstado()).toBe('ACTIVO');
      expect(mockInsumoRepo.guardar).toHaveBeenCalledTimes(1);
    });
  });

  describe('ActualizarInsumoUseCase', () => {
    it('actualiza datos del insumo correctamente', async () => {
      const { ActualizarInsumoUseCase } = await import('./actualizar-insumo.usecase');
      const { Insumo } = await import('../domain/insumo');
      const insumo = new Insumo({
        id: 'i1',
        nombreComercial: 'Cipermetrina 25%',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: '0487-2021/DCEA/DIGESA/SA',
        concentracion: '25%',
        dosisEstandar: '5ml/L',
        fichaTecnicaKey: 'fichas/ciper.pdf',
        hojaMsdsKey: 'msds/ciper.pdf',
      });
      const mockRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(insumo),
        buscarPorDigesa: jest.fn().mockResolvedValue(null),
        tieneMovimientos: jest.fn().mockResolvedValue(false),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActualizarInsumoUseCase(mockRepo, { buscarPorRazonSocial: async () => null });
      const res = await useCase.execute({
        id: 'i1',
        nombreComercial: 'Cipermetrina Plus',
      });
      expect(res.nombreComercial).toBe('Cipermetrina Plus');
      expect(mockRepo.guardar).toHaveBeenCalled();
    });

    it('debe lanzar ConflictException si el nuevo registro DIGESA pertenece a otro insumo', async () => {
      const { ActualizarInsumoUseCase } = await import('./actualizar-insumo.usecase');
      const { ConflictException } = await import('@nestjs/common');
      const { Insumo } = await import('../domain/insumo');
      const insumo1 = new Insumo({
        id: 'i1',
        nombreComercial: 'Insumo 1',
        principioActivo: 'Principio 1',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: '0487-2021/DCEA/DIGESA/SA',
        concentracion: '25%',
        dosisEstandar: '5ml/L',
        fichaTecnicaKey: 'fichas/1.pdf',
        hojaMsdsKey: 'msds/1.pdf',
      });
      const insumo2 = new Insumo({
        id: 'i2',
        nombreComercial: 'Insumo 2',
        principioActivo: 'Principio 2',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: '9999-2022/DCEA/DIGESA/SA',
        concentracion: '50%',
        dosisEstandar: '10ml/L',
        fichaTecnicaKey: 'fichas/2.pdf',
        hojaMsdsKey: 'msds/2.pdf',
      });
      const mockRepo = {
        guardar: jest.fn(),
        buscarPorId: jest.fn().mockResolvedValue(insumo1),
        buscarPorDigesa: jest.fn().mockResolvedValue(insumo2),
        tieneMovimientos: jest.fn().mockResolvedValue(false),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActualizarInsumoUseCase(mockRepo, { buscarPorRazonSocial: async () => null });
      await expect(
        useCase.execute({ id: 'i1', registroDigesa: '9999-2022/DCEA/DIGESA/SA' }),
      ).rejects.toThrow(ConflictException);
    });

    it('permite actualizar manteniendo su propio registro DIGESA', async () => {
      const { ActualizarInsumoUseCase } = await import('./actualizar-insumo.usecase');
      const { Insumo } = await import('../domain/insumo');
      const insumo1 = new Insumo({
        id: 'i1',
        nombreComercial: 'Insumo 1',
        principioActivo: 'Principio 1',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: '0487-2021/DCEA/DIGESA/SA',
        concentracion: '25%',
        dosisEstandar: '5ml/L',
        fichaTecnicaKey: 'fichas/1.pdf',
        hojaMsdsKey: 'msds/1.pdf',
      });
      const mockRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(insumo1),
        buscarPorDigesa: jest.fn().mockResolvedValue(insumo1),
        tieneMovimientos: jest.fn().mockResolvedValue(false),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActualizarInsumoUseCase(mockRepo, { buscarPorRazonSocial: async () => null });
      const res = await useCase.execute({ id: 'i1', registroDigesa: '0487-2021/DCEA/DIGESA/SA' });
      expect(res.registroDigesa).toBe('0487-2021/DCEA/DIGESA/SA');
      expect(mockRepo.guardar).toHaveBeenCalled();
    });
  });

  describe('ActualizarEquipoUseCase', () => {
    it('actualiza datos de un equipo existente', async () => {
      const { ActualizarEquipoUseCase } = await import('./actualizar-equipo.usecase');
      const { Equipo } = await import('../domain/equipo');
      const equipo = new Equipo({
        id: 'e1',
        codigoInterno: 'EQ-01',
        nombre: 'Nebulizador Original',
        tipo: 'NEBULIZACION',
      });
      const mockEquipoRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(equipo),
        buscarPorCodigoInterno: jest.fn().mockResolvedValue(null),
        listarOperativos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActualizarEquipoUseCase(mockEquipoRepo);
      const res = await useCase.execute({
        id: 'e1',
        nombre: 'Nebulizador Actualizado',
        marcaModelo: 'VectorFog H200',
      });
      expect(res.nombre).toBe('Nebulizador Actualizado');
      expect(res.marcaModelo).toBe('VectorFog H200');
      expect(mockEquipoRepo.guardar).toHaveBeenCalledTimes(1);
    });

    it('rechaza actualización si nuevo codigoInterno ya pertenece a otro equipo', async () => {
      const { ActualizarEquipoUseCase } = await import('./actualizar-equipo.usecase');
      const { Equipo } = await import('../domain/equipo');
      const equipo1 = new Equipo({
        id: 'e1',
        codigoInterno: 'EQ-01',
        nombre: 'Equipo 1',
        tipo: 'NEBULIZACION',
      });
      const equipo2 = new Equipo({
        id: 'e2',
        codigoInterno: 'EQ-02',
        nombre: 'Equipo 2',
        tipo: 'NEBULIZACION',
      });
      const mockEquipoRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(equipo1),
        buscarPorCodigoInterno: jest.fn().mockResolvedValue(equipo2),
        listarOperativos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActualizarEquipoUseCase(mockEquipoRepo);
      await expect(
        useCase.execute({ id: 'e1', codigoInterno: 'EQ-02' }),
      ).rejects.toThrow('Ya existe un equipo registrado con el código interno: EQ-02');
    });
  });

  describe('ActualizarPersonalUseCase', () => {
    it('actualiza datos de personal correctamente', async () => {
      const { ActualizarPersonalUseCase } = await import('./actualizar-personal.usecase');
      const { Personal } = await import('../domain/personal');
      const personal = new Personal({
        id: 'p1',
        dni: '45892312',
        nombres: 'Luis',
        apellidos: 'Quispe',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958111222',
      });
      const mockRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(personal),
        buscarPorDni: jest.fn().mockResolvedValue(null),
        buscarPorUsuario: jest.fn().mockResolvedValue(null),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActualizarPersonalUseCase(mockRepo);
      const auditar = jest.fn();
      const res = await useCase.execute({
        id: 'p1',
        nombres: 'Luis Alberto',
        cargo: 'SUPERVISOR',
      }, auditar);
      expect(res.nombres).toBe('Luis Alberto');
      expect(res.cargo).toBe('SUPERVISOR');
      expect(mockRepo.guardar).toHaveBeenCalledWith(res, auditar);
    });

    it('rechaza actualización si nuevo DNI pertenece a otro colaborador', async () => {
      const { ActualizarPersonalUseCase } = await import('./actualizar-personal.usecase');
      const { Personal } = await import('../domain/personal');
      const personal1 = new Personal({
        id: 'p1',
        dni: '45892312',
        nombres: 'Luis',
        apellidos: 'Quispe',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958111222',
      });
      const personal2 = new Personal({
        id: 'p2',
        dni: '70809010',
        nombres: 'Maria',
        apellidos: 'Perez',
        cargo: 'SUPERVISOR',
        telefono: '958333444',
      });
      const mockRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(personal1),
        buscarPorDni: jest.fn().mockResolvedValue(personal2),
        buscarPorUsuario: jest.fn().mockResolvedValue(null),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActualizarPersonalUseCase(mockRepo);
      await expect(
        useCase.execute({ id: 'p1', dni: '70809010' }, jest.fn()),
      ).rejects.toThrow('Ya existe un colaborador registrado con el DNI: 70809010');
    });
  });

  describe('ActivarPersonalUseCase', () => {
    it('reactiva un personal desactivado correctamente', async () => {
      const { ActivarPersonalUseCase } = await import('./activar-personal.usecase');
      const { Personal } = await import('../domain/personal');
      const personal = new Personal({
        id: 'p1',
        dni: '45892312',
        nombres: 'Luis',
        apellidos: 'Quispe',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958111222',
        estado: 'INACTIVO',
      });
      const mockRepo = {
        guardar: jest.fn().mockResolvedValue(undefined),
        buscarPorId: jest.fn().mockResolvedValue(personal),
        buscarPorDni: jest.fn(),
        buscarPorUsuario: jest.fn(),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new ActivarPersonalUseCase(mockRepo);
      const auditar = jest.fn();
      const res = await useCase.execute('p1', auditar);
      expect(res.getEstado()).toBe('ACTIVO');
      expect(mockRepo.guardar).toHaveBeenCalledWith(res, auditar);
    });
  });

  describe('AsignarClavePersonalUseCase', () => {
    const tokenService = { generarToken: jest.fn(), verificarToken: jest.fn() };
    const usuarioRepo = { buscarPorId: jest.fn(), buscarPorUsuario: jest.fn() };

    it.each([true, false])('confirma el desbloqueo si la auditoría se guarda (%s)', async (auditoriaGuardada) => {
      const { AsignarClavePersonalUseCase } = await import('./asignar-clave-personal.usecase');
      const { Personal } = await import('../domain/personal');
      const { hashUsuarioLogin } = await import('../../auth/domain/intentos-login');
      const personal = new Personal({
        id: 'p1',
        dni: '45892312',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        usuario: 'JPEREZ',
      });
      const mockPersonalRepo = {
        guardar: jest.fn(),
        buscarPorId: jest.fn().mockResolvedValue(personal),
        buscarPorDni: jest.fn(),
        buscarPorUsuario: jest.fn(),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const bloqueo = new Set([hashUsuarioLogin('JPEREZ'), hashUsuarioLogin('OTRO')]);
      const bloqueoEnTransaccion = new Set(bloqueo);
      const borrarPorHash = jest.fn((_columna: string, _operador: string, hash: string) => ({
        execute: async () => bloqueoEnTransaccion.delete(hash),
      }));
      const trx = {
        updateTable: jest.fn().mockReturnValue({
          set: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({
              returning: jest.fn().mockReturnValue({
                executeTakeFirstOrThrow: jest.fn().mockResolvedValue({ usuario: 'JPEREZ' }),
              }),
            }),
          }),
        }),
        deleteFrom: jest.fn().mockReturnValue({ where: borrarPorHash }),
      };
      const mockKyselyDb = {
        transaction: () => ({
          execute: async (operacion: (db: typeof trx) => Promise<void>) => {
            await operacion(trx);
            bloqueo.clear();
            for (const hash of bloqueoEnTransaccion) bloqueo.add(hash);
          },
        }),
      } as any;
      const mockAuditoria = {
        registrarEvento: jest.fn().mockImplementation(async () => {
          if (!auditoriaGuardada) throw new Error('Falló la auditoría');
          return { id: 'evt-1' };
        }),
      } as any;

      const useCase = new AsignarClavePersonalUseCase(mockPersonalRepo, mockKyselyDb, mockAuditoria, tokenService, usuarioRepo);
      const resultado = useCase.execute({
        personalId: 'p1',
        clave: 'Gafer2026!Segura',
        actorId: 'admin-1',
        actorUsuario: 'ADMIN',
        actorRol: 'ADMINISTRADOR',
      });
      if (auditoriaGuardada) {
        await expect(resultado).resolves.toBeNull();
      } else {
        await expect(resultado).rejects.toThrow('Falló la auditoría');
      }

      expect(trx.updateTable).toHaveBeenCalledWith('personal');
      expect(trx.deleteFrom).toHaveBeenCalledWith('auth_intentos_login');
      expect(borrarPorHash).toHaveBeenCalledWith('usuario_hash', '=', hashUsuarioLogin('JPEREZ'));
      expect(bloqueo.has(hashUsuarioLogin('JPEREZ'))).toBe(!auditoriaGuardada);
      expect(bloqueo.has(hashUsuarioLogin('OTRO'))).toBe(true);
      expect(mockAuditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({
          modulo: 'PERSONAL',
          accion: 'ASIGNAR_CLAVE_USUARIO',
          entidadId: 'p1',
          detalles: { intentosLoginReiniciados: true },
        }),
        trx,
      );
    }, 15000);

    it('lanza NotFoundException si el colaborador no existe', async () => {
      const { AsignarClavePersonalUseCase } = await import('./asignar-clave-personal.usecase');
      const { NotFoundException } = await import('@nestjs/common');
      const mockPersonalRepo = {
        guardar: jest.fn(),
        buscarPorId: jest.fn().mockResolvedValue(null),
        buscarPorDni: jest.fn(),
        buscarPorUsuario: jest.fn(),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new AsignarClavePersonalUseCase(mockPersonalRepo, {} as any, {} as any, tokenService, usuarioRepo);
      await expect(
        useCase.execute({
          personalId: 'no-existe',
          clave: 'Gafer2026!Segura',
          actorUsuario: 'ADMIN',
          actorRol: 'ADMINISTRADOR',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('lanza BadRequestException si el colaborador no tiene usuario asignado', async () => {
      const { AsignarClavePersonalUseCase } = await import('./asignar-clave-personal.usecase');
      const { BadRequestException } = await import('@nestjs/common');
      const { Personal } = await import('../domain/personal');
      const personalSinUsuario = new Personal({
        id: 'p1',
        dni: '45892312',
        nombres: 'Sin',
        apellidos: 'Usuario',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        usuario: null,
      });
      const mockPersonalRepo = {
        guardar: jest.fn(),
        buscarPorId: jest.fn().mockResolvedValue(personalSinUsuario),
        buscarPorDni: jest.fn(),
        buscarPorUsuario: jest.fn(),
        listarActivos: jest.fn(),
        listarTodos: jest.fn(),
      };
      const useCase = new AsignarClavePersonalUseCase(mockPersonalRepo, {} as any, {} as any, tokenService, usuarioRepo);
      await expect(
        useCase.execute({
          personalId: 'p1',
          clave: 'Gafer2026!Segura',
          actorUsuario: 'ADMIN',
          actorRol: 'ADMINISTRADOR',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Catálogos de Texto, Configuración y Auditoría (GAF-23)', () => {
    let mockAuditoriaService: any;

    beforeEach(() => {
      mockAuditoriaService = {
        registrarEvento: jest.fn().mockResolvedValue({ id: 'evt-1' }),
        consultarEventos: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      };
    });

    describe('ListarCatalogosTextoUseCase', () => {
      it('filtra catálogos de solo administrador si el rol no es ADMINISTRADOR', async () => {
        const { ListarCatalogosTextoUseCase } = await import('./listar-catalogos-texto.usecase');
        const { CatalogoTexto } = await import('../domain/catalogo-texto');
        const catPublico = new CatalogoTexto('hallazgos', 'Hallazgos', ['Item 1'], false);
        const catAdmin = new CatalogoTexto('motivos-modificacion', 'Motivos', ['Error'], true);

        const mockRepo = {
          listar: jest.fn().mockResolvedValue([catPublico, catAdmin]),
          buscarPorId: jest.fn(),
          guardar: jest.fn(),
        };

        const useCase = new ListarCatalogosTextoUseCase(mockRepo);

        // Sin rol o con rol SUPERVISOR
        const resSupervisor = await useCase.execute('SUPERVISOR');
        expect(resSupervisor).toHaveLength(1);
        expect(resSupervisor[0].id).toBe('hallazgos');

        // Con rol ADMINISTRADOR
        const resAdmin = await useCase.execute('ADMINISTRADOR');
        expect(resAdmin).toHaveLength(2);
      });
    });

    describe('ObtenerCatalogoTextoUseCase', () => {
      it('lanza NotFoundException si el catálogo no existe', async () => {
        const { ObtenerCatalogoTextoUseCase } = await import('./obtener-catalogo-texto.usecase');
        const mockRepo = {
          listar: jest.fn(),
          buscarPorId: jest.fn().mockResolvedValue(null),
          guardar: jest.fn(),
        };
        const useCase = new ObtenerCatalogoTextoUseCase(mockRepo);
        await expect(useCase.execute('no-existe')).rejects.toThrow("Catálogo de texto 'no-existe' no encontrado");
      });

      it('bloquea catálogo soloAdministrador a usuarios que no sean ADMINISTRADOR', async () => {
        const { ObtenerCatalogoTextoUseCase } = await import('./obtener-catalogo-texto.usecase');
        const { CatalogoTexto } = await import('../domain/catalogo-texto');
        const catAdmin = new CatalogoTexto('motivos-modificacion', 'Motivos', ['Error'], true);

        const mockRepo = {
          listar: jest.fn(),
          buscarPorId: jest.fn().mockResolvedValue(catAdmin),
          guardar: jest.fn(),
        };
        const useCase = new ObtenerCatalogoTextoUseCase(mockRepo);
        await expect(useCase.execute('motivos-modificacion', 'SUPERVISOR')).rejects.toThrow(
          "El catálogo 'motivos-modificacion' es de acceso exclusivo para ADMINISTRADOR",
        );

        const ok = await useCase.execute('motivos-modificacion', 'ADMINISTRADOR');
        expect(ok.id).toBe('motivos-modificacion');
      });
    });

    describe('ActualizarCatalogoTextoUseCase', () => {
      it('actualiza items y registra evento de auditoría', async () => {
        const { ActualizarCatalogoTextoUseCase } = await import('./actualizar-catalogo-texto.usecase');
        const { CatalogoTexto } = await import('../domain/catalogo-texto');
        const cat = new CatalogoTexto('hallazgos', 'Hallazgos', ['Item viejo']);

        const mockRepo = {
          listar: jest.fn(),
          buscarPorId: jest.fn().mockResolvedValue(cat),
          guardar: jest.fn().mockResolvedValue(undefined),
        };

        const useCase = new ActualizarCatalogoTextoUseCase(mockRepo, mockAuditoriaService);
        const res = await useCase.execute({
          id: 'hallazgos',
          items: ['Cucaracha', 'Mosca'],
          actorUsuario: 'ADMIN',
          actorRol: 'ADMINISTRADOR',
        });

        expect(res.items).toEqual(['Cucaracha', 'Mosca']);
        expect(mockRepo.guardar).toHaveBeenCalled();
        expect(mockAuditoriaService.registrarEvento).toHaveBeenCalledWith(
          expect.objectContaining({
            accion: 'ACTUALIZAR_CATALOGO_TEXTO',
            entidadId: 'hallazgos',
            payloadAnterior: { items: ['Item viejo'] },
            payloadNuevo: { items: ['Cucaracha', 'Mosca'] },
          }),
        );
      });

      it('rechaza modificación de catálogo soloAdministrador por no-admin', async () => {
        const { ActualizarCatalogoTextoUseCase } = await import('./actualizar-catalogo-texto.usecase');
        const { CatalogoTexto } = await import('../domain/catalogo-texto');
        const cat = new CatalogoTexto('motivos-modificacion', 'Motivos', ['Error'], true);

        const mockRepo = {
          listar: jest.fn(),
          buscarPorId: jest.fn().mockResolvedValue(cat),
          guardar: jest.fn(),
        };

        const useCase = new ActualizarCatalogoTextoUseCase(mockRepo, mockAuditoriaService);
        await expect(
          useCase.execute({
            id: 'motivos-modificacion',
            items: ['Nuevo motivo'],
            actorUsuario: 'SUPER',
            actorRol: 'SUPERVISOR',
          }),
        ).rejects.toThrow('solo lo puede modificar el Administrador');
      });
    });

    describe('AgregarItemCatalogoTextoUseCase', () => {
      it('agrega item único y registra auditoría', async () => {
        const { AgregarItemCatalogoTextoUseCase } = await import('./agregar-item-catalogo-texto.usecase');
        const { CatalogoTexto } = await import('../domain/catalogo-texto');
        const cat = new CatalogoTexto('hallazgos', 'Hallazgos', ['Item 1']);

        const mockRepo = {
          listar: jest.fn(),
          buscarPorId: jest.fn().mockResolvedValue(cat),
          guardar: jest.fn().mockResolvedValue(undefined),
        };

        const useCase = new AgregarItemCatalogoTextoUseCase(mockRepo, mockAuditoriaService);
        const res = await useCase.execute({
          id: 'hallazgos',
          item: 'Item 2',
          actorUsuario: 'SUPER',
          actorRol: 'SUPERVISOR',
        });

        expect(res.items).toEqual(['Item 1', 'Item 2']);
        expect(mockAuditoriaService.registrarEvento).toHaveBeenCalledWith(
          expect.objectContaining({
            accion: 'AGREGAR_ITEM_CATALOGO_TEXTO',
            payloadNuevo: { items: ['Item 1', 'Item 2'], itemAgregado: 'Item 2' },
          }),
        );
      });
    });

    describe('Configuración Global y Auditoría', () => {
      it('permite al Administrador actualizar la empresa, conserva otras claves y audita el cambio', async () => {
        const { ActualizarConfiguracionUseCase } = await import('./actualizar-configuracion.usecase');
        const { ConfiguracionSistema } = await import('../domain/configuracion-sistema');
        const anteriores = { empresa: { razonSocial: 'Empresa anterior', logo: 'logo.png' }, versionPlantilla: '2.0' };
        const config = new ConfiguracionSistema('global', null, null, null, '0023-2024-DESA/MINSA', anteriores);
        const repo = { obtener: jest.fn().mockResolvedValue(config), guardar: jest.fn() };
        const useCase = new ActualizarConfiguracionUseCase(repo, mockAuditoriaService);
        const parametros = { empresa: { razonSocial: 'Empresa Demo', ruc: '20123456786' } };

        await expect(useCase.execute({ parametros, actorUsuario: 'SUPER', actorRol: 'SUPERVISOR' })).rejects.toThrow('Solo ADMINISTRADOR');
        expect(repo.guardar).not.toHaveBeenCalled();
        expect(mockAuditoriaService.registrarEvento).not.toHaveBeenCalled();

        await useCase.execute({ parametros, actorUsuario: 'ADMIN', actorRol: 'ADMINISTRADOR' });
        const esperados = { empresa: { ...parametros.empresa, logo: 'logo.png' }, versionPlantilla: '2.0' };
        expect(repo.guardar).toHaveBeenCalledWith(expect.objectContaining({ parametros: esperados }));
        expect(mockAuditoriaService.registrarEvento).toHaveBeenCalledWith(expect.objectContaining({
          accion: 'ACTUALIZAR_CONFIGURACION_SISTEMA',
          payloadAnterior: expect.objectContaining({ parametros: anteriores }),
          payloadNuevo: expect.objectContaining({ parametros: esperados }),
        }));
      });

      it('actualizar-configuracion actualiza Director Técnico y registra auditoría solo si es ADMINISTRADOR', async () => {
        const { ActualizarConfiguracionUseCase } = await import('./actualizar-configuracion.usecase');
        const { ConfiguracionSistema } = await import('../domain/configuracion-sistema');
        const config = new ConfiguracionSistema();

        const mockRepo = {
          obtener: jest.fn().mockResolvedValue(config),
          guardar: jest.fn().mockResolvedValue(undefined),
        };

        const useCase = new ActualizarConfiguracionUseCase(mockRepo, mockAuditoriaService);

        // Bloquea no-admin
        await expect(
          useCase.execute({
            director: { nombre: 'Dr. Test', cip: '12345' },
            actorUsuario: 'SUPER',
            actorRol: 'SUPERVISOR',
          }),
        ).rejects.toThrow('Solo ADMINISTRADOR puede actualizar la configuración del sistema');

        // Permite admin
        const actualizado = await useCase.execute({
          director: { nombre: 'Ing. Director Demo', cip: '84512' },
          actorUsuario: 'ADMIN',
          actorRol: 'ADMINISTRADOR',
        });

        expect(actualizado.directorNombre).toBe('Ing. Director Demo');
        expect(mockAuditoriaService.registrarEvento).toHaveBeenCalledWith(
          expect.objectContaining({
            modulo: 'CONFIGURACION',
            accion: 'ACTUALIZAR_CONFIGURACION_SISTEMA',
          }),
        );
      });

      it('inicia con director nulo por defecto en el dominio (§13)', async () => {
        const { ConfiguracionSistema } = await import('../domain/configuracion-sistema');
        const config = new ConfiguracionSistema();
        expect(config.directorNombre).toBeNull();
        expect(config.directorCip).toBeNull();
        expect(config.directorFirma).toBeNull();
      });

      it('permite remover el director técnico cuando se envía director: null', async () => {
        const { ActualizarConfiguracionUseCase } = await import('./actualizar-configuracion.usecase');
        const { ConfiguracionSistema } = await import('../domain/configuracion-sistema');
        const config = new ConfiguracionSistema(
          'global',
          'Ing. Previo',
          '12345',
          null,
          '0023-2024-DESA/MINSA',
        );

        const mockRepo = {
          obtener: jest.fn().mockResolvedValue(config),
          guardar: jest.fn().mockResolvedValue(undefined),
        };

        const useCase = new ActualizarConfiguracionUseCase(mockRepo, mockAuditoriaService);
        const res = await useCase.execute({
          director: null,
          actorUsuario: 'ADMIN',
          actorRol: 'ADMINISTRADOR',
        });

        expect(res.directorNombre).toBeNull();
        expect(res.directorCip).toBeNull();
      });

      it('consultar-auditoria exige rol ADMINISTRADOR', async () => {
        const { ConsultarAuditoriaUseCase } = await import('./consultar-auditoria.usecase');
        const useCase = new ConsultarAuditoriaUseCase(mockAuditoriaService);


        await expect(
          useCase.execute({ filtros: {}, actorRol: 'TECNICO_OPERADOR' }),
        ).rejects.toThrow('Solo ADMINISTRADOR puede consultar el registro de auditoría');

        mockAuditoriaService.consultarEventos.mockResolvedValueOnce({ items: [{ id: '1' }], total: 1 });
        const res = await useCase.execute({ filtros: {}, actorRol: 'ADMINISTRADOR' });
        expect(res.total).toBe(1);
      });
    });
  });
});
