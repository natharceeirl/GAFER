import {
  CatalogoTexto,
  CatalogoTextoSchema,
  accionesParaServicio,
  hallazgosParaServicio,
  itemsCatalogoTexto,
  type TipoServicio,
} from '@gafer/contracts';
import { ErrorDeConexion, SesionVencidaError } from '../../../shared/api/api-client';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { log } from '../../../shared/log';
import {
  CATALOGOS_CAMPO_DEFECTO,
  HALLAZGOS_CATALOGO,
  type CatalogoCampoOpciones,
} from './formulario-campo';

const CLAVE = 'catalogos-texto';

/** Lo que la descarga necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClienteCatalogosTexto {
  obtenerCatalogosTexto(token?: string): Promise<CatalogoTexto[]>;
}

/**
 * Últimos catálogos de texto descargados, para usarlos sin señal.
 * Usa la tabla clave/valor de la caché de sedes, igual que las otras cachés. La API no ofrece ETag ni versión:
 * cada descarga reemplaza la copia completa.
 */
export class CatalogosTextoCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(catalogos: CatalogoTexto[]): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES (?, ?, ?)
       ON CONFLICT(clave) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [CLAVE, JSON.stringify(catalogos), new Date().toISOString()],
    );
  }

  /** null si nunca se descargaron o si lo guardado ya no cumple el contrato. */
  async obtener(): Promise<CatalogoTexto[] | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string }>('SELECT payload_json FROM sedes_cache WHERE clave = ?;', [CLAVE]);
    if (!fila) return null;
    try {
      const r = CatalogoTextoSchema.array().safeParse(JSON.parse(fila.payload_json));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
}

/**
 * Descarga los catálogos y reemplaza la copia local. Sin señal o con la sesión vencida no hace nada (se conserva la
 * copia anterior); cualquier otro fallo queda en el log. Devuelve true si la copia se actualizó.
 */
export async function refrescarCatalogosTexto(deps: {
  api: Partial<ClienteCatalogosTexto>;
  repo: Pick<CatalogosTextoCacheRepository, 'guardar'>;
  token?: string;
}): Promise<boolean> {
  if (typeof deps.api.obtenerCatalogosTexto !== 'function') return false;
  try {
    const catalogos = await deps.api.obtenerCatalogosTexto(deps.token);
    await deps.repo.guardar(catalogos);
    return true;
  } catch (error) {
    if (!(error instanceof ErrorDeConexion) && !(error instanceof SesionVencidaError)) {
      log.warn('No se pudieron actualizar los catálogos de texto:', error);
    }
    return false;
  }
}

/**
 * Opciones del formulario de campo que vienen de catálogos editables (§4, §7.7, §13). Con catálogos descargados mandan
 * los del servidor: hallazgos filtrados por tipo de servicio y acciones por servicio y por los hallazgos marcados (sin
 * vínculo, se ofrecen siempre). Sin descarga se usa lo que la app traía escrito. Un catálogo descargado pero vacío queda
 * vacío: así lo dejó el administrador.
 */
export function opcionesCatalogoCampo(
  catalogos: CatalogoTexto[] | null,
  tipo: TipoServicio,
  hallazgosMarcados: readonly string[] = [],
): CatalogoCampoOpciones {
  const SERVICIOS_LIMPIEZA = new Set<TipoServicio>(['LRA', 'LTG', 'LTS', 'LAM']);
  const EXCLUIDOS_DSF = new Set(['cebado', 'gel', 'espolvoreo', 'fumigación', 'fumigacion', 'aspiración', 'aspiracion']);
  const SOLO_PLAGAS = new Set(['cebado', 'gel', 'espolvoreo', 'fumigación', 'fumigacion', 'termonebulización', 'termonebulizacion']);
  const SOLO_LIMPIEZA = new Set([
    'lavado y cepillado',
    'desinfección por cloración',
    'desinfeccion por cloracion',
    'extracción y limpieza manual',
    'extraccion y limpieza manual',
    'succión / bombeo',
    'succion / bombeo',
    'lavado y desengrase',
  ]);
  const filtrarMetodos = (
    items: string[],
    catMetodos?: Pick<CatalogoTexto, 'items' | 'vinculos'>,
  ): string[] => {
    const porVinculo = catMetodos?.vinculos ? hallazgosParaServicio(catMetodos, tipo) : items;
    if (tipo === 'DRT') {
      return porVinculo.filter((item) => {
        if (catMetodos?.vinculos?.[item]?.servicios?.includes(tipo)) return true;
        return !SOLO_LIMPIEZA.has(item.trim().toLowerCase());
      });
    }
    return porVinculo.filter((item) => {
      const clave = item.trim().toLowerCase();
      if (catMetodos?.vinculos?.[item]?.servicios?.includes(tipo)) return true;
      if (SERVICIOS_LIMPIEZA.has(tipo)) return !SOLO_PLAGAS.has(clave);
      if (SOLO_LIMPIEZA.has(clave)) return false;
      if (tipo === 'DSF') return !EXCLUIDOS_DSF.has(clave);
      return clave !== 'cebado';
    });
  };
  const respaldo: CatalogoCampoOpciones = {
    ...CATALOGOS_CAMPO_DEFECTO,
    hallazgos: HALLAZGOS_CATALOGO.filter((h) => !h.servicios || h.servicios.includes(tipo)).map((h) => h.texto),
    metodos: filtrarMetodos(itemsCatalogoTexto(null, 'metodos-aplicacion')),
    estadosGenerales: itemsCatalogoTexto(null, 'estados-generales'),
    nivelesInfestacion: itemsCatalogoTexto(null, 'niveles-infestacion'),
    tiposInfestacion: itemsCatalogoTexto(null, 'tipos-infestacion'),
    causasMalasCondiciones: itemsCatalogoTexto(null, 'causas-malas-condiciones'),
  };
  if (!catalogos) return respaldo;
  const catalogo = (id: CatalogoTexto['id']) => catalogos.find((c) => c.id === id);
  const de = (id: CatalogoTexto['id'], defecto: string[]): string[] => catalogo(id)?.items ?? defecto;
  const hallazgos = catalogo('hallazgos');
  const acciones = catalogo('acciones-correctivas');
  const metodos = catalogo('metodos-aplicacion');
  return {
    hallazgos: hallazgos ? hallazgosParaServicio(hallazgos, tipo) : respaldo.hallazgos,
    acciones: acciones ? accionesParaServicio(acciones, tipo, hallazgosMarcados) : respaldo.acciones,
    observaciones: de('observaciones', respaldo.observaciones),
    recomendaciones: de('recomendaciones', respaldo.recomendaciones),
    metodos: filtrarMetodos(itemsCatalogoTexto(catalogos, 'metodos-aplicacion'), metodos),
    estadosGenerales: itemsCatalogoTexto(catalogos, 'estados-generales'),
    nivelesInfestacion: itemsCatalogoTexto(catalogos, 'niveles-infestacion'),
    tiposInfestacion: itemsCatalogoTexto(catalogos, 'tipos-infestacion'),
    causasMalasCondiciones: itemsCatalogoTexto(catalogos, 'causas-malas-condiciones'),
  };
}

/** Cuántas opciones se muestran directamente; el resto queda detrás de "Ver todos". */
export const OPCIONES_VISIBLES = 6;

/** Las primeras opciones del catálogo más las ya marcadas (aunque ya no estén en el catálogo), para poder quitarlas. */
export function opcionesVisibles(opciones: readonly string[], marcados: readonly string[], limite = OPCIONES_VISIBLES): string[] {
  const primeras = opciones.slice(0, limite);
  const extras = [...opciones.slice(limite), ...marcados.filter((m) => !opciones.includes(m))].filter(
    (t) => marcados.includes(t) && !primeras.includes(t),
  );
  return [...primeras, ...extras];
}

/** Búsqueda sin distinguir mayúsculas ni tildes. */
export function filtrarOpciones(opciones: readonly string[], consulta: string): string[] {
  const normalizar = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const q = normalizar(consulta.trim());
  return q ? opciones.filter((o) => normalizar(o).includes(q)) : [...opciones];
}
