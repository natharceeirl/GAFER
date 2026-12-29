import { faltantesCeboDe, resolverTipoDispositivo, tipoEstacionDe } from '@gafer/contracts';
import type { CargoPersonal, EstacionVisitaEntrada } from '@gafer/contracts';
import { EstacionEnMapa, EventoEstacion, LIMITES_MAPA, Punto } from './mapa';

/** Datos que no cumplen las reglas del mapa (§5.1 a §5.3): responde 400. */
export class ReglaMapaError extends Error {}

/** Se superó la capacidad de planos o de estaciones (§5.1): responde 409. */
export class LimiteMapaExcedidoError extends Error {}

/** El usuario no puede escribir el mapa de esa visita (por ejemplo, un Técnico en la visita de otro titular): responde 403. */
export class PermisoMapaError extends Error {}

/** Quién registra el mapa: su id de personal y su cargo. */
export interface ActorMapa {
  id: string;
  cargo: CargoPersonal;
}

/**
 * Administrador y Supervisor registran el mapa de cualquier visita. Un Técnico, el de una visita de la que es titular,
 * el de una visita sin titular (cualquier técnico activo la atiende, spec v6) o el de una visita en cuya inspección ya
 * participa. Es la misma regla con que se abre la inspección (GAF-104). Registrar no cambia el titular de la visita.
 */
export function verificarPermisoDeRegistro(actor: ActorMapa, tecnicoTitularId: string | null, participa: boolean): void {
  if (!requiereParticipar(actor, tecnicoTitularId) || participa) return;
  throw new PermisoMapaError(
    'La visita está asignada a otro técnico: su mapa lo registra el técnico titular o quien participa en su inspección',
  );
}

/** ¿El permiso depende de que la persona participe en la inspección? Solo el Técnico en la visita de otro titular. */
export function requiereParticipar(actor: ActorMapa, tecnicoTitularId: string | null): boolean {
  return actor.cargo === 'TECNICO_OPERADOR' && tecnicoTitularId !== null && tecnicoTitularId !== actor.id;
}

/**
 * Administrador y Supervisor gestionan planos e imágenes de cualquier proyecto; un Técnico, solo si es titular de
 * al menos una visita del proyecto que aún no esté en revisión
 * o si la sede tiene un servicio contratado activo (visita al vuelo, GAF-114).
 */
export function verificarPermisoDePlano(actor: ActorMapa, puedeGestionarPlanos: boolean): void {
  if (actor.cargo !== 'TECNICO_OPERADOR') return;
  if (!puedeGestionarPlanos) {
    throw new PermisoMapaError('Solo un técnico titular de una visita activa o con un servicio activo en la sede puede gestionar sus planos');
  }
}

/** La operación choca con el estado actual del mapa (por ejemplo, reescribir el pasado): responde 409. */
export class ConflictoMapaError extends Error {}

const mismoPunto = (a: Punto, b: Punto) => a.x === b.x && a.y === b.y;

/**
 * `fecha` es la de la visita: queda como fecha de cada inspección.
 * Convierte lo que el técnico declara en una visita en los eventos que se guardan, aplicando las reglas del mapa
 * contra el estado en que quedó el plano en la visita anterior (`previo`):
 *  - hasta 100 estaciones por plano, sin ids ni números repetidos;
 *  - la visita de instalación no inspecciona (el aura se evalúa desde la siguiente) ni reubica;
 *  - una estación ya instalada se inspecciona en cada visita y conserva su número; su tipo de dispositivo puede cambiar
 *    (GAF-102: el técnico lo corrige o cambia el dispositivo) y se guarda con la visita;
 *  - cambiar de lugar exige marcar `reubicada`; el servidor guarda de dónde vino;
 *  - una estación que no figura se considera retirada.
 */
export function construirEventos(
  planoId: string,
  fecha: string,
  previo: readonly EstacionEnMapa[],
  entradas: readonly EstacionVisitaEntrada[],
): EventoEstacion[] {
  if (entradas.length > LIMITES_MAPA.estacionesPorPlano) {
    throw new LimiteMapaExcedidoError(`Un plano admite hasta ${LIMITES_MAPA.estacionesPorPlano} estaciones`);
  }

  if (entradas.length === 0) throw new ReglaMapaError('La visita debe registrar al menos una estación');

  const ids = new Set<string>();
  const numeros = new Set<number>();
  for (const e of entradas) {
    if (ids.has(e.estacionId)) throw new ReglaMapaError(`La estación ${e.estacionId} está repetida en la visita`);
    if (numeros.has(e.numero)) throw new ReglaMapaError(`El número ${e.numero} está repetido en el plano`);
    ids.add(e.estacionId);
    numeros.add(e.numero);
  }

  const previas = new Map(previo.map((p) => [p.estacion.id, p]));

  return entradas.map((e): EventoEstacion => {
    const anterior = previas.get(e.estacionId);
    // Siempre hay tipo: `tipoEstacion` es obligatorio en la entrada.
    const tipoDispositivo = resolverTipoDispositivo(e, anterior?.estacion.tipoDispositivo)!;
    const tipos = { tipoDispositivo, tipoEstacion: tipoEstacionDe(tipoDispositivo) };

    if (e.instalada) {
      if (anterior) throw new ReglaMapaError(`La estación ${e.numero} ya está instalada en el plano`);
      if (e.inspeccion) throw new ReglaMapaError(`La estación ${e.numero} se instala en esta visita: no se inspecciona hasta la siguiente`);
      if (e.reubicada) throw new ReglaMapaError(`La estación ${e.numero} se instala en esta visita: no se puede reubicar`);
      return {
        estacionId: e.estacionId,
        numero: e.numero,
        planoId,
        ...tipos,
        posicion: e.posicion,
        instalada: true,
        reubicadaDesde: null,
        inspeccion: null,
      };
    }

    if (!anterior) throw new ReglaMapaError(`La estación ${e.numero} no está instalada en el plano: márquela como instalada`);
    if (!e.inspeccion) throw new ReglaMapaError(`La estación ${e.numero} debe registrar la inspección de la visita`);
    const faltaCebo = faltantesCeboDe(tipoDispositivo, e.inspeccion);
    if (faltaCebo.length > 0) {
      throw new ReglaMapaError(`La estación ${e.numero} es de cebo raticida: faltan ${faltaCebo.join(', ')}`);
    }
    if (anterior.estacion.numero !== e.numero) throw new ReglaMapaError(`La estación ${e.estacionId} no puede cambiar de número`);

    const seMovio = !mismoPunto(anterior.posicion, e.posicion);
    if (e.reubicada && !seMovio) throw new ReglaMapaError(`La estación ${e.numero} está marcada como reubicada pero queda en la misma posición`);
    if (seMovio && !e.reubicada) throw new ReglaMapaError(`La estación ${e.numero} cambió de posición: debe marcarse como reubicada`);

    return {
      estacionId: e.estacionId,
      numero: e.numero,
      planoId,
      ...tipos,
      posicion: e.posicion,
      instalada: false,
      reubicadaDesde: e.reubicada ? anterior.posicion : null,
      inspeccion: { ...e.inspeccion, fecha },
    };
  });
}

/** Clave para ordenar visitas de un proyecto en el tiempo: fecha, hora e id como desempate estable. */
export function claveDeOrden(fecha: string, hora: string, id: string): string {
  return `${fecha}T${hora}#${id}`;
}
