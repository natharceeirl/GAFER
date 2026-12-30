import { RucSchema } from '@gafer/contracts';

export class ConfiguracionSistema {
  constructor(
    public readonly id: string = 'global',
    public directorNombre: string | null = null,
    public directorCip: string | null = null,
    public directorFirma: string | null = null,
    public resolucionSanitaria: string = '',
    public parametros: Record<string, unknown> = {},
    public actualizadoPor: string | null = null,
    public readonly updatedAt?: Date,
  ) {}

  removerDirector(): void {
    this.directorNombre = null;
    this.directorCip = null;
    this.directorFirma = null;
  }

  actualizarDirector(nombre: string, cip: string, firma?: string | null): void {
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) {
      throw new Error('El nombre del Director Técnico es obligatorio');
    }
    const cipLimpio = cip.trim();
    if (!/^\d{4,7}$/.test(cipLimpio)) {
      throw new Error('El CIP debe contener entre 4 y 7 dígitos numéricos');
    }

    this.directorNombre = nombreLimpio;
    this.directorCip = cipLimpio;
    if (firma !== undefined) {
      this.directorFirma = firma;
    }
  }

  actualizarResolucionSanitaria(resolucion: string): void {
    const limpia = resolucion.trim();
    if (!limpia) {
      throw new Error('La resolución sanitaria no puede estar vacía');
    }
    this.resolucionSanitaria = limpia;
  }

  actualizarParametros(parametros: Record<string, unknown>): void {
    const anterior = this.parametros.empresa;
    const nueva = parametros.empresa;
    this.parametros = { ...this.parametros, ...parametros };
    if (anterior && typeof anterior === 'object' && !Array.isArray(anterior) &&
        nueva && typeof nueva === 'object' && !Array.isArray(nueva)) {
      this.parametros.empresa = { ...anterior, ...nueva };
    }
  }
}

type EntornoOperacion = Record<string, string | undefined>;

const MODOS_OPERACION = ['demo', 'produccion'] as const;

function modoOperacion(env: EntornoOperacion): string {
  return env.GAFER_MODO_OPERACION?.trim().toLowerCase() ?? '';
}

export function esModoOperacionProduccion(env: EntornoOperacion = process.env): boolean {
  return modoOperacion(env) === 'produccion';
}

/**
 * En un servidor (NODE_ENV=production) el modo se elige a propósito: sin valor o con uno desconocido la API no arranca,
 * porque se podrían aprobar informes oficiales con los datos de demostración. En desarrollo y pruebas es opcional.
 */
export function exigirModoOperacion(env: EntornoOperacion = process.env): void {
  if (env.NODE_ENV?.trim().toLowerCase() !== 'production') return;
  const modo = modoOperacion(env);
  if ((MODOS_OPERACION as readonly string[]).includes(modo)) return;
  throw new Error(
    (modo
      ? `GAFER_MODO_OPERACION tiene un valor no válido ("${modo}"). `
      : 'Falta la variable de entorno GAFER_MODO_OPERACION: la API no arranca en producción sin ella. ') +
      'Use "produccion" en el servidor real o "demo" en uno de demostración (permite aprobar informes con datos ficticios).',
  );
}

/**
 * Datos ficticios que dejan las migraciones y las cargas de ejemplo. Un informe oficial no puede salir con ninguno.
 * Migración 001: Carlos Medina, CIP 84512 y la resolución. Migración 020: Director Demo. `seed-demo`: Ricardo Salazar.
 */
const DATOS_DEMOSTRACION = {
  directorNombre: ['Ing. Carlos Medina Ruiz', 'Ing. Director Demo', 'Ing. Ricardo Salazar Paredes'],
  directorCip: ['84512', '98214'],
  resolucionSanitaria: ['0023-2024-DESA/MINSA'],
};

function normalizar(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

/** Problemas que impiden emitir documentos oficiales, con el lugar donde se corrigen al final; vacío si no hay ninguno. */
export function validarConfiguracionParaEmisionOficial(
  config?: Partial<Pick<ConfiguracionSistema, 'directorNombre' | 'directorCip' | 'resolucionSanitaria' | 'parametros'>> | null,
): string[] {
  const empresa = (config?.parametros?.empresa ?? {}) as Record<string, unknown>;
  const campos = [
    { valor: empresa.razonSocial, nombre: 'la razón social de la empresa', demostracion: [] },
    { valor: empresa.ruc, nombre: 'el RUC de la empresa', demostracion: [] },
    { valor: config?.directorNombre, nombre: 'el nombre del Director Técnico', demostracion: DATOS_DEMOSTRACION.directorNombre },
    { valor: config?.directorCip, nombre: 'el CIP del Director Técnico', demostracion: DATOS_DEMOSTRACION.directorCip },
    { valor: config?.resolucionSanitaria, nombre: 'la resolución sanitaria', demostracion: DATOS_DEMOSTRACION.resolucionSanitaria },
  ];
  const errores: string[] = [];
  for (const { valor, nombre, demostracion } of campos) {
    const limpio = normalizar(valor);
    if (!limpio) {
      errores.push(`Debe configurar ${nombre}`);
    } else if (demostracion.some((demo) => normalizar(demo) === limpio)) {
      errores.push(`Debe reemplazar ${nombre}, que aún tiene el valor de demostración`);
    }
  }
  const ruc = normalizar(empresa.ruc);
  if (ruc && !RucSchema.safeParse(ruc).success) errores.push('Debe corregir el RUC de la empresa, que no es válido');
  if (errores.length > 0) errores.push('Un Administrador puede hacerlo en «Mantenimiento → Empresa y firma»');
  return errores;
}
