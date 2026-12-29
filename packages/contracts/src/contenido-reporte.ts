import { z } from 'zod';
import { FechaSchema } from './comun';
import { ContenidoInformeSchema } from './contenido-informe';
import { EstadisticasReporteRoedoresSchema, PlanoReporteRoedoresSchema, ReporteRoedoresSchema } from './reporte-roedores';

/**
 * Contenido del Reporte de Inspección de Roedores tal como lo imprime su PDF (`GET /documentos/:id/contenido-reporte`):
 * las estaciones congeladas al crearlo (sin la geometría ni las claves de las imágenes de los planos) y lo registrado en
 * la visita, con las correcciones hechas en el informe de esa visita.
 */
export const ContenidoReporteRoedoresSchema = ReporteRoedoresSchema.pick({
  fechaVisita: true,
  periodo: true,
  planosSinRegistro: true,
  presentacion: true,
}).extend({
  planos: z.array(PlanoReporteRoedoresSchema.pick({ planoId: true, nombre: true, estaciones: true, resumen: true })),
  /** Falta en los reportes congelados antes de las estadísticas. */
  estadisticas: EstadisticasReporteRoedoresSchema.pick({
    visitaAcumulada: true,
    porZona: true,
    insumos: true,
    cumplimiento: true,
  }).optional(),
  /** Lo registrado en la inspección de la visita; `null` si la visita no tiene inspección. */
  visita: ContenidoInformeSchema.nullable(),
  /** Recomendaciones de visitas anteriores que se repiten y no figuran como cumplidas. */
  accionesPendientes: z.array(
    z.object({ recomendacion: z.string(), desde: FechaSchema, visitas: z.number().int().positive() }),
  ),
});
export type ContenidoReporteRoedores = z.infer<typeof ContenidoReporteRoedoresSchema>;
