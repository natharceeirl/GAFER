import { ForbiddenException } from '@nestjs/common';
import { CargoPersonal, TAMANO_MAXIMO_PDF_MANTENIMIENTO } from '@gafer/contracts';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { MantenimientoController } from './mantenimiento.controller';
import { RegistrarClienteUseCase } from '../application/registrar-cliente.usecase';
import { ActualizarClienteUseCase } from '../application/actualizar-cliente.usecase';
import { DesactivarClienteUseCase } from '../application/desactivar-cliente.usecase';
import { ActivarClienteUseCase } from '../application/activar-cliente.usecase';
import { RegistrarProyectoUseCase } from '../application/registrar-proyecto.usecase';
import { RegistrarServicioContratadoUseCase } from '../application/registrar-servicio-contratado.usecase';
import { RegistrarInsumoUseCase } from '../application/registrar-insumo.usecase';
import { DesactivarInsumoUseCase } from '../application/desactivar-insumo.usecase';
import { RegistrarEquipoUseCase } from '../application/registrar-equipo.usecase';
import { ActualizarEstadoEquipoUseCase } from '../application/actualizar-estado-equipo.usecase';
import { RegistrarPersonalUseCase } from '../application/registrar-personal.usecase';
import { DesactivarPersonalUseCase } from '../application/desactivar-personal.usecase';

import { ClienteRepository } from '../domain/ports/cliente.repository';
import { ProyectoRepository } from '../domain/ports/proyecto.repository';
import { ServicioContratadoRepository } from '../domain/ports/servicio-contratado.repository';
import { InsumoRepository } from '../domain/ports/insumo.repository';
import { EquipoRepository } from '../domain/ports/equipo.repository';
import { PersonalRepository } from '../domain/ports/personal.repository';
import { S3StorageService } from '../../shared/infrastructure/storage/s3-storage.service';
import { AutorizarEvidenciaUseCase } from '../application/autorizar-evidencia.usecase';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { ConfirmarEvidenciaUseCase } from '../application/confirmar-evidencia.usecase';
import { Cliente } from '../domain/cliente';
import { Proyecto } from '../domain/proyecto';
import { ServicioContratado } from '../domain/servicio-contratado';
import { Insumo } from '../domain/insumo';
import { Equipo } from '../domain/equipo';
import { Personal } from '../domain/personal';
import { ConfiguracionSistema } from '../domain/configuracion-sistema';

function usuarioConCargo(cargo: CargoPersonal): TokenPayload {
  return { id: 'u-1', usuario: 'USUARIO', cargo, tokenVersion: 1 };
}

describe('MantenimientoController', () => {
  let controller: MantenimientoController;

  // Use Cases Mocks
  let mockClienteUseCase: jest.Mocked<RegistrarClienteUseCase>;
  let mockActualizarClienteUseCase: jest.Mocked<ActualizarClienteUseCase>;
  let mockDesactivarClienteUseCase: jest.Mocked<DesactivarClienteUseCase>;
  let mockActivarClienteUseCase: jest.Mocked<ActivarClienteUseCase>;
  let mockProyectoUseCase: jest.Mocked<RegistrarProyectoUseCase>;
  let mockActualizarProyectoUseCase: jest.Mocked<any>;
  let mockActivarProyectoUseCase: jest.Mocked<any>;
  let mockDesactivarProyectoUseCase: jest.Mocked<any>;
  let mockServicioUseCase: jest.Mocked<RegistrarServicioContratadoUseCase>;
  let mockActualizarServicioUseCase: jest.Mocked<any>;
  let mockActivarServicioUseCase: jest.Mocked<any>;
  let mockCambiarEstadoTrabajoUseCase: jest.Mocked<any>;
  let mockDesactivarServicioUseCase: jest.Mocked<any>;
  let mockInsumoUseCase: jest.Mocked<RegistrarInsumoUseCase>;
  let mockActualizarInsumoUseCase: jest.Mocked<any>;
  let mockDesactivarInsumoUseCase: jest.Mocked<DesactivarInsumoUseCase>;
  let mockActivarInsumoUseCase: jest.Mocked<any>;
  let mockEquipoUseCase: jest.Mocked<RegistrarEquipoUseCase>;
  let mockActualizarEquipoUseCase: jest.Mocked<any>;
  let mockActualizarEstadoEquipoUseCase: jest.Mocked<ActualizarEstadoEquipoUseCase>;
  let mockPersonalUseCase: jest.Mocked<RegistrarPersonalUseCase>;
  let mockActualizarPersonalUseCase: jest.Mocked<any>;
  let mockDesactivarPersonalUseCase: jest.Mocked<DesactivarPersonalUseCase>;
  let mockActivarPersonalUseCase: jest.Mocked<any>;
  let mockAsignarClavePersonalUseCase: jest.Mocked<any>;
  let mockListarCatalogosTextoUseCase: jest.Mocked<any>;
  let mockObtenerCatalogoTextoUseCase: jest.Mocked<any>;
  let mockActualizarCatalogoTextoUseCase: jest.Mocked<any>;
  let mockAgregarItemCatalogoTextoUseCase: jest.Mocked<any>;
  let mockObtenerConfiguracionUseCase: jest.Mocked<any>;
  let mockActualizarConfiguracionUseCase: jest.Mocked<any>;
  let mockConsultarAuditoriaUseCase: jest.Mocked<any>;

  // Repositories Mocks
  let mockClienteRepo: jest.Mocked<ClienteRepository>;
  let mockProyectoRepo: jest.Mocked<ProyectoRepository>;
  let mockServicioRepo: jest.Mocked<ServicioContratadoRepository>;
  let mockInsumoRepo: jest.Mocked<InsumoRepository>;
  let mockEquipoRepo: jest.Mocked<EquipoRepository>;
  let mockPersonalRepo: jest.Mocked<PersonalRepository>;
  let mockStorageService: jest.Mocked<S3StorageService>;

  let mockAuditoria: { registrarEvento: jest.Mock };

  beforeEach(() => {
    mockAuditoria = { registrarEvento: jest.fn().mockResolvedValue(null) };
    mockClienteUseCase = { execute: jest.fn() } as any;
    mockActualizarClienteUseCase = { execute: jest.fn() } as any;
    mockDesactivarClienteUseCase = { execute: jest.fn() } as any;
    mockActivarClienteUseCase = { execute: jest.fn() } as any;
    mockProyectoUseCase = { execute: jest.fn() } as any;
    mockActualizarProyectoUseCase = { execute: jest.fn() } as any;
    mockActivarProyectoUseCase = { execute: jest.fn() } as any;
    mockDesactivarProyectoUseCase = { execute: jest.fn() } as any;
    mockServicioUseCase = { execute: jest.fn() } as any;
    mockActualizarServicioUseCase = { execute: jest.fn() } as any;
    mockActivarServicioUseCase = { execute: jest.fn() } as any;
    mockDesactivarServicioUseCase = { execute: jest.fn() } as any;
    mockCambiarEstadoTrabajoUseCase = { execute: jest.fn() } as any;
    mockInsumoUseCase = { execute: jest.fn() } as any;
    mockActualizarInsumoUseCase = { execute: jest.fn() } as any;
    mockDesactivarInsumoUseCase = { execute: jest.fn() } as any;
    mockActivarInsumoUseCase = { execute: jest.fn() } as any;
    mockEquipoUseCase = { execute: jest.fn() } as any;
    mockActualizarEquipoUseCase = { execute: jest.fn() } as any;
    mockActualizarEstadoEquipoUseCase = { execute: jest.fn() } as any;
    mockPersonalUseCase = { execute: jest.fn() } as any;
    mockActualizarPersonalUseCase = { execute: jest.fn() } as any;
    mockDesactivarPersonalUseCase = { execute: jest.fn() } as any;
    mockActivarPersonalUseCase = { execute: jest.fn() } as any;
    mockAsignarClavePersonalUseCase = { execute: jest.fn() } as any;
    mockListarCatalogosTextoUseCase = { execute: jest.fn() } as any;
    mockObtenerCatalogoTextoUseCase = { execute: jest.fn() } as any;
    mockActualizarCatalogoTextoUseCase = { execute: jest.fn() } as any;
    mockAgregarItemCatalogoTextoUseCase = { execute: jest.fn() } as any;
    mockObtenerConfiguracionUseCase = { execute: jest.fn() } as any;
    mockActualizarConfiguracionUseCase = { execute: jest.fn() } as any;
    mockConsultarAuditoriaUseCase = { execute: jest.fn() } as any;

    mockClienteRepo = {
      guardar: jest.fn(),
      buscarPorId: jest.fn(),
      buscarPorRuc: jest.fn(),
      buscarPorCodigoCorto: jest.fn(),
      listarTodos: jest.fn().mockResolvedValue([]),
    };
    mockProyectoRepo = {
      guardar: jest.fn(),
      buscarPorId: jest.fn(),
      buscarPorClienteId: jest.fn().mockResolvedValue([]),
      buscarPorClienteYNombre: jest.fn(),
    };
    mockServicioRepo = {
      guardar: jest.fn(),
      buscarPorId: jest.fn(),
      buscarPorProyectoId: jest.fn().mockResolvedValue([]),
    };
    mockInsumoRepo = {
      guardar: jest.fn(),
      buscarPorId: jest.fn(),
      buscarPorDigesa: jest.fn(),
      listarActivos: jest.fn().mockResolvedValue([]),
      listarTodos: jest.fn().mockResolvedValue([]),
    };
    mockEquipoRepo = {
      guardar: jest.fn(),
      buscarPorId: jest.fn(),
      buscarPorCodigoInterno: jest.fn(),
      listarOperativos: jest.fn(),
      listarTodos: jest.fn().mockResolvedValue([]),
    };
    mockPersonalRepo = {
      guardar: jest.fn(),
      buscarPorId: jest.fn(),
      buscarPorDni: jest.fn(),
      buscarPorUsuario: jest.fn(),
      listarActivos: jest.fn().mockResolvedValue([]),
      listarTodos: jest.fn().mockResolvedValue([]),
    };
    mockStorageService = {
      getBucketName: jest.fn().mockReturnValue('gafer-test-bucket'),
      generarPresignedUploadUrl: jest.fn().mockResolvedValue('https://s3.gafer.pe/upload?signed=1'),
      generarPresignedDownloadUrl: jest.fn().mockResolvedValue('https://s3.gafer.pe/download?signed=1'),
      leerInicio: jest.fn(),
      subirBuffer: jest.fn(),
    } as any;

    controller = new MantenimientoController(
      mockClienteUseCase,
      mockActualizarClienteUseCase,
      mockDesactivarClienteUseCase,
      mockActivarClienteUseCase,
      mockProyectoUseCase,
      mockActualizarProyectoUseCase,
      mockActivarProyectoUseCase,
      mockDesactivarProyectoUseCase,
      mockServicioUseCase,
      mockActualizarServicioUseCase,
      mockActivarServicioUseCase,
      mockDesactivarServicioUseCase,
      mockCambiarEstadoTrabajoUseCase,
      mockInsumoUseCase,
      mockActualizarInsumoUseCase,
      mockDesactivarInsumoUseCase,
      mockActivarInsumoUseCase,
      mockEquipoUseCase,
      mockActualizarEquipoUseCase,
      mockActualizarEstadoEquipoUseCase,
      mockPersonalUseCase,
      mockActualizarPersonalUseCase,
      mockDesactivarPersonalUseCase,
      mockActivarPersonalUseCase,
      mockAsignarClavePersonalUseCase,
      mockListarCatalogosTextoUseCase,
      mockObtenerCatalogoTextoUseCase,
      mockActualizarCatalogoTextoUseCase,
      mockAgregarItemCatalogoTextoUseCase,
      mockObtenerConfiguracionUseCase,
      mockActualizarConfiguracionUseCase,
      mockConsultarAuditoriaUseCase,
      mockClienteRepo,
      mockProyectoRepo,
      mockServicioRepo,
      mockInsumoRepo,
      mockEquipoRepo,
      mockPersonalRepo,
      mockStorageService,
      new AutorizarEvidenciaUseCase({
        buscar: async (id: string) =>
          id === '11111111-2222-4333-8444-555555555555' ? { estado: 'BORRADOR', participantes: ['u1'] } : null,
        buscarEvidencia: async () => null,
        marcarRecibida: async () => false,
      }),
      { ejecutar: jest.fn() } as unknown as ConfirmarEvidenciaUseCase,
      mockAuditoria as unknown as AuditoriaService,
    );
  });

  describe('Clientes Endpoints & Ciclo de Vida', () => {
    it('debe registrar un cliente a través del use case', async () => {
      const mockCliente = new Cliente({
        id: 'c-1',
        razonSocial: 'Kappa Renovacion',
        ruc: '20508565446',
        codigoCorto: 'KAPPA',
        direccionFiscal: 'Mollendo',
        giroNegocio: 'Energia',
        contactoNombre: 'Carlos',
        contactoCargo: 'Jefe',
        contactoTelefono: '958123456',
        contactoCorreo: 'carlos@kappa.pe',
      });
      mockClienteUseCase.execute.mockResolvedValue(mockCliente);

      const res = await controller.crearCliente({
        razonSocial: 'Kappa Renovacion',
        ruc: '20508565446',
        codigoCorto: 'KAPPA',
        direccionFiscal: 'Mollendo',
        giroNegocio: 'Energia',
        contactoNombre: 'Carlos',
        contactoCargo: 'Jefe',
        contactoTelefono: '958123456',
        contactoCorreo: 'carlos@kappa.pe',
      });

      expect(res.id).toBe('c-1');
      expect(res.ruc).toBe('20508565446');
      expect(res.estado).toBe('ACTIVO');
    });

    it('0.4: el listado de clientes expone la fecha de alta (createdAt) para ordenar por «Más recientes»', async () => {
      const cliente = new Cliente({
        id: 'c-9', razonSocial: 'Kappa', ruc: '20508565446', codigoCorto: 'KAPPA', direccionFiscal: 'x', giroNegocio: 'x',
        contactoNombre: 'x', contactoCargo: 'x', contactoTelefono: '958123456', contactoCorreo: 'a@b.pe',
        creadoEn: new Date('2026-12-20T15:00:00.000Z'),
      });
      mockClienteRepo.listarTodos.mockResolvedValue([cliente]);
      const res = await controller.listarClientes({ limit: 10, offset: 0 });
      expect(res.items[0].createdAt).toBe('2026-12-20T15:00:00.000Z');
    });

    it('debe listar clientes con paginación', async () => {
      mockClienteRepo.listarTodos.mockResolvedValue([]);
      const res = await controller.listarClientes({ limit: 10, offset: 0 });
      expect(res.total).toBe(0);
      expect(res.items).toEqual([]);
      expect(mockClienteRepo.listarTodos).toHaveBeenCalledTimes(1);
    });

    it('debe actualizar datos de un cliente existente', async () => {
      const clienteActualizado = new Cliente({
        id: 'c-1',
        razonSocial: 'Kappa Renovacion S.A.C.',
        ruc: '20508565446',
        codigoCorto: 'KAPPA',
        direccionFiscal: 'Nueva Direccion 123',
        giroNegocio: 'Energia',
        contactoNombre: 'Carlos',
        contactoCargo: 'Jefe',
        contactoTelefono: '958123456',
        contactoCorreo: 'carlos@kappa.pe',
      });
      mockActualizarClienteUseCase.execute.mockResolvedValue(clienteActualizado);

      const res = await controller.actualizarCliente('c-1', {
        razonSocial: 'Kappa Renovacion S.A.C.',
        direccionFiscal: 'Nueva Direccion 123',
      });

      expect(res.razonSocial).toBe('Kappa Renovacion S.A.C.');
      expect(res.direccionFiscal).toBe('Nueva Direccion 123');
    });

    it('debe desactivar un cliente', async () => {
      const clienteInactivo = new Cliente({
        id: 'c-1',
        razonSocial: 'Kappa Renovacion',
        ruc: '20508565446',
        codigoCorto: 'KAPPA',
        direccionFiscal: 'Mollendo',
        giroNegocio: 'Energia',
        contactoNombre: 'Carlos',
        contactoCargo: 'Jefe',
        contactoTelefono: '958123456',
        contactoCorreo: 'carlos@kappa.pe',
        estado: 'INACTIVO',
      });
      mockDesactivarClienteUseCase.execute.mockResolvedValue(clienteInactivo);

      const res = await controller.desactivarCliente('c-1');
      expect(res.estado).toBe('INACTIVO');
    });
  });

  describe('Proyectos / Sedes Endpoints', () => {
    it('debe registrar un proyecto y retornar los campos completos', async () => {
      const mockProyecto = new Proyecto({
        id: 'p-1',
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR',
        direccionSede: 'Carretera Costanera Km 12',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas',
        contactoCargo: 'Supervisor de Planta',
        contactoTelefono: '954987654',
        observaciones: 'EPP obligatorio',
      });
      mockProyectoUseCase.execute.mockResolvedValue(mockProyecto);

      const res = await controller.crearProyecto({
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR',
        direccionSede: 'Carretera Costanera Km 12',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas',
        contactoCargo: 'Supervisor de Planta',
        contactoTelefono: '954987654',
        observaciones: 'EPP obligatorio',
      });

      expect(res.id).toBe('p-1');
      expect(res.contactoCargo).toBe('Supervisor de Planta');
      expect(res.observaciones).toBe('EPP obligatorio');
    });

    it('debe obtener un proyecto por ID', async () => {
      const mockProyecto = new Proyecto({
        id: 'p-1',
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR',
        direccionSede: 'Carretera Costanera Km 12',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas',
        contactoCargo: 'Supervisor de Planta',
        contactoTelefono: '954987654',
      });
      mockProyectoRepo.buscarPorId.mockResolvedValue(mockProyecto);

      const res = await controller.obtenerProyecto('p-1', usuarioConCargo('ADMINISTRADOR'));
      expect(res.id).toBe('p-1');
      expect(res.nombre).toBe('PLANTA_SUR');
    });

    describe('visibilidad de montos por cargo (GAF-105)', () => {
      const proyectoConMonto = () =>
        new Proyecto({
          id: 'p-1',
          clienteId: 'c-1',
          nombre: 'PLANTA_SUR',
          direccionSede: 'Carretera Costanera Km 12',
          distrito: 'Mollendo',
          provincia: 'Islay',
          departamento: 'Arequipa',
          contactoNombre: 'Mario Vargas',
          contactoCargo: 'Supervisor de Planta',
          contactoTelefono: '954987654',
          montoPresupuestado: 25000,
          moneda: 'PEN',
        });

      it.each(['ADMINISTRADOR', 'SUPERVISOR'] as const)('%s ve el monto en obtenerProyecto y en el listado por cliente', async (cargo) => {
        mockProyectoRepo.buscarPorId.mockResolvedValue(proyectoConMonto());
        mockProyectoRepo.buscarPorClienteId.mockResolvedValue([proyectoConMonto()]);

        const uno = await controller.obtenerProyecto('p-1', usuarioConCargo(cargo));
        const lista = await controller.listarProyectosPorCliente('c-1', usuarioConCargo(cargo));

        expect(uno.montoPresupuestado).toBe(25000);
        expect(uno.moneda).toBe('PEN');
        expect(lista[0].montoPresupuestado).toBe(25000);
        expect(lista[0].moneda).toBe('PEN');
      });

      it('TECNICO_OPERADOR no recibe monto ni moneda en obtenerProyecto ni en el listado por cliente', async () => {
        mockProyectoRepo.buscarPorId.mockResolvedValue(proyectoConMonto());
        mockProyectoRepo.buscarPorClienteId.mockResolvedValue([proyectoConMonto()]);

        const uno = await controller.obtenerProyecto('p-1', usuarioConCargo('TECNICO_OPERADOR'));
        const lista = await controller.listarProyectosPorCliente('c-1', usuarioConCargo('TECNICO_OPERADOR'));

        for (const proyecto of [uno, lista[0]]) {
          expect(proyecto).not.toHaveProperty('montoPresupuestado');
          expect(proyecto).not.toHaveProperty('moneda');
          expect(proyecto.nombre).toBe('PLANTA_SUR');
        }
      });
    });

    it('debe actualizar un proyecto', async () => {
      const mockProyecto = new Proyecto({
        id: 'p-1',
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR_MOD',
        direccionSede: 'Carretera Costanera Km 14',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas Peña',
        contactoCargo: 'Jefe de Planta',
        contactoTelefono: '954999888',
      });
      mockActualizarProyectoUseCase.execute.mockResolvedValue(mockProyecto);

      const res = await controller.actualizarProyecto('p-1', {
        nombre: 'PLANTA_SUR_MOD',
      });
      expect(res.nombre).toBe('PLANTA_SUR_MOD');
    });

    it('debe registrar y retornar montoPresupuestado y moneda opcionales (GAF-105)', async () => {
      const mockProyecto = new Proyecto({
        id: 'p-1',
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR',
        direccionSede: 'Carretera Costanera Km 12',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas',
        contactoCargo: 'Supervisor de Planta',
        contactoTelefono: '954987654',
        montoPresupuestado: 25000,
        moneda: 'PEN',
      });
      mockProyectoUseCase.execute.mockResolvedValue(mockProyecto);

      const payload = {
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR',
        direccionSede: 'Carretera Costanera Km 12',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas',
        contactoCargo: 'Supervisor de Planta',
        contactoTelefono: '954987654',
        montoPresupuestado: 25000,
        moneda: 'PEN' as const,
      };
      const res = await controller.crearProyecto(payload);

      expect(mockProyectoUseCase.execute).toHaveBeenCalledWith(payload);
      expect(res.montoPresupuestado).toBe(25000);
      expect(res.moneda).toBe('PEN');
    });

    it('debe actualizar y limpiar montoPresupuestado y moneda en actualizarProyecto (GAF-105)', async () => {
      const proyectoConMonto = new Proyecto({
        id: 'p-1',
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR',
        direccionSede: 'Carretera Costanera Km 12',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas',
        contactoCargo: 'Supervisor de Planta',
        contactoTelefono: '954987654',
        montoPresupuestado: 30000,
        moneda: 'USD',
      });
      mockActualizarProyectoUseCase.execute.mockResolvedValueOnce(proyectoConMonto);

      const actualizado = await controller.actualizarProyecto('p-1', {
        montoPresupuestado: 30000,
        moneda: 'USD',
      });
      expect(mockActualizarProyectoUseCase.execute).toHaveBeenCalledWith({
        id: 'p-1',
        montoPresupuestado: 30000,
        moneda: 'USD',
      });
      expect(actualizado.montoPresupuestado).toBe(30000);
      expect(actualizado.moneda).toBe('USD');

      const proyectoSinMonto = new Proyecto({
        id: 'p-1',
        clienteId: 'c-1',
        nombre: 'PLANTA_SUR',
        direccionSede: 'Carretera Costanera Km 12',
        distrito: 'Mollendo',
        provincia: 'Islay',
        departamento: 'Arequipa',
        contactoNombre: 'Mario Vargas',
        contactoCargo: 'Supervisor de Planta',
        contactoTelefono: '954987654',
        montoPresupuestado: null,
        moneda: null,
      });
      mockActualizarProyectoUseCase.execute.mockResolvedValueOnce(proyectoSinMonto);

      const limpiado = await controller.actualizarProyecto('p-1', {
        montoPresupuestado: null,
        moneda: null,
      });
      expect(mockActualizarProyectoUseCase.execute).toHaveBeenCalledWith({
        id: 'p-1',
        montoPresupuestado: null,
        moneda: null,
      });
      expect(limpiado.montoPresupuestado).toBeNull();
      expect(limpiado.moneda).toBeNull();
    });
  });

  describe('Servicios Contratados Endpoints', () => {
    it('debe registrar un servicio contratado incluyendo insumos, equipos y dosis', async () => {
      const { ServicioContratado } = await import('../domain/servicio-contratado');
      const mockServicio = new ServicioContratado({
        id: 's-1',
        proyectoId: 'p-1',
        tipoServicio: 'DSF',
        frecuencia: 'MENSUAL',
        areaTotalM2: 5000,
        areaTratarM2: 3500,
        insumosAutorizados: ['i-1'],
        equiposAutorizados: ['e-1'],
        dosisReferencial: { 'i-1': '5 ml / Litro' },
        requiereCertificado: true,
        vigenciaDias: 30,
      });
      mockServicioUseCase.execute.mockResolvedValue(mockServicio);

      const res = await controller.crearServicioContratado({
        proyectoId: 'p-1',
        tipoServicio: 'DSF',
        frecuencia: 'MENSUAL',
        areaTotalM2: 5000,
        areaTratarM2: 3500,
        insumosAutorizados: ['i-1'],
        equiposAutorizados: ['e-1'],
        dosisReferencial: { 'i-1': '5 ml / Litro' },
        requiereCertificado: true,
        vigenciaDias: 30,
      });

      expect(res.id).toBe('s-1');
      expect(res.insumosAutorizados).toEqual(['i-1']);
      expect(res.equiposAutorizados).toEqual(['e-1']);
      expect(res.dosisReferencial).toEqual({ 'i-1': '5 ml / Litro' });
    });

    it('debe obtener un servicio contratado por ID con insumos, equipos y dosis', async () => {
      const { ServicioContratado } = await import('../domain/servicio-contratado');
      const mockServicio = new ServicioContratado({
        id: 's-1',
        proyectoId: 'p-1',
        tipoServicio: 'DRT',
        frecuencia: 'QUINCENAL',
        areaTotalM2: 1000,
        areaTratarM2: 500,
        insumosAutorizados: ['i-2'],
        equiposAutorizados: ['e-2'],
        dosisReferencial: { 'i-2': '1 bloque' },
      });
      mockServicioRepo.buscarPorId.mockResolvedValue(mockServicio);

      const res = await controller.obtenerServicioContratado('s-1', usuarioConCargo('ADMINISTRADOR'));
      expect(res.id).toBe('s-1');
      expect(res.tipoServicio).toBe('DRT');
      expect(res.insumosAutorizados).toEqual(['i-2']);
      expect(res.dosisReferencial).toEqual({ 'i-2': '1 bloque' });
      expect(res.estadoTrabajo).toBe('PROGRAMADO');
      expect(res.estadoVisible).toBe('PROGRAMADO');
      expect(res.fechaProgramada).toBeNull();
    });

    it('expone PENDIENTE como estado visible cuando el servicio programado ya venció (GAF-99)', async () => {
      const { ServicioContratado } = await import('../domain/servicio-contratado');
      const servicio = new ServicioContratado({
        id: 's-2',
        proyectoId: 'p-1',
        tipoServicio: 'DRT',
        frecuencia: 'QUINCENAL',
        areaTotalM2: 1000,
        areaTratarM2: 500,
        estadoTrabajo: 'PROGRAMADO',
        fechaProgramada: '2020-01-01',
      });
      mockCambiarEstadoTrabajoUseCase.execute.mockResolvedValue(servicio);
      const usuario = { id: 'u-1', usuario: 'ADMIN.GAFER', cargo: 'ADMINISTRADOR' } as any;

      const res = await controller.cambiarEstadoTrabajoServicio('s-2', { estado: 'PROGRAMADO' } as any, usuario);

      expect(res).toEqual(expect.objectContaining({ estadoTrabajo: 'PROGRAMADO', estadoVisible: 'PENDIENTE', fechaProgramada: '2020-01-01' }));
    });

    it('debe cambiar el estado de trabajo con el actor del token y devolver el servicio (GAF-99)', async () => {
      const { ServicioContratado } = await import('../domain/servicio-contratado');
      const servicio = new ServicioContratado({
        id: 's-1',
        proyectoId: 'p-1',
        tipoServicio: 'DRT',
        frecuencia: 'QUINCENAL',
        areaTotalM2: 1000,
        areaTratarM2: 500,
        estadoTrabajo: 'CANCELADO',
      });
      mockCambiarEstadoTrabajoUseCase.execute.mockResolvedValue(servicio);
      const usuario = { id: 'u-1', usuario: 'ADMIN.GAFER', cargo: 'ADMINISTRADOR' } as any;

      const res = await controller.cambiarEstadoTrabajoServicio('s-1', { estado: 'CANCELADO', motivo: 'Cliente suspendió' } as any, usuario);

      expect(mockCambiarEstadoTrabajoUseCase.execute).toHaveBeenCalledWith({
        id: 's-1',
        estado: 'CANCELADO',
        motivo: 'Cliente suspendió',
        actorId: 'u-1',
        actorUsuario: 'ADMIN.GAFER',
        actorRol: 'ADMINISTRADOR',
      });
      expect(res).toEqual(expect.objectContaining({ id: 's-1', estado: 'ACTIVO', estadoTrabajo: 'CANCELADO' }));
    });

    describe('visibilidad de montos por cargo (GAF-105)', () => {
      const servicioConMonto = () =>
        new ServicioContratado({
          id: 's-1',
          proyectoId: 'p-1',
          tipoServicio: 'DRT',
          frecuencia: 'QUINCENAL',
          areaTotalM2: 1000,
          areaTratarM2: 500,
          insumosAutorizados: ['i-2'],
          equiposAutorizados: ['e-2'],
          dosisReferencial: { 'i-2': '1 bloque' },
          monto: 1200.5,
          moneda: 'USD',
        });

      it.each(['ADMINISTRADOR', 'SUPERVISOR'] as const)('%s ve el monto en obtenerServicioContratado y en el listado por sede', async (cargo) => {
        mockServicioRepo.buscarPorId.mockResolvedValue(servicioConMonto());
        mockServicioRepo.buscarPorProyectoId.mockResolvedValue([servicioConMonto()]);

        const uno = await controller.obtenerServicioContratado('s-1', usuarioConCargo(cargo));
        const lista = await controller.listarServiciosPorProyecto('p-1', usuarioConCargo(cargo));

        expect(uno.monto).toBe(1200.5);
        expect(uno.moneda).toBe('USD');
        expect(lista[0].monto).toBe(1200.5);
        expect(lista[0].moneda).toBe('USD');
      });

      it('TECNICO_OPERADOR no recibe monto ni moneda en obtenerServicioContratado ni en el listado por sede', async () => {
        mockServicioRepo.buscarPorId.mockResolvedValue(servicioConMonto());
        mockServicioRepo.buscarPorProyectoId.mockResolvedValue([servicioConMonto()]);

        const uno = await controller.obtenerServicioContratado('s-1', usuarioConCargo('TECNICO_OPERADOR'));
        const lista = await controller.listarServiciosPorProyecto('p-1', usuarioConCargo('TECNICO_OPERADOR'));

        for (const servicio of [uno, lista[0]]) {
          expect(servicio).not.toHaveProperty('monto');
          expect(servicio).not.toHaveProperty('moneda');
          expect(servicio.tipoServicio).toBe('DRT');
        }
      });
    });

    it('debe registrar y retornar monto y moneda opcionales (GAF-105)', async () => {
      const { ServicioContratado } = await import('../domain/servicio-contratado');
      const mockServicio = new ServicioContratado({
        id: 's-1',
        proyectoId: 'p-1',
        tipoServicio: 'DSF',
        frecuencia: 'MENSUAL',
        areaTotalM2: 5000,
        areaTratarM2: 3500,
        monto: 1200.5,
        moneda: 'USD',
      });
      mockServicioUseCase.execute.mockResolvedValue(mockServicio);

      const payload = {
        proyectoId: 'p-1',
        tipoServicio: 'DSF' as const,
        frecuencia: 'MENSUAL' as const,
        areaTotalM2: 5000,
        areaTratarM2: 3500,
        monto: 1200.5,
        moneda: 'USD' as const,
      };
      const res = await controller.crearServicioContratado(payload);

      expect(mockServicioUseCase.execute).toHaveBeenCalledWith(payload);
      expect(res.monto).toBe(1200.5);
      expect(res.moneda).toBe('USD');
    });

    it('debe actualizar y limpiar monto y moneda en actualizarServicioContratado (GAF-105)', async () => {
      const { ServicioContratado } = await import('../domain/servicio-contratado');
      const servicioConMonto = new ServicioContratado({
        id: 's-1',
        proyectoId: 'p-1',
        tipoServicio: 'DSF',
        frecuencia: 'MENSUAL',
        areaTotalM2: 5000,
        areaTratarM2: 3500,
        monto: 1500,
        moneda: 'PEN',
      });
      mockActualizarServicioUseCase.execute.mockResolvedValueOnce(servicioConMonto);

      const actualizado = await controller.actualizarServicioContratado('s-1', {
        monto: 1500,
        moneda: 'PEN',
      });
      expect(mockActualizarServicioUseCase.execute).toHaveBeenCalledWith({
        id: 's-1',
        monto: 1500,
        moneda: 'PEN',
      });
      expect(actualizado.monto).toBe(1500);
      expect(actualizado.moneda).toBe('PEN');

      const servicioSinMonto = new ServicioContratado({
        id: 's-1',
        proyectoId: 'p-1',
        tipoServicio: 'DSF',
        frecuencia: 'MENSUAL',
        areaTotalM2: 5000,
        areaTratarM2: 3500,
        monto: null,
        moneda: null,
      });
      mockActualizarServicioUseCase.execute.mockResolvedValueOnce(servicioSinMonto);

      const limpiado = await controller.actualizarServicioContratado('s-1', {
        monto: null,
        moneda: null,
      });
      expect(mockActualizarServicioUseCase.execute).toHaveBeenCalledWith({
        id: 's-1',
        monto: null,
        moneda: null,
      });
      expect(limpiado.monto).toBeNull();
      expect(limpiado.moneda).toBeNull();
    });
  });

  describe('Insumos Endpoints', () => {
    it('debe registrar un insumo químico', async () => {
      const mockInsumo = new Insumo({
        id: 'ins-1',
        nombreComercial: 'Cipermetrina 25%',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-1425',
        concentracion: '25%',
        dosisEstandar: '5 ml/L',
        fichaTecnicaKey: 'fichas/ciper.pdf',
        hojaMsdsKey: 'msds/ciper.pdf',
        resolucionKey: 'resolucion/ciper.pdf',
      });
      mockInsumoUseCase.execute.mockResolvedValue(mockInsumo);

      const res = await controller.crearInsumo({
        nombreComercial: 'Cipermetrina 25%',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-1425',
        concentracion: '25%',
        dosisEstandar: '5 ml/L',
        fichaTecnicaKey: 'fichas/ciper.pdf',
        hojaMsdsKey: 'msds/ciper.pdf',
        resolucionKey: 'resolucion/ciper.pdf',
      });

      expect(res.id).toBe('ins-1');
      expect(res.registroDigesa).toBe('RD-1425');
    });

    it('0.4: el listado de insumos expone la fecha de alta (createdAt)', async () => {
      const insumo = new Insumo({
        id: 'ins-9', nombreComercial: 'Fipromax 5 SC', principioActivo: 'Fipronil', presentacion: 'LIQUIDO', unidadMedida: 'L',
        registroDigesa: 'RD-9', concentracion: '5%', dosisEstandar: '5 ml/L', fichaTecnicaKey: 'f.pdf', hojaMsdsKey: 'm.pdf',
        creadoEn: new Date('2026-12-21T10:00:00.000Z'),
      });
      mockInsumoRepo.listarTodos.mockResolvedValue([insumo]);
      const res = await controller.listarInsumos({ limit: 10, offset: 0 });
      expect(res.items[0].createdAt).toBe('2026-12-21T10:00:00.000Z');
    });

    it('debe listar insumos con paginación', async () => {
      mockInsumoRepo.listarTodos.mockResolvedValue([]);
      const res = await controller.listarInsumos({ limit: 10, offset: 0 });
      expect(res.items).toEqual([]);
      expect(mockInsumoRepo.listarTodos).toHaveBeenCalledTimes(1);
    });

    it('debe actualizar un insumo a través del use case', async () => {
      const insumoActualizado = new Insumo({
        id: 'ins-1',
        nombreComercial: 'Cipermetrina 50%',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-9999',
        concentracion: '50%',
        dosisEstandar: '2.5 ml/L',
        fichaTecnicaKey: 'fichas/ciper50.pdf',
        hojaMsdsKey: 'msds/ciper50.pdf',
        resolucionKey: 'resolucion/ciper50.pdf',
        estado: 'ACTIVO',
      });
      mockActualizarInsumoUseCase.execute.mockResolvedValue(insumoActualizado);

      const res = await controller.actualizarInsumo('ins-1', {
        nombreComercial: 'Cipermetrina 50%',
        concentracion: '50%',
      });

      expect(res.nombreComercial).toBe('Cipermetrina 50%');
      expect(mockActualizarInsumoUseCase.execute).toHaveBeenCalledWith({
        id: 'ins-1',
        nombreComercial: 'Cipermetrina 50%',
        concentracion: '50%',
      });
    });

    it('debe obtener un insumo por ID', async () => {
      const insumo = new Insumo({
        id: 'ins-1',
        nombreComercial: 'Cipermetrina 25%',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-1425',
        concentracion: '25%',
        dosisEstandar: '5 ml/L',
        fichaTecnicaKey: 'fichas/ciper.pdf',
        hojaMsdsKey: 'msds/ciper.pdf',
        resolucionKey: 'resolucion/ciper.pdf',
        estado: 'ACTIVO',
      });
      mockInsumoRepo.buscarPorId.mockResolvedValue(insumo);

      const res = await controller.obtenerInsumo('ins-1');
      expect(res.id).toBe('ins-1');
      expect(res.nombreComercial).toBe('Cipermetrina 25%');
    });

    it('debe desactivar un insumo', async () => {
      const insumoInactivo = new Insumo({
        id: 'ins-1',
        nombreComercial: 'Cipermetrina 25%',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-1425',
        concentracion: '25%',
        dosisEstandar: '5 ml/L',
        fichaTecnicaKey: 'fichas/ciper.pdf',
        hojaMsdsKey: 'msds/ciper.pdf',
        resolucionKey: 'resolucion/ciper.pdf',
        estado: 'INACTIVO',
      });
      mockDesactivarInsumoUseCase.execute.mockResolvedValue(insumoInactivo);

      const res = await controller.desactivarInsumo('ins-1');
      expect(res.estado).toBe('INACTIVO');
    });

    it('debe activar un insumo', async () => {
      const insumoActivo = new Insumo({
        id: 'ins-1',
        nombreComercial: 'Cipermetrina 25%',
        principioActivo: 'Cipermetrina',
        presentacion: 'LIQUIDO',
        unidadMedida: 'L',
        registroDigesa: 'RD-1425',
        concentracion: '25%',
        dosisEstandar: '5 ml/L',
        fichaTecnicaKey: 'fichas/ciper.pdf',
        hojaMsdsKey: 'msds/ciper.pdf',
        resolucionKey: 'resolucion/ciper.pdf',
        estado: 'ACTIVO',
      });
      mockActivarInsumoUseCase.execute.mockResolvedValue(insumoActivo);

      const res = await controller.activarInsumo('ins-1');
      expect(res.estado).toBe('ACTIVO');
    });
  });

  describe('Equipos Endpoints', () => {
    it('debe obtener un equipo por ID', async () => {
      const equipo = new Equipo({
        id: 'eq-1',
        codigoInterno: 'EQ-01',
        nombre: 'Nebulizador',
        tipo: 'NEBULIZACION',
        estadoOperativo: 'OPERATIVO',
      });
      mockEquipoRepo.buscarPorId.mockResolvedValue(equipo);

      const res = await controller.obtenerEquipo('eq-1');
      expect(res.id).toBe('eq-1');
      expect(res.codigoInterno).toBe('EQ-01');
    });

    it('debe actualizar datos de un equipo', async () => {
      const equipo = new Equipo({
        id: 'eq-1',
        codigoInterno: 'EQ-01-REV',
        nombre: 'Nebulizador Actualizado',
        tipo: 'NEBULIZACION',
        estadoOperativo: 'OPERATIVO',
      });
      mockActualizarEquipoUseCase.execute.mockResolvedValue(equipo);

      const res = await controller.actualizarEquipo('eq-1', {
        nombre: 'Nebulizador Actualizado',
      });
      expect(res.nombre).toBe('Nebulizador Actualizado');
    });

    it('debe cambiar estado operativo de un equipo', async () => {
      const equipo = new Equipo({
        id: 'eq-1',
        codigoInterno: 'EQ-01',
        nombre: 'Nebulizador',
        tipo: 'NEBULIZACION',
        estadoOperativo: 'MANTENIMIENTO',
      });
      mockActualizarEstadoEquipoUseCase.execute.mockResolvedValue(equipo);

      const res = await controller.cambiarEstadoEquipo('eq-1', {
        estadoOperativo: 'MANTENIMIENTO',
      });

      expect(res.estadoOperativo).toBe('MANTENIMIENTO');
    });
  });

  describe('Personal Endpoints', () => {
    it('debe registrar un personal', async () => {
      const personal = new Personal({
        id: 'p-1',
        dni: '45892312',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        usuario: 'JPEREZ',
      });
      mockPersonalUseCase.execute.mockResolvedValue(personal);

      const res = await controller.crearPersonal({
        dni: '45892312',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        usuario: 'JPEREZ',
      });
      expect(res.id).toBe('p-1');
      expect(res.dni).toBe('45892312');
    });

    it('0.4: el listado de personal expone la fecha de alta (createdAt); sin ella, null', async () => {
      const nueva = new Personal({
        id: 'p-9', dni: '45892399', nombres: 'Ana Lucía', apellidos: 'Ramos Torres', cargo: 'TECNICO_OPERADOR', telefono: '958123456',
        creadoEn: new Date('2026-12-22T09:30:00.000Z'),
      });
      const antigua = new Personal({ id: 'p-8', dni: '45892398', nombres: 'Luis', apellidos: 'Alva', cargo: 'SUPERVISOR', telefono: '958123456' });
      mockPersonalRepo.listarTodos.mockResolvedValue([antigua, nueva]);
      const res = await controller.listarPersonal({ limit: 10, offset: 0 });
      expect(res.items.map((p) => p.createdAt)).toEqual([null, '2026-12-22T09:30:00.000Z']);
    });

    it('debe obtener un personal por ID', async () => {
      const personal = new Personal({
        id: 'p-1',
        dni: '45892312',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
      });
      mockPersonalRepo.buscarPorId.mockResolvedValue(personal);

      const res = await controller.obtenerPersonal('p-1');
      expect(res.id).toBe('p-1');
      expect(res.nombres).toBe('Juan');
    });

    it('debe actualizar datos de un personal', async () => {
      const personal = new Personal({
        id: 'p-1',
        dni: '45892312',
        nombres: 'Juan Carlos',
        apellidos: 'Perez',
        cargo: 'SUPERVISOR',
        telefono: '958999888',
      });
      mockActualizarPersonalUseCase.execute.mockResolvedValue(personal);

      const res = await controller.actualizarPersonal('p-1', {
        nombres: 'Juan Carlos',
        cargo: 'SUPERVISOR',
      });
      expect(res.nombres).toBe('Juan Carlos');
      expect(res.cargo).toBe('SUPERVISOR');
    });

    it('debe desactivar y activar personal', async () => {
      const personalInactivo = new Personal({
        id: 'p-1',
        dni: '45892312',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        estado: 'INACTIVO',
      });
      mockDesactivarPersonalUseCase.execute.mockResolvedValue(personalInactivo);

      const desactRes = await controller.desactivarPersonal('p-1');
      expect(desactRes.estado).toBe('INACTIVO');

      const personalActivo = new Personal({
        id: 'p-1',
        dni: '45892312',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        estado: 'ACTIVO',
      });
      mockActivarPersonalUseCase.execute.mockResolvedValue(personalActivo);

      const actRes = await controller.activarPersonal('p-1');
      expect(actRes.estado).toBe('ACTIVO');
    });

    it('debe asignar clave a colaborador desde endpoint del controlador', async () => {
      const personalConUsuario = new Personal({
        id: 'p-1',
        dni: '45892312',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        telefono: '958123456',
        usuario: 'JPEREZ',
        estado: 'ACTIVO',
      });
      mockPersonalRepo.buscarPorId.mockResolvedValue(personalConUsuario);
      mockAsignarClavePersonalUseCase.execute.mockResolvedValue(null);

      const res = await controller.asignarClavePersonal(
        'p-1',
        { clave: 'Gafer2026!Segura' },
        { id: 'admin-1', usuario: 'ADMIN', cargo: 'ADMINISTRADOR', tokenVersion: 1 },
      );

      expect(mockAsignarClavePersonalUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          personalId: 'p-1',
          clave: 'Gafer2026!Segura',
          actorUsuario: 'ADMIN',
          actorRol: 'ADMINISTRADOR',
        }),
      );
      expect(res.usuario).toBe('JPEREZ');
      expect(res.mensaje).toBe('Contraseña actualizada correctamente');
      expect(res).not.toHaveProperty('token');
    });
  });


  describe('Storage Endpoints', () => {
    it('debe generar presigned upload URL', async () => {
      const res = await controller.generarUploadUrl({
        key: 'fichas/cipermetrina.pdf',
        contentType: 'application/pdf',
      });

      expect(res.uploadUrl).toBe('https://s3.gafer.pe/upload?signed=1');
      expect(res.bucket).toBe('gafer-test-bucket');
    });

    describe('subida de evidencias por el técnico', () => {
      const tecnico = { id: 'u1', dni: '1', usuario: 'T', cargo: 'TECNICO_OPERADOR', nombreCompleto: 'T', exp: 0 } as TokenPayload;
      const admin = { ...tecnico, cargo: 'ADMINISTRADOR' } as TokenPayload;
      const claveValida = 'inspections/INS_11111111-2222-4333-8444-555555555555/photos/PH_abc-123.jpg';

      it('permite al técnico subir una foto o firma con la clave de la inspección abierta donde participa', async () => {
        const res = await controller.generarUploadUrl({ key: claveValida, contentType: 'image/jpeg' }, tecnico);
        expect(res.key).toBe(claveValida);
      });

      it.each([
        'fichas/cipermetrina.pdf',
        'inspections/INS_11111111-2222-4333-8444-555555555555/../../fichas/x.jpg',
        'inspections/INS_11111111-2222-4333-8444-555555555555/photos/x.pdf',
        'inspections/INS_no-es-uuid/photos/PH_1.jpg',
        'inspections/INS_99999999-2222-4333-8444-555555555555/photos/PH_1.jpg',
      ])('niega al técnico la clave %s', async (key) => {
        await expect(controller.generarUploadUrl({ key }, tecnico)).rejects.toThrow(ForbiddenException);
      });

      it('el administrador conserva la clave libre', async () => {
        const res = await controller.generarUploadUrl({ key: 'fichas/cipermetrina.pdf' }, admin);
        expect(res.key).toBe('fichas/cipermetrina.pdf');
      });
    });

    it('debe generar presigned download URL', async () => {
      const res = await controller.generarDownloadUrl({
        key: 'fichas/cipermetrina.pdf',
      });

      expect(res.downloadUrl).toBe('https://s3.gafer.pe/download?signed=1');
    });

    it('niega al técnico la descarga de claves que no son evidencias de sus inspecciones', async () => {
      const tecnico = { id: 'u1', dni: '1', usuario: 'T', cargo: 'TECNICO_OPERADOR', nombreCompleto: 'T', exp: 0 } as TokenPayload;
      await expect(controller.generarDownloadUrl({ key: 'documentos/x/INF-001.pdf' }, tecnico)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('Catálogos de Texto, Configuración y Auditoría Endpoints (GAF-23)', () => {
    // El actor sale siempre de la sesión validada (token); ningún encabezado puede suplantarlo.
    const usuarioSesion = (cargo: CargoPersonal): TokenPayload => ({
      id: 'u-sesion',
      dni: '12345678',
      usuario: 'R.PRUEBA',
      cargo,
      nombreCompleto: 'Rosa Prueba',
      exp: 0,
    });

    it('debe listar catálogos de texto invocando el use case con el rol resuelto', async () => {
      mockListarCatalogosTextoUseCase.execute.mockResolvedValue([
        { id: 'hallazgos', titulo: 'Hallazgos frecuentes', items: ['Item 1'], soloAdministrador: false },
      ]);

      const usuario = usuarioSesion('SUPERVISOR');
      const res = await controller.listarCatalogosTexto(usuario);

      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('hallazgos');
      expect(mockListarCatalogosTextoUseCase.execute).toHaveBeenCalledWith('SUPERVISOR', { todos: false });
    });

    it('con ?todos=true pide también los catálogos del formulario de campo', async () => {
      mockListarCatalogosTextoUseCase.execute.mockResolvedValue([]);
      await controller.listarCatalogosTexto(usuarioSesion('TECNICO_OPERADOR'), 'true');
      expect(mockListarCatalogosTextoUseCase.execute).toHaveBeenCalledWith('TECNICO_OPERADOR', { todos: true });
    });

    it('debe obtener un catálogo de texto por ID', async () => {
      mockObtenerCatalogoTextoUseCase.execute.mockResolvedValue({
        id: 'giros',
        titulo: 'Giros de negocio',
        items: ['Minería', 'Agroindustria'],
        soloAdministrador: false,
      });

      const usuario = usuarioSesion('TECNICO_OPERADOR');
      const res = await controller.obtenerCatalogoTexto('giros', usuario);

      expect(res.id).toBe('giros');
      expect(res.items).toHaveLength(2);
      expect(mockObtenerCatalogoTextoUseCase.execute).toHaveBeenCalledWith('giros', 'TECNICO_OPERADOR');
    });

    it('debe actualizar catálogo de texto', async () => {
      mockActualizarCatalogoTextoUseCase.execute.mockResolvedValue({
        id: 'hallazgos',
        titulo: 'Hallazgos frecuentes',
        items: ['Nuevo item'],
        soloAdministrador: false,
      });

      const usuario = usuarioSesion('ADMINISTRADOR');
      const res = await controller.actualizarCatalogoTexto('hallazgos', { items: ['Nuevo item'] } as any, usuario);

      expect(res.items).toEqual(['Nuevo item']);
      expect(mockActualizarCatalogoTextoUseCase.execute).toHaveBeenCalledWith({
        id: 'hallazgos',
        items: ['Nuevo item'],
        actorId: 'u-sesion',
        actorUsuario: 'R.PRUEBA',
        actorRol: 'ADMINISTRADOR',
      });
    });

    it('debe agregar un item a un catálogo de texto', async () => {
      mockAgregarItemCatalogoTextoUseCase.execute.mockResolvedValue({
        id: 'hallazgos',
        titulo: 'Hallazgos frecuentes',
        items: ['Item 1', 'Item 2'],
        soloAdministrador: false,
      });

      const usuario = usuarioSesion('ADMINISTRADOR');
      const res = await controller.agregarItemCatalogoTexto('hallazgos', { item: 'Item 2' } as any, usuario);

      expect(res.items).toHaveLength(2);
      expect(mockAgregarItemCatalogoTextoUseCase.execute).toHaveBeenCalledWith({
        id: 'hallazgos',
        item: 'Item 2',
        actorId: 'u-sesion',
        actorUsuario: 'R.PRUEBA',
        actorRol: 'ADMINISTRADOR',
      });
    });

    it('debe obtener y actualizar configuración del sistema', async () => {
      mockObtenerConfiguracionUseCase.execute.mockResolvedValue({
        id: 'global',
        directorNombre: 'Ing. Director Demo',
        directorCip: '84512',
        directorFirma: null,
        resolucionSanitaria: '0023-2024-DESA/MINSA',
        parametros: {},
        actualizadoPor: 'ADMIN',
        updatedAt: new Date('2026-10-04T00:00:00.000Z'),
      });

      const getRes = await controller.obtenerConfiguracion();
      expect(getRes.director?.nombre).toBe('Ing. Director Demo');
      expect(getRes.resolucionSanitaria).toBe('0023-2024-DESA/MINSA');

      mockActualizarConfiguracionUseCase.execute.mockResolvedValue({
        id: 'global',
        directorNombre: 'Ing. Director Demo',
        directorCip: '84512',
        directorFirma: 'data:image/png;base64,abc',
        resolucionSanitaria: '0023-2024-DESA/MINSA',
        parametros: {},
        actualizadoPor: 'ADMIN',
        updatedAt: new Date('2026-10-04T01:00:00.000Z'),
      });

      const usuario = usuarioSesion('ADMINISTRADOR');
      const patchRes = await controller.actualizarConfiguracion(
        { director: { nombre: 'Ing. Director Demo', cip: '84512', firma: 'data:image/png;base64,abc' } } as any,
        usuario,
      );
      expect(patchRes.director?.firma).toBe('data:image/png;base64,abc');
    });

    describe('PDF de la resolución sanitaria', () => {
      const clave = 'empresa/resolucion-sanitaria/11111111-1111-4111-8111-111111111111.pdf';
      const admin = usuarioConCargo('ADMINISTRADOR');
      const parametros = { empresa: { resolucionSanitariaKey: clave } };

      it('solo firma la subida de la licencia con el tipo application/pdf', async () => {
        await expect(controller.generarUploadUrl({ key: clave, contentType: 'image/png' }, admin)).rejects.toThrow('debe ser un archivo PDF');
        expect(mockStorageService.generarPresignedUploadUrl).not.toHaveBeenCalled();

        await expect(controller.generarUploadUrl({ key: clave, contentType: 'application/pdf' }, admin)).resolves.toMatchObject({ key: clave, uploadUrl: expect.any(String) });
        expect(mockStorageService.generarPresignedUploadUrl).toHaveBeenCalledWith(clave, 'application/pdf');
      });

      it.each([
        { archivo: null, error: 'antes de guardar' },
        { archivo: { tamanoBytes: 12, inicio: Buffer.from('PNG!!') }, error: 'debe ser un archivo PDF' },
        { archivo: { tamanoBytes: TAMANO_MAXIMO_PDF_MANTENIMIENTO + 1, inicio: Buffer.from('%PDF-') }, error: 'no puede superar 10 MB' },
      ])('rechaza una licencia que no se puede asociar ($error)', async ({ archivo, error }) => {
        mockStorageService.leerInicio.mockResolvedValue(archivo);
        await expect(controller.actualizarConfiguracion({ parametros }, admin)).rejects.toThrow(error);
        expect(mockActualizarConfiguracionUseCase.execute).not.toHaveBeenCalled();
      });

      it('comprueba el archivo antes de guardar la clave y permite quitarla sin consultar el almacenamiento', async () => {
        const config = new ConfiguracionSistema();
        mockStorageService.leerInicio.mockResolvedValue({ tamanoBytes: TAMANO_MAXIMO_PDF_MANTENIMIENTO, inicio: Buffer.from('%PDF-') });
        mockActualizarConfiguracionUseCase.execute.mockResolvedValue(config);

        await controller.actualizarConfiguracion({ parametros }, admin);
        await controller.actualizarConfiguracion({ parametros: { empresa: { resolucionSanitariaKey: null } } }, admin);

        expect(mockStorageService.leerInicio).toHaveBeenCalledTimes(1);
        expect(mockStorageService.leerInicio).toHaveBeenCalledWith(clave, 5);
        expect(mockActualizarConfiguracionUseCase.execute).toHaveBeenNthCalledWith(1, expect.objectContaining({ parametros }));
        expect(mockActualizarConfiguracionUseCase.execute).toHaveBeenNthCalledWith(2, expect.objectContaining({
          parametros: { empresa: { resolucionSanitariaKey: null } },
        }));
      });
    });

    it('debe consultar la bitácora de auditoría', async () => {
      mockConsultarAuditoriaUseCase.execute.mockResolvedValue({
        items: [
          {
            id: 'evt-1',
            actorId: null,
            actorUsuario: 'ADMIN',
            actorRol: 'ADMINISTRADOR',
            modulo: 'MANTENIMIENTO',
            accion: 'ACTUALIZAR_CATALOGO_TEXTO',
            entidad: 'catalogo_texto',
            entidadId: 'hallazgos',
            payloadAnterior: null,
            payloadNuevo: { items: [] },
            detalles: {},
            createdAt: '2026-10-04T00:00:00.000Z',
          },
        ],
        total: 1,
      });

      const usuario = usuarioSesion('ADMINISTRADOR');
      const res = await controller.consultarAuditoria({ limit: 10, offset: 0 } as any, usuario);

      expect(res.total).toBe(1);
      expect(res.limit).toBe(10);
      expect(res.offset).toBe(0);
      expect(res.items).toHaveLength(1);
      expect(mockConsultarAuditoriaUseCase.execute).toHaveBeenCalledWith({
        filtros: { limit: 10, offset: 0 },
        actorRol: 'ADMINISTRADOR',
      });
    });
  });

  describe('Auditoría de altas y cambios con valor anterior y nuevo (GAF-75)', () => {
    const admin = usuarioConCargo('ADMINISTRADOR');
    const datosCliente = {
      razonSocial: 'Kappa Renovacion',
      ruc: '20508565446',
      codigoCorto: 'KAPPA',
      direccionFiscal: 'Mollendo',
      giroNegocio: 'Energia',
      contactoNombre: 'Carlos',
      contactoCargo: 'Jefe',
      contactoTelefono: '958123456',
      contactoCorreo: 'carlos@kappa.pe',
    };
    const actor = { actorId: 'u-1', actorUsuario: 'USUARIO', actorRol: 'ADMINISTRADOR', modulo: 'MANTENIMIENTO' };

    it('crear un cliente deja CREAR_CLIENTE sin valor anterior y con el cliente creado', async () => {
      mockClienteUseCase.execute.mockResolvedValue(new Cliente({ id: 'c-1', ...datosCliente }));

      await controller.crearCliente(datosCliente, admin);

      expect(mockAuditoria.registrarEvento).toHaveBeenCalledWith({
        ...actor,
        accion: 'CREAR_CLIENTE',
        entidad: 'cliente',
        entidadId: 'c-1',
        payloadAnterior: null,
        payloadNuevo: expect.objectContaining({ id: 'c-1', razonSocial: 'Kappa Renovacion', estado: 'ACTIVO' }),
      });
    });

    it('editar un cliente guarda una copia del valor anterior antes de que el caso de uso lo cambie', async () => {
      // El repositorio y el caso de uso comparten el mismo objeto, como en el repositorio en memoria.
      const cliente = new Cliente({ id: 'c-1', ...datosCliente });
      mockClienteRepo.buscarPorId.mockResolvedValue(cliente);
      mockActualizarClienteUseCase.execute.mockImplementation(async () => {
        cliente.actualizarDatos({ razonSocial: 'Kappa S.A.' });
        return cliente;
      });

      await controller.actualizarCliente('c-1', { razonSocial: 'Kappa S.A.' }, admin);

      const evento = mockAuditoria.registrarEvento.mock.calls[0][0];
      expect(evento).toEqual(expect.objectContaining({ ...actor, accion: 'ACTUALIZAR_CLIENTE', entidad: 'cliente', entidadId: 'c-1' }));
      expect(evento.payloadAnterior.razonSocial).toBe('Kappa Renovacion');
      expect(evento.payloadNuevo.razonSocial).toBe('Kappa S.A.');
    });

    it('desactivar y activar dejan el estado anterior y el nuevo', async () => {
      const cliente = new Cliente({ id: 'c-1', ...datosCliente });
      mockClienteRepo.buscarPorId.mockResolvedValue(cliente);
      mockDesactivarClienteUseCase.execute.mockImplementation(async () => {
        cliente.desactivar();
        return cliente;
      });

      await controller.desactivarCliente('c-1', admin);

      const evento = mockAuditoria.registrarEvento.mock.calls[0][0];
      expect(evento.accion).toBe('DESACTIVAR_CLIENTE');
      expect([evento.payloadAnterior.estado, evento.payloadNuevo.estado]).toEqual(['ACTIVO', 'INACTIVO']);
    });

    it('cambiar el estado operativo de un equipo deja CAMBIAR_ESTADO_EQUIPO', async () => {
      const equipo = new Equipo({ id: 'eq-1', codigoInterno: 'EQ-01', nombre: 'Nebulizador', tipo: 'NEBULIZACION', estadoOperativo: 'OPERATIVO' });
      mockEquipoRepo.buscarPorId.mockResolvedValue(equipo);
      mockActualizarEstadoEquipoUseCase.execute.mockResolvedValue(
        new Equipo({ id: 'eq-1', codigoInterno: 'EQ-01', nombre: 'Nebulizador', tipo: 'NEBULIZACION', estadoOperativo: 'MANTENIMIENTO' }),
      );

      await controller.cambiarEstadoEquipo('eq-1', { estadoOperativo: 'MANTENIMIENTO' }, admin);

      const evento = mockAuditoria.registrarEvento.mock.calls[0][0];
      expect(evento).toEqual(expect.objectContaining({ accion: 'CAMBIAR_ESTADO_EQUIPO', entidad: 'equipo', entidadId: 'eq-1' }));
      expect([evento.payloadAnterior.estadoOperativo, evento.payloadNuevo.estadoOperativo]).toEqual(['OPERATIVO', 'MANTENIMIENTO']);
    });

    it('editar personal registra ACTUALIZAR_PERSONAL en la transacción', async () => {
      const datos = { id: 'p-1', dni: '45892312', nombres: 'Juan', apellidos: 'Perez', cargo: 'TECNICO_OPERADOR' as const, telefono: '958123456' };
      mockPersonalRepo.buscarPorId.mockResolvedValue(new Personal(datos));
      const trx = {};
      mockActualizarPersonalUseCase.execute.mockImplementation(async (_command, auditar) => {
        const nuevo = new Personal({ ...datos, cargo: 'SUPERVISOR' });
        await auditar(nuevo, trx);
        return nuevo;
      });

      await controller.actualizarPersonal('p-1', { cargo: 'SUPERVISOR' }, admin);

      const [evento, transaccion] = mockAuditoria.registrarEvento.mock.calls[0];
      expect(evento).toEqual(expect.objectContaining({ accion: 'ACTUALIZAR_PERSONAL', entidad: 'personal', entidadId: 'p-1' }));
      expect([evento.payloadAnterior.cargo, evento.payloadNuevo.cargo]).toEqual(['TECNICO_OPERADOR', 'SUPERVISOR']);
      expect(transaccion).toBe(trx);
    });

    it('reactivar personal propaga el fallo de auditoría dentro de la transacción', async () => {
      const personal = new Personal({
        id: 'p-1', dni: '45892312', nombres: 'Juan', apellidos: 'Perez', cargo: 'SUPERVISOR', telefono: '958123456',
      });
      const trx = {};
      mockActivarPersonalUseCase.execute.mockImplementation(async (_id, auditar) => {
        await auditar(personal, trx);
        return personal;
      });
      mockAuditoria.registrarEvento.mockRejectedValueOnce(new Error('Falló la auditoría'));

      await expect(controller.activarPersonal('p-1', admin)).rejects.toThrow('Falló la auditoría');
      expect(mockAuditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'ACTIVAR_PERSONAL', detalles: { intentosLoginReiniciados: true } }),
        trx,
      );
    });

    it('si el caso de uso falla no se audita nada', async () => {
      mockActualizarClienteUseCase.execute.mockRejectedValue(new Error('no existe'));

      await expect(controller.actualizarCliente('c-9', { razonSocial: 'X' }, admin)).rejects.toThrow('no existe');
      expect(mockAuditoria.registrarEvento).not.toHaveBeenCalled();
    });
  });
});
