import { Insumo } from '../../domain/insumo';
import { InsumoResponseDto } from './mantenimiento-response.dto';

/** Respuesta única de los endpoints de insumo: alta, consulta, lista y edición devuelven los mismos campos. */
export function insumoAResponse(insumo: Insumo): InsumoResponseDto {
  return {
    id: insumo.id,
    nombreComercial: insumo.nombreComercial,
    registroDigesa: insumo.registroDigesa,
    principioActivo: insumo.principioActivo,
    presentacion: insumo.presentacion,
    unidadMedida: insumo.unidadMedida,
    concentracion: insumo.concentracion,
    dosisEstandar: insumo.dosisEstandar,
    fichaTecnicaKey: insumo.fichaTecnicaKey,
    hojaMsdsKey: insumo.hojaMsdsKey,
    resolucionKey: insumo.resolucionKey,
    proveedor: insumo.proveedor,
    resolucionRegistro: insumo.resolucionRegistro,
    fechaVencimientoRegistro: insumo.fechaVencimientoRegistro,
    categoriaToxicologica: insumo.categoriaToxicologica,
    antidoto: insumo.antidoto,
    periodoReingreso: insumo.periodoReingreso,
    ingredientesActivos: insumo.ingredientesActivos.map((i) => ({ ...i })),
    formulacion: insumo.formulacion,
    grupoQuimico: insumo.grupoQuimico,
    modoAccion: insumo.modoAccion,
    claseUso: insumo.claseUso,
    titularRegistro: insumo.titularRegistro,
    presentacionesComerciales: [...insumo.presentacionesComerciales],
    estado: insumo.getEstado(),
    createdAt: insumo.creadoEn?.toISOString() ?? null,
  };
}
