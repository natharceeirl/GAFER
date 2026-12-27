import { createHash } from 'crypto';
import { NumeracionDocumento } from './numeracion-documento';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { SolicitarPdfDocumentoUseCase } from './solicitar-pdf-documento.usecase';
import { GenerarPdfDocumentoUseCase } from './generar-pdf-documento.usecase';
import { ObtenerPdfDocumentoUseCase, PdfIntegridadException } from './obtener-pdf-documento.usecase';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';
import { ReabrirDocumentoUseCase } from './reabrir-documento.usecase';
import { ObtenerPdfVersionDocumentoUseCase } from './obtener-pdf-version-documento.usecase';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { AlmacenPdfMemory, ColaPdfMemory } from '../infrastructure/pdf.memory';
import { InspeccionOrigenMemory } from '../infrastructure/inspeccion-origen.memory';
import { DatosInformePdf } from '../domain/ports/pdf.ports';

const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' };
const MOTIVO = 'El cliente reporta un error en el lote del cebo';

function montar() {
  const repo = new DocumentoRepositoryMemory();
  const tx = new TransaccionMemory();
  const cola = new ColaPdfMemory();
  const almacen = new AlmacenPdfMemory();
  const inspecciones = new InspeccionOrigenMemory();
  const solicitar = new SolicitarPdfDocumentoUseCase(repo, tx, cola);
  const transicionar = new TransicionarDocumentoUseCase(repo, tx, new NumeracionDocumento(new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' })), solicitar, inspecciones);
  const crear = new CrearDocumentoUseCase(repo, new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA' }), tx);
  let emision = 0;
  const renderer = {
    // Cada emisión es distinta (fecha de aprobación, datos corregidos): bytes y huella distintos.
    async renderizar(datos: DatosInformePdf): Promise<Buffer> {
      emision += 1;
      return Buffer.from(`%PDF-fake ${datos.documento.codigo} emision ${emision}`);
    },
  };
  const datos = {
    async cargar(id: string): Promise<DatosInformePdf | null> {
      const doc = await repo.buscarPorId(id);
      return doc ? ({ documento: { id, codigo: doc.codigo } } as DatosInformePdf) : null;
    },
  };
  const generar = new GenerarPdfDocumentoUseCase(repo, tx, datos, renderer, almacen);
  const reabrir = new ReabrirDocumentoUseCase(repo, tx, inspecciones);
  const obtener = new ObtenerDocumentoUseCase(repo);
  const obtenerPdf = new ObtenerPdfDocumentoUseCase(repo, almacen);
  const obtenerVersion = new ObtenerPdfVersionDocumentoUseCase(repo, almacen);

  async function aprobadoConPdf(inspeccionId: string | null = null): Promise<string> {
    if (inspeccionId) inspecciones.agregar({ id: inspeccionId, codigo: 'INS-1', clienteId: 'cli-1', proyectoId: 'p1', estado: 'CERRADO' });
    const doc = await crear.ejecutar('cli-1', 'INFORME', SUPERVISOR, null, null);
    if (inspeccionId) Object.assign(doc, { inspeccionId });
    await transicionar.ejecutar(doc.id, 'CERRADO', SUPERVISOR);
    await transicionar.ejecutar(doc.id, 'ENVIADO_A_REVISION', SUPERVISOR);
    await transicionar.ejecutar(doc.id, 'APROBADO', SUPERVISOR);
    await generar.ejecutar(doc.id);
    return doc.id;
  }

  return { repo, almacen, cola, inspecciones, transicionar, generar, reabrir, obtener, obtenerPdf, obtenerVersion, aprobadoConPdf };
}

describe('ReabrirDocumentoUseCase (GAF-51)', () => {
  it('spec §7.7: el motivo predefinido debe estar en el catálogo de motivos de modificación y queda en la transición', async () => {
    const { repo, inspecciones, aprobadoConPdf } = montar();
    const motivos = { listar: jest.fn().mockResolvedValue(['Solicitud del cliente', 'Error de digitación en campo']) };
    const reabrir = new ReabrirDocumentoUseCase(repo, new TransaccionMemory(), inspecciones, motivos);
    const id = await aprobadoConPdf();

    await expect(reabrir.ejecutar(id, ADMIN, 'Motivo inventado — detalle', 'Motivo inventado')).rejects.toBeInstanceOf(BadRequestException);
    expect((await repo.buscarPorId(id))!.getEstado()).toBe('APROBADO');

    const guardar = jest.spyOn(repo, 'guardar');
    const { documento } = await reabrir.ejecutar(id, ADMIN, 'Solicitud del cliente — Lote errado', 'Solicitud del cliente');
    expect(documento.getEstado()).toBe('OBSERVADO');
    expect(guardar).toHaveBeenCalledTimes(1);
  });

  it('el dominio guarda el motivo del catálogo junto al texto completo en la transición', async () => {
    const { repo, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf();
    const documento = (await repo.buscarPorId(id))!;
    documento.vaciarTransicionesPendientes();
    documento.reabrirParaModificar(ADMIN, 'Solicitud del cliente — Lote errado', 'Solicitud del cliente');
    expect(documento.vaciarTransicionesPendientes()).toEqual([
      expect.objectContaining({ estadoNuevo: 'OBSERVADO', motivo: 'Solicitud del cliente — Lote errado', motivoCatalogo: 'Solicitud del cliente' }),
    ]);
  });

  it('reabre un aprobado: OBSERVADO, inspección devuelta, PDF anterior archivado con su huella y aprobador', async () => {
    const { reabrir, obtener, inspecciones, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf('ins-1');
    const antes = await obtener.ejecutar(id);

    const resultado = await reabrir.ejecutar(id, ADMIN, MOTIVO);

    expect(resultado.documento.getEstado()).toBe('OBSERVADO');
    expect(resultado.anterior).toEqual({
      estado: 'APROBADO',
      pdf: { estado: 'GENERADO', version: 1, sha256: antes.pdf.sha256, storageKey: expect.stringMatching(/\.pdf$/) },
    });
    expect((await inspecciones.buscar('ins-1'))!.estado).toBe('OBSERVADO');
    const detalle = await obtener.ejecutar(id);
    expect(detalle.estado).toBe('OBSERVADO');
    expect(detalle.pdf).toEqual({ estado: null, generadoAt: null, error: null, sha256: null, version: 2 });
    expect(detalle.transiciones.at(-1)).toMatchObject({ estadoAnterior: 'APROBADO', estadoNuevo: 'OBSERVADO', motivo: MOTIVO, actorUsuario: 'ADM.UNO' });
    expect(detalle.versionesPdf).toEqual([
      {
        version: 1,
        sha256: antes.pdf.sha256,
        generadoAt: antes.pdf.generadoAt,
        aprobadoPor: { usuario: 'SUP.UNO', rol: 'SUPERVISOR' },
        reemplazadoPor: { usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' },
        motivo: MOTIVO,
        reemplazadoAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      },
    ]);
  });

  it.each([{ estado: 'APROBADO', actor: SUPERVISOR }, { estado: 'ENVIADO', actor: ADMIN }] as const)(
    'reaprueba un informe reabierto desde $estado, conserva su número y emite otra versión del PDF', async ({ estado, actor }) => {
    const { reabrir, transicionar, generar, obtener, obtenerPdf, obtenerVersion, almacen, inspecciones, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf('ins-1');
    const v1 = await obtenerPdf.ejecutar(id);
    const { codigo, numeroCorrelativo } = await obtener.ejecutar(id);
    if (estado === 'ENVIADO') await transicionar.ejecutar(id, estado, SUPERVISOR);
    await reabrir.ejecutar(id, ADMIN, MOTIVO);

    const tecnico = { id: 'tec-1', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
    await expect(transicionar.ejecutar(id, 'APROBADO', tecnico)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await inspecciones.buscar('ins-1'))?.estado).toBe('OBSERVADO');
    await transicionar.ejecutar(id, 'APROBADO', actor);
    expect((await inspecciones.buscar('ins-1'))?.estado).toBe('CERRADO');
    expect((await obtener.ejecutar(id)).pdf.estado).toBe('PENDIENTE');
    await generar.ejecutar(id);

    const v2 = await obtenerPdf.ejecutar(id);
    expect(v2.sha256).not.toBe(v1.sha256);
    const detalle = await obtener.ejecutar(id);
    expect(detalle).toMatchObject({ estado: 'APROBADO', codigo, numeroCorrelativo });
    expect(detalle.transiciones.at(-1)).toMatchObject({ estadoAnterior: 'OBSERVADO', estadoNuevo: 'APROBADO' });
    expect(detalle.pdf).toMatchObject({ estado: 'GENERADO', version: 2, sha256: v2.sha256 });
    expect(detalle.versionesPdf.map((v) => [v.version, v.sha256])).toEqual([[1, v1.sha256]]);

    const anterior = await obtenerVersion.ejecutar(id, 1);
    expect(anterior.contenido.equals(v1.contenido)).toBe(true);
    expect(anterior).toMatchObject({ version: 1, sha256: v1.sha256, nombreArchivo: `${v1.codigo}-v1.pdf` });
    expect(createHash('sha256').update((await almacen.obtener(`documentos/${id}/${v1.codigo}.pdf`))!).digest('hex')).toBe(v1.sha256);
    expect(await almacen.obtener(`documentos/${id}/${v1.codigo}-v2.pdf`)).toEqual(v2.contenido);
  });

  it('un trabajo de PDF que llega tarde al documento reabierto no lo genera', async () => {
    const { reabrir, generar, obtener, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf();
    await reabrir.ejecutar(id, ADMIN, MOTIVO);
    await generar.ejecutar(id);
    expect((await obtener.ejecutar(id)).pdf.estado).toBeNull();
  });

  it('sin motivo responde 400; un documento no aprobado responde 409; inexistente 404; nada cambia', async () => {
    const { reabrir, obtener, transicionar, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf();
    await expect(reabrir.ejecutar(id, ADMIN, '   ')).rejects.toThrow(BadRequestException);
    expect((await obtener.ejecutar(id)).estado).toBe('APROBADO');

    await reabrir.ejecutar(id, ADMIN, MOTIVO);
    await expect(reabrir.ejecutar(id, ADMIN, MOTIVO)).rejects.toThrow(ConflictException);
    await transicionar.ejecutar(id, 'ENVIADO_A_REVISION', SUPERVISOR);
    await expect(reabrir.ejecutar(id, ADMIN, MOTIVO)).rejects.toThrow(ConflictException);
    await expect(reabrir.ejecutar('no-existe', ADMIN, MOTIVO)).rejects.toThrow(NotFoundException);
  });

  it('mientras el PDF se genera responde 409', async () => {
    const { reabrir, transicionar, repo, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf();
    await reabrir.ejecutar(id, ADMIN, MOTIVO);
    await transicionar.ejecutar(id, 'ENVIADO_A_REVISION', SUPERVISOR);
    await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);
    expect((await repo.buscarPorId(id))!.getPdf().estado).toBe('PENDIENTE');
    await expect(reabrir.ejecutar(id, ADMIN, MOTIVO)).rejects.toThrow(/se está generando/);
  });

  it('si la inspección no se puede devolver (409) el documento tampoco se reabre', async () => {
    const { reabrir, obtener, inspecciones, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf('ins-2');
    await inspecciones.devolverParaCorreccion('ins-2');
    await expect(reabrir.ejecutar(id, ADMIN, MOTIVO)).rejects.toThrow(ConflictException);
    const detalle = await obtener.ejecutar(id);
    expect(detalle.estado).toBe('APROBADO');
    expect(detalle.versionesPdf).toEqual([]);
  });
});

describe('ObtenerPdfVersionDocumentoUseCase (GAF-51)', () => {
  it('404 si el documento o la versión no existen', async () => {
    const { obtenerVersion, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf();
    await expect(obtenerVersion.ejecutar('no-existe', 1)).rejects.toThrow(NotFoundException);
    await expect(obtenerVersion.ejecutar(id, 1)).rejects.toThrow(NotFoundException);
  });

  it('verifica la huella antes de servir una versión anterior', async () => {
    const { reabrir, obtenerVersion, obtenerPdf, almacen, aprobadoConPdf } = montar();
    const id = await aprobadoConPdf();
    const v1 = await obtenerPdf.ejecutar(id);
    await reabrir.ejecutar(id, ADMIN, MOTIVO);
    await almacen.guardar(`documentos/${id}/${v1.codigo}.pdf`, Buffer.from('alterado'));
    await expect(obtenerVersion.ejecutar(id, 1)).rejects.toThrow(PdfIntegridadException);
  });
});
