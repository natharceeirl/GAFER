import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import {
  CumplimientoRecomendacion,
  RECOMENDACIONES_CLIENTE_REPOSITORY,
  RecomendacionCliente,
  RecomendacionesClienteRepository,
  RegistroRecomendaciones,
} from '../domain/ports/recomendaciones-cliente.repository';

function normalizar(texto: string): string {
  return texto.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function agrupar(registros: RegistroRecomendaciones[]) {
  const grupos = new Map<string, { texto: string; ultimaFecha: string; inspecciones: Set<string> }>();
  for (const { textos, fecha, inspeccionId } of registros) {
    for (const valor of Array.isArray(textos) ? textos : [textos]) {
      if (typeof valor !== 'string') continue;
      const texto = valor.trim();
      if (!texto) continue;

      const clave = normalizar(texto);
      const grupo = grupos.get(clave);
      if (!grupo) {
        grupos.set(clave, { texto, ultimaFecha: fecha, inspecciones: new Set([inspeccionId]) });
        continue;
      }
      grupo.inspecciones.add(inspeccionId);
      if (fecha > grupo.ultimaFecha) {
        grupo.texto = texto;
        grupo.ultimaFecha = fecha;
      }
    }
  }
  return new Map([...grupos].map(([clave, { texto, ultimaFecha, inspecciones }]) => [
    clave,
    { texto, veces: inspecciones.size, ultimaFecha },
  ]));
}

function cumplimientoGuardado(valor: unknown): CumplimientoRecomendacion {
  const datos = valor as Partial<CumplimientoRecomendacion> | null | undefined;
  const cumplida = datos?.cumplida === true;
  return {
    cumplida,
    fechaCumplimiento: cumplida && typeof datos?.fechaCumplimiento === 'string' ? datos.fechaCumplimiento : null,
    marcadoPor: cumplida && typeof datos?.marcadoPor === 'string' ? datos.marcadoPor : null,
  };
}

@Injectable()
export class RecomendacionesClienteUseCase {
  constructor(
    @Inject(RECOMENDACIONES_CLIENTE_REPOSITORY) private readonly repo: RecomendacionesClienteRepository,
    @Optional() private readonly auditoria?: AuditoriaService,
  ) {}

  async listar(clienteId: string): Promise<{ items: RecomendacionCliente[] }> {
    const { cumplimientos } = await this.clienteExistente(clienteId);
    const recomendaciones = agrupar(await this.repo.registros(clienteId));
    const items = Array.from(recomendaciones, ([clave, recomendacion]) => ({
      ...recomendacion,
      ...cumplimientoGuardado(Object.hasOwn(cumplimientos, clave) ? cumplimientos[clave] : undefined),
    }));
    items.sort((a, b) => b.ultimaFecha.localeCompare(a.ultimaFecha) || a.texto.localeCompare(b.texto, 'es'));
    return { items };
  }

  async actualizarCumplimiento(
    clienteId: string,
    { texto, cumplida }: { texto: string; cumplida: boolean },
    actor: { id: string; usuario: string; cargo: string },
  ): Promise<RecomendacionCliente> {
    const { cumplimientos } = await this.clienteExistente(clienteId);
    const clave = normalizar(texto);
    const recomendacion = agrupar(await this.repo.registros(clienteId)).get(clave);
    if (!recomendacion) throw new NotFoundException('Recomendación no encontrada para el cliente');

    const cumplimiento = {
      cumplida,
      fechaCumplimiento: cumplida ? fechaHoyLima() : null,
      marcadoPor: cumplida ? actor.usuario : null,
    };
    if (!await this.repo.guardarCumplimiento(clienteId, clave, cumplimiento)) {
      throw new NotFoundException(`Cliente ${clienteId} no encontrado`);
    }
    // Spec §8.4: quién marcó (o reabrió) la recomendación, con el valor anterior y el nuevo.
    await this.auditoria?.registrarEvento({
      actorId: actor.id,
      actorUsuario: actor.usuario,
      actorRol: actor.cargo,
      modulo: 'MANTENIMIENTO',
      accion: cumplida ? 'MARCAR_RECOMENDACION_CUMPLIDA' : 'REABRIR_RECOMENDACION',
      entidad: 'cliente',
      entidadId: clienteId,
      payloadAnterior: { ...cumplimientoGuardado(Object.hasOwn(cumplimientos, clave) ? cumplimientos[clave] : undefined) },
      payloadNuevo: cumplimiento,
      detalles: { recomendacion: recomendacion.texto },
    });
    return { ...recomendacion, ...cumplimiento };
  }

  private async clienteExistente(clienteId: string) {
    const cliente = await this.repo.cliente(clienteId);
    if (!cliente) throw new NotFoundException(`Cliente ${clienteId} no encontrado`);
    return cliente;
  }
}
