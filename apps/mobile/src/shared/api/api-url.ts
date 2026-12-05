/**
 * Resolución de la URL base de la API a partir de EXPO_PUBLIC_API_URL.
 *
 * - Expo inserta EXPO_PUBLIC_API_URL al empaquetar: en desarrollo sale del `.env` local y en los
 *   builds de EAS del bloque `env` del perfil en `eas.json`.
 * - No existe URL de respaldo en el código: sin URL configurada la app muestra una pantalla de error.
 * - En release (sin __DEV__) se exige HTTPS, porque Android bloquea el tráfico HTTP en esos builds,
 *   y se rechaza el dominio de ejemplo de `eas.json` si no se reemplazó.
 */

/** Dominio reservado (RFC 2606) que nunca resuelve: se usa cuando la configuración es inválida. */
export const URL_API_NO_CONFIGURADA = 'https://api-no-configurada.invalid';

export type ResultadoApiUrl = { ok: true; url: string } | { ok: false; motivo: string };

export interface EntradaApiUrl {
  /** Valor crudo de EXPO_PUBLIC_API_URL. */
  valor: string | undefined;
  /** true en builds de desarrollo (__DEV__). */
  esDesarrollo: boolean;
}

// esquema://host[:puerto][/ruta], sin credenciales ni espacios.
const PATRON_URL = /^(https?):\/\/([a-z0-9.-]+)(:\d{1,5})?(\/[^\s?#]*)?$/i;

const DOMINIOS_DE_EJEMPLO = /(^|\.)(invalid|example|example\.com|example\.org)$/i;

export function resolverApiUrl({ valor, esDesarrollo }: EntradaApiUrl): ResultadoApiUrl {
  const limpio = (valor ?? '').trim();
  if (!limpio) {
    return {
      ok: false,
      motivo: esDesarrollo
        ? 'EXPO_PUBLIC_API_URL no está configurada. Cópiela en apps/mobile/.env (vea .env.example) y reinicie Metro.'
        : 'EXPO_PUBLIC_API_URL no está configurada en este build. Defínala en el perfil de eas.json y vuelva a compilar.',
    };
  }

  const partes = PATRON_URL.exec(limpio);
  if (!partes) {
    return { ok: false, motivo: `EXPO_PUBLIC_API_URL no es una URL válida: "${limpio}".` };
  }

  const [, esquema, host] = partes;
  if (!esDesarrollo) {
    if (esquema.toLowerCase() !== 'https') {
      return {
        ok: false,
        motivo: `Este build exige HTTPS para la API y EXPO_PUBLIC_API_URL es "${limpio}".`,
      };
    }
    if (DOMINIOS_DE_EJEMPLO.test(host)) {
      return {
        ok: false,
        motivo: `EXPO_PUBLIC_API_URL usa un dominio de ejemplo ("${host}"). Reemplácelo en eas.json por el dominio real de la API.`,
      };
    }
  }

  return { ok: true, url: limpio.replace(/\/+$/, '') };
}
