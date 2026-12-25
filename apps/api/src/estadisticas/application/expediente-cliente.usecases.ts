import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CarpetaClienteResponse, HistorialServiciosQuery, HistorialServiciosResponse, rutaCarpetaDocumento } from '@gafer/contracts';
import { EXPEDIENTE_CLIENTE_REPOSITORY, ExpedienteClienteRepository } from '../domain/ports/expediente-cliente.repository';

async function clienteExistente(repo: ExpedienteClienteRepository, clienteId: string): Promise<{ codigoCorto: string }> {
  const cliente = await repo.cliente(clienteId);
  if (!cliente) throw new NotFoundException(`Cliente ${clienteId} no encontrado`);
  return cliente;
}

/** Spec §1 y §3: historial acumulativo de servicios del cliente, paginado y ordenado por fecha o por servicio. */
@Injectable()
export class ObtenerHistorialServiciosUseCase {
  constructor(@Inject(EXPEDIENTE_CLIENTE_REPOSITORY) private readonly repo: ExpedienteClienteRepository) {}

  async ejecutar(clienteId: string, consulta: HistorialServiciosQuery): Promise<HistorialServiciosResponse> {
    await clienteExistente(this.repo, clienteId);
    const { total, items } = await this.repo.historial(clienteId, consulta);
    return { total, limit: consulta.limit, offset: consulta.offset, orden: consulta.orden, items };
  }
}

/** Spec §3: carpeta de PDF del cliente con la estructura CLIENTE / PROYECTO / SERVICIO / AÑO. */
@Injectable()
export class ObtenerCarpetaClienteUseCase {
  constructor(@Inject(EXPEDIENTE_CLIENTE_REPOSITORY) private readonly repo: ExpedienteClienteRepository) {}

  async ejecutar(clienteId: string): Promise<CarpetaClienteResponse> {
    const { codigoCorto } = await clienteExistente(this.repo, clienteId);
    const documentos = await this.repo.carpeta(clienteId);
    return {
      clienteId,
      codigoCorto,
      documentos: documentos.map((d) => ({
        ...d,
        ruta: rutaCarpetaDocumento({ cliente: codigoCorto, proyecto: d.proyectoNombre, tipoServicio: d.tipoServicio, fecha: d.fecha }),
      })),
    };
  }
}
