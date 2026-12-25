/**
 * Campos que el Administrador agrega a los bloques del formulario (§4.5) y hallazgos por zona (§4.12).
 *
 * La definición se congela en el borrador (etiqueta, tipo, opciones, obligatorio) y viaja con el valor en el registro de
 * campo: editar la definición después no cambia lo registrado (§13).
 */
import {
  camposAplicables,
  faltaValorCampo,
  type BloqueFormulario,
  type CampoPersonalizado,
  type HallazgoZona,
  type TipoServicio,
  type ValorCampo,
  type ValorCampoPersonalizado,
} from '@gafer/contracts';
import type { BloqueCierre } from './formulario-campo';

/** Paso del formulario donde se responde y se corrige cada bloque. */
const BLOQUE_CIERRE: Record<BloqueFormulario, BloqueCierre> = {
  IDENTIFICACION: 'personal',
  PERSONAL: 'personal',
  EQUIPOS: 'equipos',
  INSUMOS: 'insumos',
  METODOS: 'metodos',
  CONDICIONES: 'diagnostico',
  DIAGNOSTICO: 'diagnostico',
  ACCIONES: 'diagnostico',
  OBSERVACIONES: 'diagnostico',
  RECOMENDACIONES: 'diagnostico',
  CONFORMIDAD: 'conformidad',
  CERTIFICADO: 'conformidad',
};

export function bloqueCierreDe(bloque: BloqueFormulario): BloqueCierre {
  return BLOQUE_CIERRE[bloque];
}

const tieneValor = (c: ValorCampoPersonalizado) => !faltaValorCampo({ requerido: true, tipo: c.tipo, valor: c.valor });

/**
 * Campos del servicio según la última configuración descargada, conservando lo ya respondido. Un campo respondido que
 * ya no se pide se conserva (sin exigirse); uno sin responder se quita. Sin configuración descargada (`null`) no cambia.
 */
export function sincronizarCamposPersonalizados(
  f: { tipoServicio: TipoServicio; camposPersonalizados?: ValorCampoPersonalizado[] },
  definiciones: readonly CampoPersonalizado[] | null,
): ValorCampoPersonalizado[] {
  const actuales = f.camposPersonalizados ?? [];
  if (!definiciones) return actuales;
  const aplicables = camposAplicables(definiciones, f.tipoServicio);
  const vigentes: ValorCampoPersonalizado[] = aplicables.map((d) => ({
    campoId: d.id,
    bloque: d.bloque,
    etiqueta: d.etiqueta,
    tipo: d.tipo,
    requerido: d.requerido,
    opciones: d.opciones,
    valor: actuales.find((a) => a.campoId === d.id && a.tipo === d.tipo)?.valor ?? null,
  }));
  const retirados = actuales
    .filter((a) => !aplicables.some((d) => d.id === a.campoId) && tieneValor(a))
    .map((a) => ({ ...a, requerido: false }));
  return [...vigentes, ...retirados];
}

export function cambiarValorCampo(
  campos: readonly ValorCampoPersonalizado[],
  campoId: string,
  valor: ValorCampo,
): ValorCampoPersonalizado[] {
  return campos.map((c) => (c.campoId === campoId ? { ...c, valor } : c));
}

/** Campos de un paso del formulario. */
export function camposDelPaso(campos: readonly ValorCampoPersonalizado[] | undefined, paso: BloqueCierre): ValorCampoPersonalizado[] {
  return (campos ?? []).filter((c) => BLOQUE_CIERRE[c.bloque] === paso);
}

/** Obligatorios sin responder: un mensaje por paso y uno por campo (para resaltarlo). */
export function erroresCamposPersonalizados(campos: readonly ValorCampoPersonalizado[] | undefined): {
  porBloque: Partial<Record<BloqueCierre, string>>;
  porCampo: Record<string, string>;
} {
  const faltantes = (campos ?? []).filter((c) => faltaValorCampo(c));
  const porBloque: Partial<Record<BloqueCierre, string>> = {};
  for (const c of faltantes) {
    const paso = BLOQUE_CIERRE[c.bloque];
    porBloque[paso] = porBloque[paso] ? `${porBloque[paso]!.replace(/\.$/, '')}, ${c.etiqueta}.` : `Complete: ${c.etiqueta}.`;
  }
  return {
    porBloque,
    porCampo: Object.fromEntries(faltantes.map((c) => [`personalizado.${c.campoId}`, 'Este dato es obligatorio.'])),
  };
}

export function zonaDeHallazgo(zonas: readonly HallazgoZona[] | undefined, hallazgo: string): string {
  return zonas?.find((z) => z.hallazgo === hallazgo)?.zona ?? '';
}

/** Asigna la zona o área de un hallazgo; una zona vacía la quita. */
export function cambiarZonaHallazgo(zonas: readonly HallazgoZona[] | undefined, hallazgo: string, zona: string): HallazgoZona[] {
  const otras = (zonas ?? []).filter((z) => z.hallazgo !== hallazgo);
  return zona.trim() ? [...otras, { hallazgo, zona }] : otras;
}
