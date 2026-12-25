import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { inspeccionDeClaveEvidencia, type ContenidoInforme, type ImagenInforme } from '@gafer/contracts';
import { tipoImagenFirma } from '../domain/firma-imagen';
import { DATOS_CONTENIDO_INFORME, DatosContenidoInformePort } from '../domain/ports/contenido-informe.port';
import { EVIDENCIAS_INSPECCION, EvidenciasInspeccionPort } from '../domain/ports/evidencias-inspeccion.port';
import { ALMACEN_PDF, AlmacenPdfPort } from '../domain/ports/pdf.ports';

@Injectable()
export class LeerContenidoInformeUseCase {
  constructor(
    @Inject(DATOS_CONTENIDO_INFORME) private readonly datos: DatosContenidoInformePort,
    @Inject(EVIDENCIAS_INSPECCION) private readonly evidencias: EvidenciasInspeccionPort,
    @Inject(ALMACEN_PDF) private readonly almacen: AlmacenPdfPort,
  ) {}

  private async documento(id: string) {
    const doc = await this.datos.documentoParaContenido(id);
    if (!doc) throw new NotFoundException('Documento no encontrado');
    if (!doc.inspeccion_id) throw new NotFoundException('El documento no tiene una inspección vinculada');
    return { inspeccionId: doc.inspeccion_id, firmaCliente: doc.firma_cliente };
  }

  async ejecutar(id: string): Promise<ContenidoInforme> {
    const { inspeccionId, firmaCliente } = await this.documento(id);
    const registradas = await this.evidencias.listar(inspeccionId);
    const { contenido, firmas } = await this.datos.cargarContenido(inspeccionId, firmaCliente, registradas, id);
    const imagenes: ImagenInforme[] = registradas.filter((e) => e.tipo === 'PHOTO').map((e, i) => ({
      id: e.id,
      tipo: 'PHOTO',
      etiqueta: `Foto ${i + 1}`,
      capturadaEn: e.capturadaEn,
      pendiente: e.recibidaEn === null,
    }));
    for (const { id, etiqueta, bytes, evidencia } of firmas) {
      if (bytes || evidencia?.recibidaEn === null) {
        imagenes.push({ id, etiqueta, tipo: 'SIGNATURE', capturadaEn: evidencia?.capturadaEn ?? null, pendiente: !bytes });
      }
    }
    for (const e of registradas) {
      if (e.tipo !== 'SIGNATURE' || e.recibidaEn !== null || firmas.some((f) => f.evidencia?.id === e.id)) continue;
      imagenes.push({
        id: e.id,
        tipo: 'SIGNATURE',
        etiqueta: 'Firma sincronizada',
        capturadaEn: e.capturadaEn,
        pendiente: true,
        soloPendiente: true,
      });
    }
    return { ...contenido, imagenes };
  }

  async archivo(id: string, evidenciaId: string) {
    const { inspeccionId, firmaCliente } = await this.documento(id);
    const registradas = await this.evidencias.listar(inspeccionId);
    let bytes: Buffer | null | undefined;
    if (['firma-cliente', 'firma-tecnico', 'firma-supervisor'].includes(evidenciaId)) {
      const firmas = await this.datos.firmasParaContenido(inspeccionId, firmaCliente, registradas);
      bytes = firmas.find((firma) => firma.id === evidenciaId)?.bytes;
    } else {
      const evidencia = registradas.find((e) => e.id === evidenciaId && (e.tipo === 'PHOTO' || e.tipo === 'SIGNATURE'));
      if (!evidencia) throw new NotFoundException('La evidencia no pertenece a la inspección de este documento');
      const origen = inspeccionDeClaveEvidencia(evidencia.storageKey);
      if (origen !== null && origen !== inspeccionId.toLowerCase()) throw new NotFoundException('La evidencia no pertenece a la inspección de este documento');
      bytes = await this.almacen.obtener(evidencia.storageKey);
    }
    if (!bytes) throw new NotFoundException('La imagen de la evidencia aún no está disponible');
    const tipo = tipoImagenFirma(bytes);
    if (!tipo) throw new NotFoundException('La evidencia no contiene una imagen PNG o JPEG válida');
    return { bytes, tipo };
  }
}
