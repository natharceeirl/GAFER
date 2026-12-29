import { Children, type ReactNode } from 'react';

/** Piezas con que se muestra el contenido de un informe o de un reporte de roedores. */

export const CARGOS: Record<string, string> = {
  ADMINISTRADOR: 'Administrador',
  SUPERVISOR: 'Supervisor de Operaciones',
  TECNICO_OPERADOR: 'Técnico Operador',
};

const ETIQUETAS_DRT: Record<string, string> = {
  EVALUACION: 'Evaluación', INSTALACION: 'Instalación', MONITOREO: 'Monitoreo', EMERGENCIA: 'Emergencia',
  BLOQUE_5G: 'Bloque de 5 g', BLOQUE_10G: 'Bloque de 10 g', PELLETS: 'Pellets', PASTA: 'Pasta', LIQUIDO: 'Líquido',
  NINGUNO: 'Ninguno', OTRO: 'Otro', MECANICA: 'Mecánica', PEGATINA: 'Pegante', JAULA: 'Jaula', NINGUNA: 'Ninguna',
  R_RATTUS: 'Rattus rattus (rata negra)', R_NORVEGICUS: 'Rattus norvegicus (rata parda)', MUS_MUSCULUS: 'Mus musculus (ratón casero)',
  CEBO_RATICIDA: 'Cebo raticida', TRAMPA_MECANICA: 'Trampa mecánica', TRAMPA_GOMA: 'Trampa de goma',
  TRAMPA_GOLPE: 'Trampa de golpe', TRAMPA_CAPTURA: 'Trampa de captura', TRAMPA_SIN_ESPECIFICAR: 'Trampa sin especificar',
  SIN_ACTIVIDAD: 'Sin actividad', SIN_CONSUMO: 'Sin consumo', CON_CONSUMO: 'Con consumo', SIN_ACCESO: 'Sin acceso', EXTRAVIADA: 'Extraviada',
};

export function etiquetaDrt(codigo: string | null): string | null {
  return codigo === null ? null : ETIQUETAS_DRT[codigo] ?? codigo;
}

export function conUnidad(valor: string | number | null, unidad: string): string | null {
  if (valor === null) return null;
  if (typeof valor === 'string' && valor.endsWith(unidad)) return valor;
  return `${valor} ${unidad}`;
}

/** Older reports may hold words ("Leve"): only a plain number takes the unit. */
export function vientoConUnidad(valor: string | number | null): string | null {
  if (valor === null) return null;
  return /^\d+([.,]\d+)?$/.test(String(valor).trim()) ? conUnidad(valor, 'km/h') : String(valor);
}

export function campos(pares: ReadonlyArray<readonly [string, string | number | null]>) {
  const visibles = pares.filter(([, valor]) => valor !== null);
  if (visibles.length === 0) return null;
  return (
    <dl className="documento-datos contenido-informe__datos">
      {visibles.map(([etiqueta, valor], i) => <div key={i}><dt>{etiqueta}</dt><dd>{valor}</dd></div>)}
    </dl>
  );
}

export function lista(textos: string[], titulo?: string) {
  if (textos.length === 0) return null;
  return (
    <div>
      {titulo ? <h4>{titulo}</h4> : null}
      <ul>{textos.map((texto, i) => <li key={i}>{texto}</li>)}</ul>
    </div>
  );
}

export function bloque(titulo: string, ...nodos: ReactNode[]) {
  const hijos = Children.toArray(nodos);
  return hijos.length ? { titulo, hijos } : null;
}

export function BloqueInforme({ titulo, hijos, numero }: NonNullable<ReturnType<typeof bloque>> & { numero?: number }) {
  return (
    <div className="contenido-informe__bloque">
      <h3>{numero === undefined ? titulo : `${numero}. ${titulo}`}</h3>
      {hijos}
    </div>
  );
}
