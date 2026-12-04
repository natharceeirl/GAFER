import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { LIMITES_IMAGEN_PLANO } from '@gafer/contracts';
import type { ImagenDelPlano } from '@gafer/contracts';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import { BYTES_FIRMA, esClaveImagenDelPlano, tipoPorFirma } from '../domain/imagen-plano';
import { ALMACEN_IMAGEN_PLANO, AlmacenImagenPlano } from '../domain/ports/almacen-imagen-plano';
import { IMAGEN_PLANO_REPOSITORY, ImagenPlanoRepository } from '../domain/ports/imagen-plano.repository';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';
import { ActorMapa, ConflictoMapaError, ReglaMapaError, verificarPermisoDePlano } from '../domain/registro-visita';
import { LeerImagenPlanoUseCase } from './leer-imagen-plano.usecase';

/** Fecha de hoy (AAAA-MM-DD) con que una imagen nueva queda vigente; se reemplaza en las pruebas. */
export const HOY_IMAGEN_PLANO = Symbol('HOY_IMAGEN_PLANO');

const EXTENSION_ESPERADA = { 'image/png': '.png', 'image/jpeg': '.jpg' } as const;

/**
 * Segundo paso: la imagen ya subida pasa a ser la vigente del plano, como una versión nueva. El servidor no confía
 * en lo que declaró el navegador: lee el archivo del almacenamiento y exige PNG o JPEG reales de hasta 10 MB.
 * Confirmar la misma clave dos veces es idempotente: devuelve la versión ya registrada sin crear otra.
 */
@Injectable()
export class ConfirmarImagenPlanoUseCase {
  constructor(
    @Inject(MAPA_REPOSITORY) private readonly mapa: MapaRepository,
    @Inject(IMAGEN_PLANO_REPOSITORY) private readonly repo: ImagenPlanoRepository,
    @Inject(ALMACEN_IMAGEN_PLANO) private readonly almacen: AlmacenImagenPlano,
    private readonly leer: LeerImagenPlanoUseCase,
    @Optional() @Inject(HOY_IMAGEN_PLANO) private readonly hoy: () => string = () => fechaHoyLima(),
  ) {}

  async ejecutar(planoId: string, clave: string, subidaPor: string, actor?: ActorMapa): Promise<ImagenDelPlano> {
    const plano = await this.mapa.buscarPlano(planoId);
    if (!plano) throw new NotFoundException(`Plano ${planoId} no encontrado`);
    if (actor?.cargo === 'TECNICO_OPERADOR') {
      verificarPermisoDePlano(actor, await this.mapa.tieneVisitaActivaComoTitular(plano.proyectoId, actor.id));
    }
    if (!esClaveImagenDelPlano(clave, planoId)) {
      throw new ReglaMapaError('La clave no corresponde a una imagen subida para este plano: pida una URL de subida nueva');
    }

    const existente = (await this.repo.versiones(planoId)).find((v) => v.storageKey === clave);
    if (existente) return this.leer.describir(existente);

    const archivo = await this.almacen.leerInicio(clave, BYTES_FIRMA);
    if (!archivo) throw new ReglaMapaError('La imagen no se subió al almacenamiento: vuelva a subirla');
    if (archivo.tamanoBytes > LIMITES_IMAGEN_PLANO.maxBytes) throw new ReglaMapaError('La imagen del plano no puede superar 10 MB');
    const tipo = tipoPorFirma(archivo.inicio);
    if (!tipo || !clave.toLowerCase().endsWith(EXTENSION_ESPERADA[tipo])) {
      throw new ReglaMapaError('El archivo subido no es una imagen PNG o JPEG válida');
    }

    try {
      const version = await this.repo.agregarVersion(planoId, {
        storageKey: clave,
        contentType: tipo,
        tamanoBytes: archivo.tamanoBytes,
        vigenteDesde: this.hoy(),
        subidaPor,
      });
      return this.leer.describir(version);
    } catch (error) {
      if (error instanceof ConflictoMapaError) {
        const concurrente = (await this.repo.versiones(planoId)).find((v) => v.storageKey === clave);
        if (concurrente) return this.leer.describir(concurrente);
      }
      throw error;
    }
  }
}
