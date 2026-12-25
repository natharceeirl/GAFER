import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { construirCodigoDocumento, Documento } from '../domain/documento';
import { CLIENTE_CODIGO, ClienteCodigoPort } from '../domain/ports/cliente-codigo.port';
import { ContextoTransaccional, NUMERADOR_CORRELATIVO, NumeradorCorrelativoPort } from '../domain/ports/numerador-correlativo.port';

/** Año calendario en hora de Lima: solo etiqueta el código, nunca reinicia el contador. */
function anioActual(): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date()));
}

/**
 * Spec §2 y §9: el número correlativo se asigna al aprobar (el certificado, al emitirse). Pide el siguiente número al
 * contador atómico de la base de datos dentro de la transacción del llamador: si algo falla después, la transacción se
 * deshace y el número vuelve al contador (sin huecos). Un documento que ya tiene número lo conserva (p. ej. al volver a
 * aprobarlo tras una reapertura).
 */
@Injectable()
export class NumeracionDocumento {
  constructor(
    @Inject(NUMERADOR_CORRELATIVO) private readonly numerador: NumeradorCorrelativoPort,
    @Inject(CLIENTE_CODIGO) private readonly clientes: ClienteCodigoPort,
  ) {}

  /** Código corto del cliente; sin él no hay código que armar. Validarlo antes de pedir el número evita consumirlo. */
  async codigoCliente(clienteId: string, contexto?: ContextoTransaccional): Promise<string> {
    const codigo = await this.clientes.buscarCodigoCorto(clienteId, contexto);
    if (codigo === null) throw new NotFoundException(`Cliente ${clienteId} no encontrado`);
    return codigo;
  }

  async asignarSiFalta(documento: Documento, contexto?: ContextoTransaccional): Promise<void> {
    if (documento.tieneNumero()) return;
    const codigoCliente = await this.codigoCliente(documento.clienteId, contexto);
    const numero = await this.numerador.siguienteNumero(documento.clienteId, documento.tipo, contexto);
    documento.asignarNumero(numero, construirCodigoDocumento({ tipo: documento.tipo, codigoCliente, numero, anio: anioActual() }));
  }
}
