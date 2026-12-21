import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { SolicitarPdfDocumentoUseCase } from './solicitar-pdf-documento.usecase';
import { SolicitarVistaPreviaUseCase } from './solicitar-vista-previa.usecase';
import { ConsultarVistaPreviaUseCase } from './consultar-vista-previa.usecase';
import { GenerarVistaPreviaUseCase } from './generar-vista-previa.usecase';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { AlmacenPdfMemory, ColaPdfMemory, ColaVistaPreviaMemory } from '../infrastructure/pdf.memory';
import { DatosInformePdf } from '../domain/ports/pdf.ports';
import { claveVistaPrevia } from '../domain/vista-previa';
import { EstadoDocumento } from '../domain/documento';

const ACTOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function datosDe(id: string, codigo: string, estado: string): DatosInformePdf {
  return {
    documento: { id, tipo: 'INFORME', codigo, numeroCorrelativo: 1, estado, fecha: '2026-11-24' },
    empresa: { razonSocial: null, ruc: null, direccion: null, telefono: null },
    director: { nombre: 'Ing. Demo', cip: '00000', firma: null },
    cliente: {
      razonSocial: 'Cliente Demo S.A.',
      ruc: '20123456789',
      direccionFiscal: 'Av. 1',
      giroNegocio: 'Energía',
      contactoNombre: 'Ana',
      contactoCargo: 'Jefa',
      contactoTelefono: '999',
    },
    sede: null,
    servicios: [],
    insumos: [],
    personal: [],
    observaciones: { observaciones: [], recomendaciones: [] },
    inspeccion: null,
    aprobacion: null,
    firmaCliente: null,
    fotos: [],
    fotosPendientes: 2,
    anexos: { conInspeccion: false, insumos: [] },
  };
}

function montar() {
  const repo = new DocumentoRepositoryMemory();
  const tx = new TransaccionMemory();
  const colaPdf = new ColaPdfMemory();
  const cola = new ColaVistaPreviaMemory();
  const almacen = new AlmacenPdfMemory();
  const transicionar = new TransicionarDocumentoUseCase(repo, tx, new SolicitarPdfDocumentoUseCase(repo, tx, colaPdf));
  const crear = new CrearDocumentoUseCase(repo, new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA' }), tx);
  const recibidos: DatosInformePdf[] = [];
  const renderer = {
    fallar: null as Error | null,
    async renderizar(datos: DatosInformePdf): Promise<Buffer> {
      recibidos.push(datos);
      if (renderer.fallar) throw renderer.fallar;
      return Buffer.from(`%PDF-borrador ${datos.documento.codigo}`);
    },
  };
  const datos = {
    async cargar(id: string): Promise<DatosInformePdf | null> {
      const doc = await repo.buscarPorId(id);
      return doc ? datosDe(id, doc.codigo, doc.getEstado()) : null;
    },
  };
  const solicitar = new SolicitarVistaPreviaUseCase(repo, cola);
  const consultar = new ConsultarVistaPreviaUseCase(repo, cola, almacen);
  const generar = new GenerarVistaPreviaUseCase(repo, datos, renderer, almacen);

  /** Documento llevado por las transiciones reales hasta `hasta`. */
  async function documentoEn(hasta: EstadoDocumento): Promise<string> {
    const doc = await crear.ejecutar('cli-1', 'INFORME', ACTOR);
    const camino: EstadoDocumento[] = ['CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'ENVIADO_A_REVISION', 'APROBADO'];
    const pasos: Record<string, EstadoDocumento[]> = {
      BORRADOR: [],
      CERRADO: camino.slice(0, 1),
      ENVIADO_A_REVISION: camino.slice(0, 2),
      OBSERVADO: camino.slice(0, 3),
      APROBADO: camino,
    };
    for (const estado of pasos[hasta]) {
      await transicionar.ejecutar(doc.id, estado, ACTOR, estado === 'OBSERVADO' ? 'Falta la foto del área de cocina' : undefined);
    }
    return doc.id;
  }

  return { repo, cola, colaPdf, almacen, solicitar, consultar, generar, renderer, recibidos, documentoEn };
}

describe('SolicitarVistaPreviaUseCase', () => {
  it.each(['ENVIADO_A_REVISION', 'OBSERVADO'] as const)('en %s encola un trabajo con una solicitud nueva', async (estado) => {
    const { solicitar, documentoEn, cola } = montar();
    const id = await documentoEn(estado);
    const respuesta = await solicitar.ejecutar(id);
    expect(respuesta).toEqual({ solicitudId: expect.stringMatching(UUID), estado: 'PENDIENTE', error: null });
    expect(cola.trabajos).toEqual([{ documentoId: id, solicitudId: respuesta.solicitudId }]);
  });

  it('cada pedido es una solicitud distinta: la vista previa refleja lo que llegó hasta ese momento', async () => {
    const { solicitar, documentoEn } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const a = await solicitar.ejecutar(id);
    const b = await solicitar.ejecutar(id);
    expect(a.solicitudId).not.toBe(b.solicitudId);
  });

  it.each(['BORRADOR', 'CERRADO', 'APROBADO'] as const)('en %s responde 409 con el estado legible y no encola', async (estado) => {
    const { solicitar, documentoEn, cola } = montar();
    const id = await documentoEn(estado);
    const error = await solicitar.ejecutar(id).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toMatch(/solo está disponible mientras el documento está en revisión u observado/);
    expect(error.message).not.toContain(estado);
    expect(cola.trabajos).toHaveLength(0);
  });

  it('un documento inexistente responde NotFound', async () => {
    const { solicitar } = montar();
    await expect(solicitar.ejecutar('no-existe')).rejects.toThrow(NotFoundException);
  });

  it('si la cola no responde avisa con 503 y el documento no cambia', async () => {
    const { solicitar, documentoEn, cola, repo } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const antes = await repo.buscarPorId(id);
    cola.fallar = new Error('ECONNREFUSED redis');
    await expect(solicitar.ejecutar(id)).rejects.toThrow(ServiceUnavailableException);
    const despues = (await repo.buscarPorId(id))!;
    expect(despues.getEstado()).toBe('ENVIADO_A_REVISION');
    expect(despues.getPdf()).toEqual(antes!.getPdf());
  });
});

describe('GenerarVistaPreviaUseCase (lo ejecuta el worker)', () => {
  it('dibuja con los datos del PDF final y guarda solo en la clave temporal, sin tocar el documento', async () => {
    const { generar, documentoEn, repo, almacen, recibidos, colaPdf } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const antes = (await repo.buscarPorId(id))!;
    const numero = antes.numeroCorrelativo;
    const pdfAntes = antes.getPdf();
    const versionAntes = antes.getVersionPdf();

    await generar.ejecutar({ documentoId: id, solicitudId: 'sol-1' });

    // Mismo cargador de datos que el PDF final: lo pendiente (fotos sin llegar) se dibuja igual que en el final.
    expect(recibidos).toHaveLength(1);
    expect(recibidos[0].fotosPendientes).toBe(2);
    expect(await almacen.obtener(claveVistaPrevia(id, 'sol-1'))).toEqual(Buffer.from(`%PDF-borrador ${antes.codigo}`));

    const despues = (await repo.buscarPorId(id))!;
    expect(despues.getEstado()).toBe('ENVIADO_A_REVISION');
    expect(despues.numeroCorrelativo).toBe(numero);
    expect(despues.codigo).toBe(antes.codigo);
    // Sin PDF emitido, sin huella SHA-256 y sin versión nueva.
    expect(despues.getPdf()).toEqual(pdfAntes);
    expect(despues.getPdf().sha256 ?? null).toBeNull();
    expect(despues.getPdf().storageKey ?? null).toBeNull();
    expect(despues.getVersionPdf()).toBe(versionAntes);
    expect(await repo.buscarVersionPdf(id, 1)).toBeNull();
    expect(colaPdf.trabajos).toHaveLength(0);
  });

  it('si el documento ya no está en revisión (p. ej. se aprobó mientras esperaba) no dibuja nada', async () => {
    const { generar, documentoEn, almacen, recibidos } = montar();
    const id = await documentoEn('APROBADO');
    await expect(generar.ejecutar({ documentoId: id, solicitudId: 'sol-1' })).rejects.toThrow(/en revisión u observado/);
    expect(recibidos).toHaveLength(0);
    expect(await almacen.obtener(claveVistaPrevia(id, 'sol-1'))).toBeNull();
  });

  it('un fallo del dibujo se propaga y el documento no cambia', async () => {
    const { generar, documentoEn, renderer, repo } = montar();
    const id = await documentoEn('OBSERVADO');
    const pdfAntes = (await repo.buscarPorId(id))!.getPdf();
    renderer.fallar = new Error('imagen corrupta');
    await expect(generar.ejecutar({ documentoId: id, solicitudId: 'sol-1' })).rejects.toThrow('imagen corrupta');
    expect((await repo.buscarPorId(id))!.getPdf()).toEqual(pdfAntes);
  });
});

describe('ConsultarVistaPreviaUseCase', () => {
  async function solicitada() {
    const m = montar();
    const id = await m.documentoEn('ENVIADO_A_REVISION');
    const { solicitudId } = await m.solicitar.ejecutar(id);
    return { ...m, id, solicitudId };
  }

  it('informa PENDIENTE mientras el worker trabaja y LISTA al terminar', async () => {
    const { consultar, cola, generar, id, solicitudId } = await solicitada();
    expect(await consultar.estado(id, solicitudId)).toEqual({ solicitudId, estado: 'PENDIENTE', error: null });
    await generar.ejecutar({ documentoId: id, solicitudId });
    cola.terminar(solicitudId, 'LISTA');
    expect(await consultar.estado(id, solicitudId)).toEqual({ solicitudId, estado: 'LISTA', error: null });
  });

  it('informa ERROR con el motivo si el worker falló', async () => {
    const { consultar, cola, id, solicitudId } = await solicitada();
    cola.terminar(solicitudId, 'ERROR', 'imagen corrupta');
    expect(await consultar.estado(id, solicitudId)).toEqual({ solicitudId, estado: 'ERROR', error: 'imagen corrupta' });
  });

  it('entrega los bytes del borrador con un nombre que lo distingue del PDF final', async () => {
    const { consultar, generar, repo, id, solicitudId } = await solicitada();
    await generar.ejecutar({ documentoId: id, solicitudId });
    const codigo = (await repo.buscarPorId(id))!.codigo;
    const pdf = await consultar.pdf(id, solicitudId);
    expect(pdf).toEqual({ contenido: Buffer.from(`%PDF-borrador ${codigo}`), nombreArchivo: `BORRADOR-${codigo}.pdf` });
  });

  it('un archivo que aún no está listo responde NotFound', async () => {
    const { consultar, id, solicitudId } = await solicitada();
    await expect(consultar.pdf(id, solicitudId)).rejects.toThrow(NotFoundException);
  });

  it('una solicitud de otro documento o vencida responde NotFound', async () => {
    const { consultar, documentoEn, solicitudId } = await solicitada();
    const otro = await documentoEn('ENVIADO_A_REVISION');
    await expect(consultar.estado(otro, solicitudId)).rejects.toThrow(NotFoundException);
    await expect(consultar.pdf(otro, solicitudId)).rejects.toThrow(NotFoundException);
    await expect(consultar.estado(otro, '00000000-0000-4000-8000-000000000000')).rejects.toThrow(NotFoundException);
  });

  it('una vez aprobado ya no se entrega el borrador: existe el PDF final (409)', async () => {
    const { consultar, generar, id, solicitudId, transicionarA } = await solicitadaConTransicion();
    await generar.ejecutar({ documentoId: id, solicitudId });
    await transicionarA('APROBADO');
    await expect(consultar.pdf(id, solicitudId)).rejects.toThrow(ConflictException);
    await expect(consultar.estado(id, solicitudId)).rejects.toThrow(ConflictException);
  });

  async function solicitadaConTransicion() {
    const m = await solicitada();
    const transicionar = new TransicionarDocumentoUseCase(m.repo, new TransaccionMemory(), new SolicitarPdfDocumentoUseCase(m.repo, new TransaccionMemory(), m.colaPdf));
    return { ...m, transicionarA: (estado: EstadoDocumento) => transicionar.ejecutar(m.id, estado, ACTOR) };
  }
});
