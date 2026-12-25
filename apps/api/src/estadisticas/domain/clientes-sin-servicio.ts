import { REGLAS_ALERTAS, type ClienteSinServicio } from '@gafer/contracts';

/**
 * Clientes sin servicio en 90+ días (spec §10.1). Misma regla que la alerta CLIENTE_SIN_SERVICIO: días desde el último
 * servicio o, si nunca lo recibió, desde `alta` (el alta del cliente o la contratación del servicio filtrado).
 * Las definiciones están en @gafer/contracts (estadisticas.ts).
 */
export interface ClienteUltimoServicioFila {
  clienteId: string;
  codigoCorto: string;
  razonSocial: string;
  ultimoServicio: string | null;
  alta: string;
}

const DIA_MS = 86_400_000;

function aUtc(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

/** De más a menos días; a igual cantidad, por código del cliente. */
export function clientesSinServicio(
  filas: readonly ClienteUltimoServicioFila[],
  hoy: string,
  umbral: number = REGLAS_ALERTAS.diasClienteSinServicio,
): ClienteSinServicio[] {
  return filas
    .map((f) => {
      const desde = f.ultimoServicio ?? f.alta;
      return { ...f, desde, dias: Math.round((aUtc(hoy) - aUtc(desde)) / DIA_MS) };
    })
    .filter((c) => c.dias >= umbral)
    .sort((a, b) => b.dias - a.dias || a.codigoCorto.localeCompare(b.codigoCorto, 'es'))
    .map(({ clienteId, codigoCorto, razonSocial, ultimoServicio, desde, dias }) => ({ clienteId, codigoCorto, razonSocial, ultimoServicio, desde, dias }));
}
