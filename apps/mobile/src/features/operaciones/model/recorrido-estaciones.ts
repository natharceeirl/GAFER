import { estadoVisitaDe } from '@gafer/contracts';
import type { EstadoVisitaEstacion, InspeccionRegistrada, ItemEstacionPlanilla } from '@gafer/contracts';
import { claveEstacion } from './estaciones-drt';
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
 * Siguiente estación sin revisar (su clave), recorriendo el plano de `desde` por número. Al llegar al final del
 * plano pasa al siguiente plano con pendientes (en el orden de `ordenPlanos`; las estaciones sin plano van al final)
 * y, si ya no queda ninguno, vuelve al principio del plano actual. Nunca devuelve `desde`: si es la única pendiente
 * (o no queda ninguna) responde null. Sin `desde` empieza por el primer plano con pendientes.
 * `planoActivo` (el plano que el técnico tiene a la vista; '' = sin plano): si `desde` es de otro plano, el recorrido
 * parte del plano activo, para que coincida con el "Faltan N" que se muestra.
 */
export function siguientePendiente(
  estaciones: readonly ItemEstacionPlanilla[],
  desde: string | null,
  ordenPlanos: readonly string[] = [],
  planoActivo?: string,
): string | null {
  const pendientes = estaciones.filter((e) => !e.retirada && !estacionRevisada(e) && claveEstacion(e) !== desde);
  if (pendientes.length === 0) return null;
  const planoDe = (e: ItemEstacionPlanilla) => e.planoId ?? '';
  let grupos = [...new Set([...ordenPlanos, ...estaciones.map(planoDe)])].filter((g) => g !== '');
  if (estaciones.some((e) => planoDe(e) === '')) grupos.push('');
  const deEn = (grupo: string) => pendientes.filter((e) => planoDe(e) === grupo).sort((a, b) => a.numero - b.numero);
  const real = desde === null ? undefined : estaciones.find((e) => claveEstacion(e) === desde);
  const actual = real && (planoActivo === undefined || planoDe(real) === planoActivo) ? real : undefined;
  if (!actual) {
    if (planoActivo !== undefined && grupos.includes(planoActivo)) grupos = [planoActivo, ...grupos.filter((g) => g !== planoActivo)];
    for (const g of grupos) {
      const lista = deEn(g);
      if (lista.length > 0) return claveEstacion(lista[0]);
    }
    return null;
  }
  const grupoActual = planoDe(actual);
  const despues = deEn(grupoActual).find((e) => e.numero > actual.numero);
  if (despues) return claveEstacion(despues);
  const i = grupos.indexOf(grupoActual);
  for (let k = 1; k < grupos.length; k++) {
    const lista = deEn(grupos[(i + k) % grupos.length]);
    if (lista.length > 0) return claveEstacion(lista[0]);
  }
  const inicio = deEn(grupoActual)[0];
  return inicio ? claveEstacion(inicio) : null;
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

/**
 * Fecha (DD/MM/AAAA) de la última inspección con reposición de cebo (requisito 11), del historial que trae el mapa;
 * `null` si no hay ninguna.
 */
export function ultimaReposicion(historial: readonly InspeccionRegistrada[] | undefined): string | null {
  const repuestas = (historial ?? []).filter((i) => (i.cantidadReposicion ?? i.cantidadRepuesta ?? 0) > 0);
  if (repuestas.length === 0) return null;
  const ultima = repuestas.reduce((a, b) => (b.fecha > a.fecha ? b : a));
  const [anio, mes, dia] = ultima.fecha.split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : ultima.fecha;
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
 * Estaciones del plano en el servidor que la visita aún no tiene, también las que no tienen lugar en la imagen vigente
 * (el servidor exige que lleguen todas; sin lugar nuevo conserva el que tenían). Se
 * comparan por plano y número: la numeración es por plano, así que el 2 de Planta y el 2 de Almacén son distintas.
 * Es idempotente: tras vincularlas dejan de figurar aquí, y una estación retirada del borrador sigue en él, así que
 * no vuelve a aparecer.
 */
export function estacionesParaVincular(
  borrador: readonly ItemEstacionPlanilla[],
  servidor: readonly EstacionServidor[],
  planoId: string,
): EstacionServidor[] {
  const usados = new Set(borrador.filter((e) => e.planoId === planoId).map((e) => e.numero));
  return servidor.filter((s) => !usados.has(s.numero));
}
