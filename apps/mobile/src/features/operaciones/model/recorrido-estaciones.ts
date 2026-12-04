import { estadoVisitaDe } from '@gafer/contracts';
import type { EstadoVisitaEstacion, InspeccionRegistrada, ItemEstacionPlanilla } from '@gafer/contracts';
import type { EstacionServidor } from './mapa-estaciones';

/** Ancho (dp) desde el cual el recorrido usa dos columnas: plano a la izquierda y panel fijo a la derecha. */
export const ANCHO_MINIMO_TABLET = 768;

export type DisposicionRecorrido = 'celular' | 'tablet';

/** Tablet (>= 768 dp de ancho) o pantalla apaisada: dos columnas. Celular vertical: plano arriba y panel debajo. */
export function disposicionRecorrido(ancho: number, alto: number): DisposicionRecorrido {
  return ancho >= ANCHO_MINIMO_TABLET || ancho > alto ? 'tablet' : 'celular';
}

/**
 * Una estación está revisada en esta visita si el técnico registró algo de ella: el estado físico (que nace vacío y
 * se llena al registrar o al instalar), un consumo/captura, o la marcó sin acceso, extraviada o retirada.
 * El estado "sin actividad" por sí solo no cuenta: es el valor con que nace toda estación.
 */
export function estacionRevisada(est: ItemEstacionPlanilla): boolean {
  return (
    est.estadoFisico !== undefined ||
    est.estado === 'SIN_ACCESO' ||
    est.estado === 'EXTRAVIADA' ||
    est.estado === 'CON_CONSUMO' ||
    Boolean(est.huboConsumo) ||
    Boolean(est.retirada)
  );
}

/** Estaciones del plano (o de toda la visita) que cuentan para el avance; las retiradas ya no están en el plano. */
export function contarRevisadas(estaciones: readonly ItemEstacionPlanilla[]): { revisadas: number; total: number } {
  const vigentes = estaciones.filter((e) => !e.retirada);
  return { revisadas: vigentes.filter(estacionRevisada).length, total: vigentes.length };
}

/**
 * Siguiente estación sin revisar, por número, después de `desde` y volviendo al principio si hace falta. Nunca
 * devuelve `desde`: si es la única pendiente (o no queda ninguna) responde null.
 */
export function siguientePendiente(estaciones: readonly ItemEstacionPlanilla[], desde: number | null): number | null {
  const pendientes = estaciones
    .filter((e) => !e.retirada && !estacionRevisada(e) && e.numero !== desde)
    .map((e) => e.numero)
    .sort((a, b) => a - b);
  if (pendientes.length === 0) return null;
  if (desde === null) return pendientes[0];
  return pendientes.find((n) => n > desde) ?? pendientes[0];
}

export interface EntradaHistorial {
  /** "12/10" (día/mes). */
  fecha: string;
  estado: EstadoVisitaEstacion;
  /** "sin consumo", "50%", "con captura", "sin acceso", "extraviada", "cambio de cebo". */
  texto: string;
}

function fechaCorta(fecha: string): string {
  const [, mes, dia] = fecha.split('-');
  return mes && dia ? `${dia}/${mes}` : fecha;
}

/** Las últimas `cantidad` inspecciones (de la más antigua a la más reciente) listas para mostrar con su color. */
export function historialReciente(
  historial: readonly InspeccionRegistrada[] | undefined,
  cantidad = 3,
): EntradaHistorial[] {
  if (!historial || historial.length === 0) return [];
  return [...historial]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .slice(-cantidad)
    .map((i) => {
      const estado = estadoVisitaDe({
        huboConsumo: i.huboConsumo,
        estadoFisico: i.estadoFisico,
        estadoEstacion: i.estadoEstacion,
      });
      let texto: string;
      if (estado === 'SIN_INSPECCION') texto = i.estadoEstacion === 'EXTRAVIADA' ? 'extraviada' : 'sin acceso';
      else if (estado === 'CON_ACTIVIDAD') texto = i.porcentajeConsumo ? `${i.porcentajeConsumo}%` : 'con captura';
      else if (estado === 'CAMBIO_CEBO') texto = 'cambio de cebo';
      else texto = 'sin consumo';
      return { fecha: fechaCorta(i.fecha), estado, texto };
    });
}

/**
 * Monitoreo: estaciones del plano en el servidor que la visita aún no tiene y se pueden dibujar (con lugar). Se
 * comparan solo por número: la planilla es una sola y su numeración no se repite entre planos. Es idempotente: tras
 * vincularlas dejan de figurar aquí, y una estación retirada del borrador sigue en él, así que no vuelve a aparecer.
 */
export function estacionesParaVincular(
  borrador: readonly ItemEstacionPlanilla[],
  servidor: readonly EstacionServidor[],
): EstacionServidor[] {
  const usados = new Set(borrador.map((e) => e.numero));
  return servidor.filter((s) => s.posicion !== null && !usados.has(s.numero));
}
