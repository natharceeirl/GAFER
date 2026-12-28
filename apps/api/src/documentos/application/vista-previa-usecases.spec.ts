import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { MENSAJE_VISTA_PREVIA_SIN_RESPUESTA, TIEMPO_MAXIMO_VISTA_PREVIA_MS } from '@gafer/contracts';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { NumeracionDocumento } from './numeracion-documento';
import { ReabrirDocumentoUseCase } from './reabrir-documento.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { SolicitarVistaPreviaUseCase } from './solicitar-vista-previa.usecase';
import { ConsultarVistaPreviaUseCase } from './consultar-vista-previa.usecase';
import { GenerarVistaPreviaUseCase } from './generar-vista-previa.usecase';
import { LimpiarVistasPreviasUseCase } from './limpiar-vistas-previas.usecase';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { AlmacenVistaPreviaMemory, ColaVistaPreviaMemory } from '../infrastructure/vista-previa.memory';
import { DatosInformePdf } from '../domain/ports/pdf.ports';
import { claveVistaPrevia, VIGENCIA_VISTA_PREVIA_MS } from '../domain/vista-previa';
import { EstadoDocumento } from '../domain/documento';
import type { TipoDocumento } from '../domain/ports/numerador-correlativo.port';

const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const INICIO = new Date('2026-12-24T15:00:00.000Z');

/** Lo que devolvería el cargador del PDF final. `aprobacion` simula un documento reabierto (aprobado antes). */
function datosDe(id: string, tipo: TipoDocumento, codigo: string, estado: string, conAprobacionAnterior: boolean): DatosInformePdf {
  return {
    documento: { id, tipo, codigo, numeroCorrelativo: null, estado, fecha: '2026-12-20' },
    empresa: { razonSocial: null, ruc: null, direccion: null, telefono: null },
    director: { nombre: 'Director Demo', cip: '00000', firma: null },
    cliente: {
      razonSocial: 'Cliente Prueba 001 S.A.',
      ruc: '20000000001',
      direccionFiscal: 'Av. Demo 123',
      giroNegocio: 'Demo',
      contactoNombre: 'Contacto Demo',
      contactoCargo: 'Jefe',
      contactoTelefono: '900000000',
    },
    sede: null,
    servicios: [],
    insumos: [],
    personal: [],
    observaciones: { observaciones: [], recomendaciones: [] },
    inspeccion: null,
    aprobacion: conAprobacionAnterior ? { usuario: 'SUP.ANTERIOR', nombre: 'Supervisor Anterior', cargo: 'SUPERVISOR', fecha: '2026-12-01T10:00:00.000Z' } : null,
    firmaCliente: null,
    fotos: [],
    anexos: { conInspeccion: false, insumos: [] },
  };
}

function montar() {
  const repo = new DocumentoRepositoryMemory();
  const tx = new TransaccionMemory();
  const numerador = new NumeradorCorrelativoMemory();
  const clientes = new ClienteCodigoMemory({ 'cli-1': 'KAPPA' });
  const cola = new ColaVistaPreviaMemory();
  const almacen = new AlmacenVistaPreviaMemory();
  let ahora = INICIO;
  const reloj = () => ahora;
  const adelantar = (ms: number) => {
    ahora = new Date(ahora.getTime() + ms);
    almacen.ahora = ahora;
  };
  almacen.ahora = ahora;
  const transicionar = new TransicionarDocumentoUseCase(repo, tx, new NumeracionDocumento(numerador, clientes), undefined, undefined, undefined, almacen);
  const reabrir = new ReabrirDocumentoUseCase(repo, tx);
  const crear = new CrearDocumentoUseCase(repo, numerador, clientes, tx);
  const recibidos: DatosInformePdf[] = [];
  const conAprobacionAnterior = new Set<string>();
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
      return doc ? datosDe(id, doc.tipo, doc.codigo ?? 'Sin número (se asigna al aprobar)', doc.getEstado(), conAprobacionAnterior.has(id)) : null;
    },
  };
  const solicitar = new SolicitarVistaPreviaUseCase(repo, cola, almacen, reloj);
  const consultar = new ConsultarVistaPreviaUseCase(repo, cola, almacen, reloj);
  const generar = new GenerarVistaPreviaUseCase(repo, datos, renderer, almacen, reloj);
  const limpiar = new LimpiarVistasPreviasUseCase(almacen, reloj);

  /** Documento llevado por las transiciones reales hasta `hasta`. */
  async function documentoEn(hasta: EstadoDocumento, tipo: 'REPORTE' | 'INFORME' = 'REPORTE'): Promise<string> {
    const doc = await crear.ejecutar('cli-1', tipo, SUPERVISOR);
    const pasos: Record<string, EstadoDocumento[]> = {
      BORRADOR: [],
      CERRADO: ['CERRADO'],
      ENVIADO_A_REVISION: ['CERRADO', 'ENVIADO_A_REVISION'],
      OBSERVADO: ['CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO'],
      APROBADO: ['CERRADO', 'ENVIADO_A_REVISION', 'APROBADO'],
    };
    for (const estado of pasos[hasta]) {
      await transicionar.ejecutar(doc.id, estado, SUPERVISOR, estado === 'OBSERVADO' ? 'Falta revisar la estación 12' : undefined);
    }
    return doc.id;
  }

  /** Trabajo encolado tal como lo saca el worker. */
  function trabajo(solicitudId: string) {
    const encontrado = cola.trabajos.find((t) => t.solicitudId === solicitudId);
    if (!encontrado) throw new Error(`No se encoló ${solicitudId}`);
    return encontrado;
  }

  return {
    repo, cola, almacen, solicitar, consultar, generar, limpiar, transicionar, reabrir, renderer, recibidos,
    conAprobacionAnterior, documentoEn, trabajo, adelantar,
  };
}

describe('SolicitarVistaPreviaUseCase', () => {
  it.each(['ENVIADO_A_REVISION', 'OBSERVADO'] as const)('un reporte en %s encola una solicitud ligada a su revisión', async (estado) => {
    const { solicitar, documentoEn, cola } = montar();
    const id = await documentoEn(estado);
    const respuesta = await solicitar.ejecutar(id);
    expect(respuesta).toEqual({ solicitudId: expect.stringMatching(UUID), estado: 'PENDIENTE', error: null });
    expect(cola.trabajos).toEqual([
      { documentoId: id, solicitudId: respuesta.solicitudId, revision: expect.stringContaining(estado), solicitadaEn: INICIO.toISOString() },
    ]);
  });

  it('cada pedido es una solicitud distinta', async () => {
    const { solicitar, documentoEn } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const a = await solicitar.ejecutar(id);
    const b = await solicitar.ejecutar(id);
    expect(a.solicitudId).not.toBe(b.solicitudId);
  });

  it('un informe aprobado responde 409 por su estado y no encola', async () => {
    const { solicitar, documentoEn, cola } = montar();
    const id = await documentoEn('APROBADO', 'INFORME');
    const error = await solicitar.ejecutar(id).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toContain('Estado actual del documento: Aprobado.');
    expect(cola.trabajos).toHaveLength(0);
  });

  it.each(['BORRADOR', 'CERRADO', 'APROBADO'] as const)('un reporte en %s responde 409 con el estado legible y no encola', async (estado) => {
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
    const antes = (await repo.obtenerDetalle(id))!;
    cola.fallar = new Error('ECONNREFUSED redis');
    await expect(solicitar.ejecutar(id)).rejects.toThrow(ServiceUnavailableException);
    expect(await repo.obtenerDetalle(id)).toEqual(antes);
  });

  it('borra el borrador anterior del mismo documento, no los de otros', async () => {
    const { solicitar, generar, documentoEn, almacen, trabajo } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const otro = await documentoEn('ENVIADO_A_REVISION');
    const primera = await solicitar.ejecutar(id);
    await generar.ejecutar(trabajo(primera.solicitudId));
    const ajena = await solicitar.ejecutar(otro);
    await generar.ejecutar(trabajo(ajena.solicitudId));

    await solicitar.ejecutar(id);

    expect(await almacen.obtener(claveVistaPrevia(id, primera.solicitudId))).toBeNull();
    expect(await almacen.obtener(claveVistaPrevia(otro, ajena.solicitudId))).not.toBeNull();
  });

  it('si no se puede borrar el borrador anterior, igual encola la nueva (el limpiador lo quitará)', async () => {
    const { solicitar, documentoEn, almacen, cola } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    almacen.fallarAlBorrar = new Error('MinIO caído');
    await expect(solicitar.ejecutar(id)).resolves.toMatchObject({ estado: 'PENDIENTE' });
    expect(cola.trabajos).toHaveLength(1);
  });
});

describe('GenerarVistaPreviaUseCase (lo ejecuta el worker)', () => {
  it.each([
    { tipo: 'REPORTE', estado: 'ENVIADO_A_REVISION' },
    { tipo: 'INFORME', estado: 'ENVIADO_A_REVISION' },
    { tipo: 'INFORME', estado: 'OBSERVADO' },
  ] as const)('$tipo en $estado se solicita, dibuja y entrega como borrador sin modificar el documento', async ({ tipo, estado }) => {
    const { solicitar, generar, consultar, documentoEn, repo, cola, almacen, recibidos, trabajo } = montar();
    const id = await documentoEn(estado, tipo);
    const antes = (await repo.obtenerDetalle(id))!;
    const { solicitudId } = await solicitar.ejecutar(id);

    await generar.ejecutar(trabajo(solicitudId));
    cola.terminar(solicitudId, 'LISTA');

    expect(recibidos).toHaveLength(1);
    expect(recibidos[0].documento).toMatchObject({ id, tipo, estado, codigo: 'Sin número (se asigna al aprobar)' });
    expect(recibidos[0].aprobacion).toBeNull();
    const contenido = Buffer.from('%PDF-borrador Sin número (se asigna al aprobar)');
    expect(await almacen.obtener(claveVistaPrevia(id, solicitudId))).toEqual(contenido);
    expect(await consultar.pdf(id, solicitudId)).toMatchObject({ contenido, nombreArchivo: `BORRADOR-${tipo}-sin-numero.pdf` });
    // El documento no cambia: ni estado, ni número, ni PDF, ni huella, ni versión, ni historial.
    expect(await repo.obtenerDetalle(id)).toEqual(antes);
    expect(await repo.buscarVersionPdf(id, 1)).toBeNull();
  });

  it('un reporte reabierto no muestra a quien lo aprobó antes: queda pendiente de aprobación', async () => {
    const { solicitar, generar, documentoEn, reabrir, recibidos, conAprobacionAnterior, trabajo } = montar();
    const id = await documentoEn('APROBADO');
    await reabrir.ejecutar(id, ADMIN, 'Corregir la fecha de la visita');
    conAprobacionAnterior.add(id);
    const { solicitudId } = await solicitar.ejecutar(id);

    await generar.ejecutar(trabajo(solicitudId));

    expect(recibidos[0].documento.estado).toBe('OBSERVADO');
    expect(recibidos[0].aprobacion).toBeNull();
  });

  it('si el documento se aprobó mientras esperaba no dibuja nada', async () => {
    const { solicitar, generar, transicionar, documentoEn, almacen, recibidos, trabajo } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const { solicitudId } = await solicitar.ejecutar(id);
    await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);
    await expect(generar.ejecutar(trabajo(solicitudId))).rejects.toThrow(/en revisión u observado/);
    expect(recibidos).toHaveLength(0);
    expect(await almacen.obtener(claveVistaPrevia(id, solicitudId))).toBeNull();
  });

  it('si el documento cambió desde el pedido (p. ej. se observó) no dibuja un borrador viejo', async () => {
    const { solicitar, generar, transicionar, documentoEn, almacen, recibidos, trabajo } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const { solicitudId } = await solicitar.ejecutar(id);
    await transicionar.ejecutar(id, 'OBSERVADO', SUPERVISOR, 'Falta revisar la estación 12');
    await expect(generar.ejecutar(trabajo(solicitudId))).rejects.toThrow(/cambió/);
    expect(recibidos).toHaveLength(0);
    expect(await almacen.obtener(claveVistaPrevia(id, solicitudId))).toBeNull();
  });

  it('una solicitud que ya venció (el worker estuvo caído) no se dibuja', async () => {
    const { solicitar, generar, documentoEn, recibidos, trabajo, adelantar } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const { solicitudId } = await solicitar.ejecutar(id);
    adelantar(TIEMPO_MAXIMO_VISTA_PREVIA_MS + 1);
    await expect(generar.ejecutar(trabajo(solicitudId))).rejects.toThrow(/venció/);
    expect(recibidos).toHaveLength(0);
  });

  it('un fallo del dibujo se propaga y el documento no cambia', async () => {
    const { solicitar, generar, documentoEn, renderer, repo, trabajo } = montar();
    const id = await documentoEn('OBSERVADO');
    const antes = await repo.obtenerDetalle(id);
    const { solicitudId } = await solicitar.ejecutar(id);
    renderer.fallar = new Error('imagen corrupta');
    await expect(generar.ejecutar(trabajo(solicitudId))).rejects.toThrow('imagen corrupta');
    expect(await repo.obtenerDetalle(id)).toEqual(antes);
  });
});

describe('ConsultarVistaPreviaUseCase', () => {
  async function solicitada(estado: EstadoDocumento = 'ENVIADO_A_REVISION') {
    const m = montar();
    const id = await m.documentoEn(estado);
    const { solicitudId } = await m.solicitar.ejecutar(id);
    return { ...m, id, solicitudId };
  }

  it('informa PENDIENTE mientras el worker trabaja y LISTA al terminar', async () => {
    const { consultar, cola, generar, trabajo, id, solicitudId } = await solicitada();
    expect(await consultar.estado(id, solicitudId)).toEqual({ solicitudId, estado: 'PENDIENTE', error: null });
    await generar.ejecutar(trabajo(solicitudId));
    cola.terminar(solicitudId, 'LISTA');
    expect(await consultar.estado(id, solicitudId)).toEqual({ solicitudId, estado: 'LISTA', error: null });
  });

  it('informa ERROR con el motivo si el worker falló', async () => {
    const { consultar, cola, id, solicitudId } = await solicitada();
    cola.terminar(solicitudId, 'ERROR', 'imagen corrupta');
    expect(await consultar.estado(id, solicitudId)).toEqual({ solicitudId, estado: 'ERROR', error: 'imagen corrupta' });
  });

  it('con el worker caído no queda PENDIENTE para siempre: pasado el tiempo máximo informa ERROR', async () => {
    const { consultar, adelantar, id, solicitudId } = await solicitada();
    adelantar(TIEMPO_MAXIMO_VISTA_PREVIA_MS - 1);
    expect((await consultar.estado(id, solicitudId)).estado).toBe('PENDIENTE');
    adelantar(2);
    expect(await consultar.estado(id, solicitudId)).toEqual({ solicitudId, estado: 'ERROR', error: MENSAJE_VISTA_PREVIA_SIN_RESPUESTA });
  });

  it('entrega los bytes del borrador con un nombre que lo distingue del PDF final', async () => {
    const { consultar, cola, generar, trabajo, id, solicitudId } = await solicitada();
    await generar.ejecutar(trabajo(solicitudId));
    cola.terminar(solicitudId, 'LISTA');
    const pdf = await consultar.pdf(id, solicitudId);
    expect(pdf).toEqual({ contenido: Buffer.from('%PDF-borrador Sin número (se asigna al aprobar)'), nombreArchivo: 'BORRADOR-REPORTE-sin-numero.pdf' });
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

  it('una vez aprobado ya no se entrega el borrador (409) y sus archivos se borran', async () => {
    const { consultar, cola, generar, transicionar, almacen, trabajo, id, solicitudId } = await solicitada();
    await generar.ejecutar(trabajo(solicitudId));
    cola.terminar(solicitudId, 'LISTA');
    await transicionar.ejecutar(id, 'APROBADO', SUPERVISOR);
    await expect(consultar.pdf(id, solicitudId)).rejects.toThrow(ConflictException);
    await expect(consultar.estado(id, solicitudId)).rejects.toThrow(ConflictException);
    expect(await almacen.obtener(claveVistaPrevia(id, solicitudId))).toBeNull();
  });

  it('un borrador pedido antes de que el documento cambiara no se vuelve a entregar (409)', async () => {
    const { consultar, cola, generar, transicionar, almacen, trabajo, id, solicitudId } = await solicitada();
    await generar.ejecutar(trabajo(solicitudId));
    cola.terminar(solicitudId, 'LISTA');
    // Sigue siendo previsualizable (OBSERVADO), pero ya no es el documento que se dibujó.
    await transicionar.ejecutar(id, 'OBSERVADO', SUPERVISOR, 'Falta revisar la estación 12');
    // Aunque el archivo siguiera en el almacenamiento, no se entrega.
    await almacen.guardar(claveVistaPrevia(id, solicitudId), Buffer.from('%PDF-viejo'));
    const error = await consultar.pdf(id, solicitudId).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toMatch(/cambió desde que pidió la vista previa/);
    await expect(consultar.estado(id, solicitudId)).rejects.toThrow(ConflictException);
  });
});

describe('LimpiarVistasPreviasUseCase', () => {
  it('borra los borradores de más de 24 horas y deja los recientes', async () => {
    const { solicitar, generar, limpiar, documentoEn, almacen, trabajo, adelantar } = montar();
    const viejo = await documentoEn('ENVIADO_A_REVISION');
    const reciente = await documentoEn('ENVIADO_A_REVISION');
    const a = await solicitar.ejecutar(viejo);
    await generar.ejecutar(trabajo(a.solicitudId));
    adelantar(VIGENCIA_VISTA_PREVIA_MS - 60_000);
    const b = await solicitar.ejecutar(reciente);
    await generar.ejecutar(trabajo(b.solicitudId));
    adelantar(120_000);

    expect(await limpiar.ejecutar()).toBe(1);

    expect(await almacen.obtener(claveVistaPrevia(viejo, a.solicitudId))).toBeNull();
    expect(await almacen.obtener(claveVistaPrevia(reciente, b.solicitudId))).not.toBeNull();
  });
});

describe('TransicionarDocumentoUseCase y las vistas previas', () => {
  it('si no se pueden borrar los borradores, la aprobación se mantiene', async () => {
    const { solicitar, generar, transicionar, documentoEn, almacen, repo, trabajo } = montar();
    const id = await documentoEn('ENVIADO_A_REVISION');
    const { solicitudId } = await solicitar.ejecutar(id);
    await generar.ejecutar(trabajo(solicitudId));
    almacen.fallarAlBorrar = new Error('MinIO caído');
    await expect(transicionar.ejecutar(id, 'APROBADO', SUPERVISOR)).resolves.toBeDefined();
    expect((await repo.buscarPorId(id))!.getEstado()).toBe('APROBADO');
  });
});
