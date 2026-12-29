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

export function esModoOperacionProduccion(env = process.env): boolean {
  return env.GAFER_MODO_OPERACION?.trim().toLowerCase() === 'produccion';
}

export function validarConfiguracionParaEmisionOficial(
  config?: Partial<Pick<ConfiguracionSistema, 'directorNombre' | 'directorCip' | 'resolucionSanitaria'>> | null,
): string[] {
  // Valores de arranque de la migración 001.
  const campos = [
    { valor: config?.directorNombre, nombre: 'el nombre del Director Técnico', semilla: 'Ing. Carlos Medina Ruiz' },
    { valor: config?.directorCip, nombre: 'el CIP del Director Técnico', semilla: '84512' },
    { valor: config?.resolucionSanitaria, nombre: 'la resolución sanitaria', semilla: '0023-2024-DESA/MINSA' },
  ];
  const errores: string[] = [];
  for (const { valor, nombre, semilla } of campos) {
    const limpio = valor?.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!limpio) {
      errores.push(`Debe configurar ${nombre}`);
    } else if (limpio === semilla.toLowerCase()) {
      errores.push(`Debe reemplazar ${nombre}, que aún tiene el valor de demostración`);
    }
  }
  return errores;
}
