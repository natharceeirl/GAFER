import type { TipoImagenPlano } from '@gafer/contracts';

/**
 * Imagen de fondo de un plano (GAF-101): reglas puras, sin acceso a datos ni framework.
 *
 * Decisión de historial (regla de GAF-62, "cada visita se ve como fue ese día"): la imagen del plano se versiona.
 * Reemplazarla agrega una versión nueva con otra clave, así que el archivo anterior nunca se sobrescribe. Cada versión
 * guarda dónde quedaron las estaciones sobre ella (posición relativa, 0 a 1). Una visita se ve con la última versión
 * subida hasta el día de la visita; las visitas anteriores a la primera imagen se ven con la primera. Solo la versión
 * vigente admite mover estaciones: las anteriores quedan congeladas. Al leer una visita, la estación que no se ubicó en
 * su versión toma su lugar en otra (`ubicacionesParaVersion`), sin escribir en las versiones guardadas.
 */

const EXTENSION: Record<TipoImagenPlano, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** Clave de una subida: siempre nueva (`id` al azar), para que una imagen anterior nunca se sobrescriba. */
export function claveImagenPlano(planoId: string, tipo: TipoImagenPlano, id: string): string {
  return `planos/${planoId}/${id}.${EXTENSION[tipo]}`;
}

/** La clave es de una imagen de ese plano generada por el servidor (sin saltos de carpeta). */
export function esClaveImagenDelPlano(clave: string, planoId: string): boolean {
  return new RegExp(`^planos/${planoId}/${UUID}\\.(png|jpg)$`, 'i').test(clave);
}

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const FIRMA_JPEG = [0xff, 0xd8, 0xff];

/** Bytes del inicio del archivo que bastan para reconocer el formato. */
export const BYTES_FIRMA = FIRMA_PNG.length;

const empiezaCon = (bytes: Uint8Array, firma: number[]) => bytes.length >= firma.length && firma.every((b, i) => bytes[i] === b);

/** Formato real de la imagen según sus primeros bytes; `null` si no es PNG ni JPEG. */
export function tipoPorFirma(inicio: Uint8Array): TipoImagenPlano | null {
  if (empiezaCon(inicio, FIRMA_PNG)) return 'image/png';
  if (empiezaCon(inicio, FIRMA_JPEG)) return 'image/jpeg';
  return null;
}

/** Versión de la imagen con que se ve una visita del día `fecha` (AAAA-MM-DD); `null` si el plano no tiene imagen. */
export function versionParaFecha(versiones: readonly { version: number; vigenteDesde: string }[], fecha: string): number | null {
  if (versiones.length === 0) return null;
  const orden = [...versiones].sort((a, b) => a.version - b.version);
  const vigentes = orden.filter((v) => v.vigenteDesde <= fecha);
  return (vigentes[vigentes.length - 1] ?? orden[0]).version;
}

interface UbicacionGuardada {
  estacionId: string;
  posicion: { x: number; y: number };
}

/** Ubicación con que se dibuja una estación sobre una versión; `posicionHeredada` si se tomó de otra versión. */
export interface UbicacionResuelta extends UbicacionGuardada {
  posicionHeredada?: true;
}

/**
 * Dónde se dibuja cada estación sobre la versión `version` de la imagen. Primero las ubicaciones guardadas en esa
 * versión; una estación que no se ubicó en ella toma la de la versión posterior más cercana que la tenga (así las
 * estaciones ubicadas hoy también aparecen en las visitas anteriores) y, si ninguna posterior la tiene, la de la
 * anterior más cercana. Se resuelve al leer: las versiones guardadas no cambian.
 */
export function ubicacionesParaVersion(
  version: number,
  porVersion: ReadonlyArray<{ version: number; ubicaciones: readonly UbicacionGuardada[] }>,
): UbicacionResuelta[] {
  const copia = (u: UbicacionGuardada) => ({ estacionId: u.estacionId, posicion: { x: u.posicion.x, y: u.posicion.y } });
  const propias = porVersion.filter((v) => v.version === version).flatMap((v) => v.ubicaciones);
  const posteriores = porVersion.filter((v) => v.version > version).sort((a, b) => a.version - b.version);
  const anteriores = porVersion.filter((v) => v.version < version).sort((a, b) => b.version - a.version);

  const resultado: UbicacionResuelta[] = propias.map(copia);
  const vistas = new Set(resultado.map((u) => u.estacionId));
  for (const otra of [...posteriores, ...anteriores]) {
    for (const u of otra.ubicaciones) {
      if (vistas.has(u.estacionId)) continue;
      vistas.add(u.estacionId);
      resultado.push({ ...copia(u), posicionHeredada: true });
    }
  }
  return resultado;
}
