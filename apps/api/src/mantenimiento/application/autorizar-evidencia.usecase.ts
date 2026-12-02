import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { inspeccionDeClaveEvidencia } from '@gafer/contracts';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { INSPECCION_EVIDENCIA_PORT, InspeccionEvidenciaPort } from '../domain/ports/inspeccion-evidencia.port';

/**
 * Quién puede pedir URLs firmadas de evidencias de campo. El Administrador usa claves libres (fichas, MSDS,
 * documentos). El técnico solo trabaja con fotos y firmas `inspections/INS_<id>/...` de inspecciones donde participa:
 * sube mientras la inspección está abierta y lee también después del cierre.
 */
@Injectable()
export class AutorizarEvidenciaUseCase {
  constructor(@Inject(INSPECCION_EVIDENCIA_PORT) private readonly inspecciones: InspeccionEvidenciaPort) {}

  async paraSubir(clave: string, usuario?: TokenPayload): Promise<void> {
    if (usuario?.cargo !== 'TECNICO_OPERADOR') return;
    const inspeccion = await this.inspeccionDelTecnico(
      clave,
      usuario.id,
      'Un técnico solo puede subir fotos o firmas con la clave inspections/INS_<id>/photos|signatures/<archivo> de una inspección donde participa',
    );
    // Abierta: un borrador, o una inspección devuelta al técnico para corregir (OBSERVADO, GAF-48).
    if (inspeccion.estado !== 'BORRADOR' && inspeccion.estado !== 'OBSERVADO') {
      throw new ForbiddenException('La inspección ya está cerrada: no admite nuevas evidencias');
    }
  }

  async paraDescargar(clave: string, usuario?: TokenPayload): Promise<void> {
    if (usuario?.cargo !== 'TECNICO_OPERADOR') return;
    await this.inspeccionDelTecnico(
      clave,
      usuario.id,
      'Un técnico solo puede descargar fotos o firmas de inspecciones donde participa',
    );
  }

  private async inspeccionDelTecnico(clave: string, tecnicoId: string, mensaje: string) {
    const inspeccionId = inspeccionDeClaveEvidencia(clave);
    const inspeccion = inspeccionId ? await this.inspecciones.buscar(inspeccionId) : null;
    if (!inspeccion || !inspeccion.participantes.includes(tecnicoId)) {
      throw new ForbiddenException(mensaje);
    }
    return inspeccion;
  }
}
