import type { PresentacionReporteRoedores, ReporteRoedores } from '@gafer/contracts';
import type { ReporteRoedoresOrigenPort } from '../domain/ports/reporte-roedores.port';

/** Presentación de un reporte nuevo: la leyenda de GAFER (tipo y estado) y, salvo que se pida lo contrario, el aura. */
export function presentacionReporteRoedores(incluirAura?: boolean): PresentacionReporteRoedores {
  return { marcador: 'TIPO_Y_ESTADO', aura: incluirAura ?? true };
}

/**
 * Datos del reporte de roedores tal como se congelan: el mapa murino actual del proyecto al cierre de la visita (mismo
 * cálculo que la web) con su presentación. Lo usan la creación del reporte (GAF-63) y su regeneración (spec §4), para
 * que un reporte regenerado sea idéntico a uno creado en ese momento.
 */
export async function congelarReporteRoedores(
  origen: ReporteRoedoresOrigenPort,
  proyectoId: string,
  visitaId: string | undefined,
  presentacion: PresentacionReporteRoedores,
): Promise<{ clienteId: string; reporte: ReporteRoedores }> {
  const armado = await origen.armar(proyectoId, visitaId);
  return { clienteId: armado.clienteId, reporte: { ...armado.reporte, presentacion } };
}
