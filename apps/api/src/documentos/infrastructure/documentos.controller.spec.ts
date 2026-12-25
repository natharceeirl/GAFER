import { DocumentosController } from './documentos.controller';
import { CrearDocumentoUseCase } from '../application/crear-documento.usecase';
import { TransicionarDocumentoUseCase } from '../application/transicionar-documento.usecase';
import { ListarDocumentosUseCase } from '../application/listar-documentos.usecase';
import { ObtenerDocumentoUseCase } from '../application/obtener-documento.usecase';
import { SolicitarPdfDocumentoUseCase } from '../application/solicitar-pdf-documento.usecase';
import { ObtenerPdfDocumentoUseCase, PdfIntegridadException } from '../application/obtener-pdf-documento.usecase';
import { ReabrirDocumentoUseCase } from '../application/reabrir-documento.usecase';
import { ObtenerPdfVersionDocumentoUseCase } from '../application/obtener-pdf-version-documento.usecase';
import { Documento } from '../domain/documento';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';

const USUARIO = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', cargo: 'SUPERVISOR' } as TokenPayload;
const ACTOR = { id: USUARIO.id, usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const CLIENTE = '22222222-2222-4222-8222-222222222222';

describe('DocumentosController', () => {
  let controller: DocumentosController;
  let mockCrear: jest.Mocked<CrearDocumentoUseCase>;
  let mockTransicionar: jest.Mocked<TransicionarDocumentoUseCase>;
  let mockListar: jest.Mocked<ListarDocumentosUseCase>;
  let mockObtener: jest.Mocked<ObtenerDocumentoUseCase>;
  let mockSolicitarPdf: jest.Mocked<SolicitarPdfDocumentoUseCase>;
  let mockObtenerPdf: jest.Mocked<ObtenerPdfDocumentoUseCase>;
  let mockReabrir: jest.Mocked<ReabrirDocumentoUseCase>;
  let mockObtenerPdfVersion: jest.Mocked<ObtenerPdfVersionDocumentoUseCase>;
  let auditoria: jest.Mocked<Pick<AuditoriaService, 'registrarEvento'>>;

  beforeEach(() => {
    mockCrear = { ejecutar: jest.fn() } as any;
    mockTransicionar = { ejecutar: jest.fn(), ejecutarConAnterior: jest.fn() } as any;
    mockListar = { ejecutar: jest.fn() } as any;
    mockObtener = { ejecutar: jest.fn() } as any;
    mockSolicitarPdf = { ejecutar: jest.fn() } as any;
    mockObtenerPdf = { ejecutar: jest.fn() } as any;
    mockReabrir = { ejecutar: jest.fn() } as any;
    mockObtenerPdfVersion = { ejecutar: jest.fn() } as any;
    auditoria = { registrarEvento: jest.fn().mockResolvedValue(null) } as any;

    controller = new DocumentosController(
      mockCrear,
      mockTransicionar,
      mockListar,
      mockObtener,
      auditoria as any,
      mockSolicitarPdf,
      mockObtenerPdf,
      mockReabrir,
      mockObtenerPdfVersion,
    );
  });

  describe('crear (POST /documentos)', () => {
    it('crea el documento con el actor de la sesión y lo audita', async () => {
      const doc = new Documento('doc-1', CLIENTE, 101, { tipo: 'INFORME', codigo: 'INFORME-KAL-101-2026' });
      mockCrear.ejecutar.mockResolvedValue(doc);

      const res = await controller.crear({ clienteId: CLIENTE, tipo: 'INFORME' }, USUARIO);

      expect(res).toEqual({
        id: 'doc-1',
        codigo: 'INFORME-KAL-101-2026',
        tipo: 'INFORME',
        numeroCorrelativo: 101,
        estado: 'BORRADOR',
      });
      expect(mockCrear.ejecutar).toHaveBeenCalledWith(CLIENTE, 'INFORME', ACTOR, null, null);
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({ modulo: 'DOCUMENTOS', accion: 'CREAR', entidad: 'documento', entidadId: 'doc-1', actorUsuario: 'SUP.UNO' }),
      );
    });

    it('pasa la sede cuando viene en el cuerpo', async () => {
      mockCrear.ejecutar.mockResolvedValue(new Documento('doc-2', CLIENTE, 1, { tipo: 'REPORTE' }));
      const proyectoId = '33333333-3333-4333-8333-333333333333';
      await controller.crear({ clienteId: CLIENTE, tipo: 'REPORTE', proyectoId }, USUARIO);
      expect(mockCrear.ejecutar).toHaveBeenCalledWith(CLIENTE, 'REPORTE', ACTOR, proyectoId, null);
    });

    it('pasa la inspección cuando el documento se crea para una inspección cerrada', async () => {
      mockCrear.ejecutar.mockResolvedValue(new Documento('doc-3', CLIENTE, 1, { tipo: 'INFORME' }));
      const inspeccionId = '44444444-4444-4444-8444-444444444444';
      await controller.crear({ clienteId: CLIENTE, tipo: 'INFORME', inspeccionId }, USUARIO);
      expect(mockCrear.ejecutar).toHaveBeenCalledWith(CLIENTE, 'INFORME', ACTOR, null, inspeccionId);
    });
  });

  describe('transicionar (POST /documentos/:id/transicion)', () => {
    it('transiciona con el actor y el motivo, y lo audita con el estado anterior y el nuevo (GAF-75)', async () => {
      const doc = new Documento('doc-1', CLIENTE, null);
      doc.transicionarA('CERRADO');
      mockTransicionar.ejecutarConAnterior.mockResolvedValue({ documento: doc, estadoAnterior: 'BORRADOR' });

      const res = await controller.transicionar('doc-1', { nuevoEstado: 'CERRADO', motivo: 'Listo' }, USUARIO);

      expect(res).toEqual({ id: 'doc-1', estado: 'CERRADO', codigo: null, numeroCorrelativo: null });
      expect(mockTransicionar.ejecutarConAnterior).toHaveBeenCalledWith('doc-1', 'CERRADO', ACTOR, 'Listo');
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({
          modulo: 'DOCUMENTOS',
          accion: 'TRANSICION',
          payloadAnterior: { estado: 'BORRADOR' },
          payloadNuevo: { estado: 'CERRADO' },
        }),
      );
    });

    it('al aprobar responde y audita el número correlativo asignado (spec §2)', async () => {
      const doc = new Documento('doc-1', CLIENTE, null, { estado: 'ENVIADO_A_REVISION' });
      doc.asignarNumero(14, 'INFORME-KAL-014-2026');
      doc.transicionarA('APROBADO');
      mockTransicionar.ejecutarConAnterior.mockResolvedValue({ documento: doc, estadoAnterior: 'ENVIADO_A_REVISION' });

      const res = await controller.transicionar('doc-1', { nuevoEstado: 'APROBADO' }, USUARIO);

      expect(res).toEqual({ id: 'doc-1', estado: 'APROBADO', codigo: 'INFORME-KAL-014-2026', numeroCorrelativo: 14 });
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'TRANSICION',
          payloadAnterior: { estado: 'ENVIADO_A_REVISION' },
          payloadNuevo: { estado: 'APROBADO', codigo: 'INFORME-KAL-014-2026', numeroCorrelativo: 14 },
        }),
      );
    });
  });

  describe('consultas', () => {
    it('listar entrega el filtro al caso de uso', async () => {
      mockListar.ejecutar.mockResolvedValue([]);
      await expect(controller.listar({ estado: 'ENVIADO_A_REVISION' })).resolves.toEqual([]);
      expect(mockListar.ejecutar).toHaveBeenCalledWith({ estado: 'ENVIADO_A_REVISION' });
    });

    it('obtener entrega el detalle con su historial', async () => {
      const detalle = { id: 'doc-1', transiciones: [] } as any;
      mockObtener.ejecutar.mockResolvedValue(detalle);
      await expect(controller.obtener('doc-1')).resolves.toBe(detalle);
    });
  });

  describe('PDF', () => {
    it('POST :id/pdf encola, audita y responde PENDIENTE', async () => {
      mockSolicitarPdf.ejecutar.mockResolvedValue(undefined);
      const res = await controller.generarPdf('doc-1', USUARIO);
      expect(res).toEqual({ id: 'doc-1', pdfEstado: 'PENDIENTE' });
      expect(mockSolicitarPdf.ejecutar).toHaveBeenCalledWith('doc-1');
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({ modulo: 'DOCUMENTOS', accion: 'GENERAR_PDF', entidadId: 'doc-1', actorUsuario: 'SUP.UNO' }),
      );
    });

    it('POST :id/pdf no audita si no se pudo encolar', async () => {
      mockSolicitarPdf.ejecutar.mockRejectedValue(new Error('cola caída'));
      await expect(controller.generarPdf('doc-1', USUARIO)).rejects.toThrow('cola caída');
      expect(auditoria.registrarEvento).not.toHaveBeenCalled();
    });

    const SHA = 'a'.repeat(64);
    const descargable = { contenido: Buffer.from('%PDF-x'), nombreArchivo: 'INFORME-KAL-001-2026.pdf', codigo: 'INFORME-KAL-001-2026', sha256: SHA };

    it('GET :id/pdf entrega el archivo con sus cabeceras', async () => {
      mockObtenerPdf.ejecutar.mockResolvedValue(descargable);
      const end = jest.fn();
      const set = jest.fn().mockReturnValue({ end });
      const res = { status: jest.fn().mockReturnValue({ set }) } as any;
      await controller.descargarPdf('doc-1', res, USUARIO);
      expect(set).toHaveBeenCalledWith(
        expect.objectContaining({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="INFORME-KAL-001-2026.pdf"', 'Content-Length': '6' }),
      );
      expect(end).toHaveBeenCalledWith(Buffer.from('%PDF-x'));
    });

    it('GET :id/pdf audita cada descarga con quién, el documento y la huella SHA-256 servida (GAF-52)', async () => {
      mockObtenerPdf.ejecutar.mockResolvedValue(descargable);
      const end = jest.fn();
      const res = { status: jest.fn().mockReturnValue({ set: jest.fn().mockReturnValue({ end }) }) } as any;
      await controller.descargarPdf('doc-1', res, USUARIO);
      expect(auditoria.registrarEvento).toHaveBeenCalledWith({
        actorId: USUARIO.id,
        actorUsuario: 'SUP.UNO',
        actorRol: 'SUPERVISOR',
        modulo: 'DOCUMENTOS',
        accion: 'DESCARGAR_PDF',
        entidad: 'documento',
        entidadId: 'doc-1',
        payloadNuevo: { codigo: 'INFORME-KAL-001-2026', sha256: SHA },
      });
    });

    it('GET :id/pdf: si la auditoría falla, la descarga no se entrega (no hay descargas sin rastro)', async () => {
      mockObtenerPdf.ejecutar.mockResolvedValue(descargable);
      auditoria.registrarEvento.mockRejectedValue(new Error('base caída'));
      const res = { status: jest.fn() } as any;
      await expect(controller.descargarPdf('doc-1', res, USUARIO)).rejects.toThrow('base caída');
      expect(res.status).not.toHaveBeenCalled();
    });

    it('GET :id/pdf audita y propaga el 500 cuando el archivo no coincide con su huella (GAF-56)', async () => {
      mockObtenerPdf.ejecutar.mockRejectedValue(new PdfIntegridadException('doc-1', 'no coincide con su huella SHA-256'));
      const res = { status: jest.fn() } as any;
      await expect(controller.descargarPdf('doc-1', res, USUARIO)).rejects.toThrow('no coincide con su huella SHA-256');
      expect(res.status).not.toHaveBeenCalled();
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({ modulo: 'DOCUMENTOS', accion: 'PDF_INTEGRIDAD_FALLIDA', entidadId: 'doc-1', actorUsuario: 'SUP.UNO' }),
      );
    });

    it('GET :id/pdf no audita otros errores (p. ej. 409 todavía no generado)', async () => {
      mockObtenerPdf.ejecutar.mockRejectedValue(new Error('todavía no está generado'));
      await expect(controller.descargarPdf('doc-1', { status: jest.fn() } as any, USUARIO)).rejects.toThrow('todavía');
      expect(auditoria.registrarEvento).not.toHaveBeenCalled();
    });
  });

  describe('reabrir para modificar (GAF-51)', () => {
    const ADMIN = { id: '55555555-5555-4555-8555-555555555555', usuario: 'ADM.UNO', cargo: 'ADMINISTRADOR' } as TokenPayload;
    const MOTIVO = 'El cliente reporta un error en el lote del cebo';
    const SHA = 'c'.repeat(64);

    it('POST :id/reabrir reabre con el actor, el motivo del catálogo y su detalle, y audita valor anterior y nuevo', async () => {
      const doc = new Documento('doc-1', CLIENTE, 1, { codigo: 'INFORME-KAL-001-2026', estado: 'OBSERVADO', versionPdf: 2 });
      mockReabrir.ejecutar.mockResolvedValue({
        documento: doc,
        anterior: { estado: 'APROBADO', pdf: { estado: 'GENERADO', version: 1, sha256: SHA, storageKey: 'documentos/doc-1/x.pdf' } },
      });

      const res = await controller.reabrir('doc-1', { motivoCatalogo: 'Solicitud del cliente', detalle: MOTIVO }, ADMIN);

      expect(res).toEqual({ id: 'doc-1', estado: 'OBSERVADO', versionPdf: 2 });
      expect(mockReabrir.ejecutar).toHaveBeenCalledWith(
        'doc-1',
        { id: ADMIN.id, usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
        `Solicitud del cliente — ${MOTIVO}`,
        'Solicitud del cliente',
      );
      expect(auditoria.registrarEvento).toHaveBeenCalledWith({
        actorId: ADMIN.id,
        actorUsuario: 'ADM.UNO',
        actorRol: 'ADMINISTRADOR',
        modulo: 'DOCUMENTOS',
        accion: 'REABRIR_PARA_MODIFICAR',
        entidad: 'documento',
        entidadId: 'doc-1',
        payloadAnterior: { estado: 'APROBADO', pdfEstado: 'GENERADO', pdfVersion: 1, pdfSha256: SHA, pdfStorageKey: 'documentos/doc-1/x.pdf' },
        payloadNuevo: { estado: 'OBSERVADO', pdfEstado: null, pdfVersion: 2, pdfSha256: null, pdfStorageKey: null },
        detalles: { motivo: `Solicitud del cliente — ${MOTIVO}`, motivoCatalogo: 'Solicitud del cliente', detalle: MOTIVO },
      });
    });

    it('GET :id/pdf/versiones/:version entrega la versión anterior y audita la descarga con su versión y huella', async () => {
      mockObtenerPdfVersion.ejecutar.mockResolvedValue({
        contenido: Buffer.from('%PDF-v1'),
        nombreArchivo: 'INFORME-KAL-001-2026-v1.pdf',
        codigo: 'INFORME-KAL-001-2026',
        sha256: SHA,
        version: 1,
      });
      const end = jest.fn();
      const set = jest.fn().mockReturnValue({ end });
      const res = { status: jest.fn().mockReturnValue({ set }) } as any;

      await controller.descargarPdfVersion('doc-1', 1, res, USUARIO);

      expect(mockObtenerPdfVersion.ejecutar).toHaveBeenCalledWith('doc-1', 1);
      expect(set).toHaveBeenCalledWith(expect.objectContaining({ 'Content-Disposition': 'inline; filename="INFORME-KAL-001-2026-v1.pdf"' }));
      expect(end).toHaveBeenCalledWith(Buffer.from('%PDF-v1'));
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'DESCARGAR_PDF_VERSION',
          entidadId: 'doc-1',
          payloadNuevo: { codigo: 'INFORME-KAL-001-2026', version: 1, sha256: SHA },
        }),
      );
    });

    it('GET :id/pdf/versiones/:version audita el fallo de integridad y no entrega nada', async () => {
      mockObtenerPdfVersion.ejecutar.mockRejectedValue(new PdfIntegridadException('doc-1', 'no coincide con su huella SHA-256'));
      const res = { status: jest.fn() } as any;
      await expect(controller.descargarPdfVersion('doc-1', 1, res, USUARIO)).rejects.toThrow('huella');
      expect(res.status).not.toHaveBeenCalled();
      expect(auditoria.registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'PDF_INTEGRIDAD_FALLIDA', entidadId: 'doc-1', payloadNuevo: { motivo: 'no coincide con su huella SHA-256', version: 1 } }),
      );
    });
  });
});
