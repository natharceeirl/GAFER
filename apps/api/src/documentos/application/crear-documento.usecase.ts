import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ACTOR_SISTEMA, ActorDocumento, construirCodigoDocumento, Documento } from '../domain/documento';
import { CLIENTE_CODIGO, ClienteCodigoPort } from '../domain/ports/cliente-codigo.port';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { INSPECCION_ORIGEN, InspeccionOrigenPort } from '../domain/ports/inspeccion-origen.port';
import {
  ContextoTransaccional,
  NUMERADOR_CORRELATIVO,
  NumeradorCorrelativoPort,
  TipoDocumento,
} from '../domain/ports/numerador-correlativo.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';

/** Año calendario en hora de Lima: solo etiqueta el código, nunca reinicia el contador. */
function anioActual(): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date()));
}

export interface DatosNuevoDocumento {
  clienteId: string;
  tipo: TipoDocumento;
  actor: ActorDocumento;
  proyectoId: string | null;
  /** Inspección de la que sale el documento; si se indica, el proyecto sale de la inspección. */
  inspeccionId: string | null;
}

@Injectable()
export class CrearDocumentoUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(NUMERADOR_CORRELATIVO) private readonly numerador: NumeradorCorrelativoPort,
    @Inject(CLIENTE_CODIGO) private readonly clientes: ClienteCodigoPort,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    @Optional() @Inject(INSPECCION_ORIGEN) private readonly inspecciones?: InspeccionOrigenPort,
  ) {}

  /**
   * Número y documento se guardan en una sola transacción: si el guardado falla, el número vuelve
   * al contador y la secuencia no queda con huecos.
   */
  async ejecutar(
    clienteId: string,
    tipo: TipoDocumento,
    actor: ActorDocumento = ACTOR_SISTEMA,
    proyectoId: string | null = null,
    inspeccionId: string | null = null,
  ): Promise<Documento> {
    return this.transaccion.ejecutar((contexto) =>
      this.crearEnTransaccion(contexto, { clienteId, tipo, actor, proyectoId, inspeccionId }),
    );
  }

  /**
   * Crea el documento dentro de una transacción ya abierta. `antesDeGuardar` permite avanzar su estado
   * (p. ej. dejarlo en revisión) para que se guarde una sola vez con todo su historial.
   * Todas las validaciones van antes de pedir el número: un rechazo no consume correlativo.
   */
  async crearEnTransaccion(
    contexto: ContextoTransaccional,
    datos: DatosNuevoDocumento,
    antesDeGuardar?: (documento: Documento) => void,
  ): Promise<Documento> {
    const { clienteId, tipo, actor } = datos;
    const codigoCliente = await this.clientes.buscarCodigoCorto(clienteId, contexto);
    if (codigoCliente === null) {
      throw new NotFoundException(`Cliente ${clienteId} no encontrado`);
    }
    const proyectoId = datos.inspeccionId
      ? await this.validarInspeccion(datos.inspeccionId, clienteId, datos.proyectoId, contexto)
      : datos.proyectoId;

    const numero = await this.numerador.siguienteNumero(clienteId, tipo, contexto);
    const documento = new Documento(randomUUID(), clienteId, numero, {
      tipo,
      proyectoId,
      inspeccionId: datos.inspeccionId,
      creadoPor: actor,
      codigo: construirCodigoDocumento({ tipo, codigoCliente, numero, anio: anioActual() }),
    });
    documento.registrarCreacion(actor);
    antesDeGuardar?.(documento);
    await this.repo.guardar(documento, contexto);
    return documento;
  }

  /** Una inspección solo tiene un documento, y solo si ya se cerró. Devuelve el proyecto del documento. */
  private async validarInspeccion(
    inspeccionId: string,
    clienteId: string,
    proyectoId: string | null,
    contexto: ContextoTransaccional,
  ): Promise<string> {
    if (!this.inspecciones) throw new Error('No hay acceso a las inspecciones para vincular el documento');
    const inspeccion = await this.inspecciones.buscar(inspeccionId, contexto);
    if (!inspeccion) {
      throw new NotFoundException(`Inspección ${inspeccionId} no encontrada`);
    }
    if (inspeccion.clienteId !== clienteId) {
      throw new BadRequestException(`La inspección ${inspeccion.codigo} pertenece a otro cliente`);
    }
    if (proyectoId && proyectoId !== inspeccion.proyectoId) {
      throw new BadRequestException(`La inspección ${inspeccion.codigo} pertenece a otro proyecto`);
    }
    if (inspeccion.estado === 'BORRADOR') {
      throw new ConflictException(`La inspección ${inspeccion.codigo} aún no está cerrada: no puede tener documento`);
    }
    const vinculado = await this.repo.buscarPorInspeccion(inspeccionId, contexto);
    if (vinculado) {
      throw new ConflictException(`La inspección ${inspeccion.codigo} ya tiene el documento ${vinculado.codigo}`);
    }
    return inspeccion.proyectoId;
  }
}
