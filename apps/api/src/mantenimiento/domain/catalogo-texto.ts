import { CATALOGOS_CON_VINCULOS, type VinculoItemCatalogo, type VinculosCatalogo } from '@gafer/contracts';

/** Error de una regla del catálogo (lo traduce a 400 el caso de uso). */
export class CatalogoTextoInvalidoError extends Error {}

export class CatalogoTexto {
  private _vinculos: VinculosCatalogo;

  constructor(
    public readonly id: string,
    public readonly titulo: string,
    private _items: string[],
    public readonly soloAdministrador: boolean = false,
    vinculos: VinculosCatalogo = {},
  ) {
    this._vinculos = { ...vinculos };
  }

  get items(): string[] {
    return [...this._items];
  }

  /** Spec §7.7 — servicios (y, en una acción, hallazgos) de cada item. Un item sin vínculo se ofrece siempre. */
  get vinculos(): VinculosCatalogo {
    return structuredClone(this._vinculos);
  }

  get admiteVinculos(): boolean {
    return (CATALOGOS_CON_VINCULOS as readonly string[]).includes(this.id);
  }

  actualizarItems(items: string[]): void {
    const limpios = items.map((i) => i.trim()).filter((i) => i.length > 0);
    this._items = [...limpios];
    this.podarVinculos();
  }

  agregarItem(item: string): void {
    const limpio = item.trim();
    if (!limpio) {
      throw new Error('El item de texto no puede estar vacío');
    }
    if (!this._items.includes(limpio)) {
      this._items.push(limpio);
    }
  }

  quitarItem(item: string): void {
    const limpio = item.trim();
    this._items = this._items.filter((i) => i !== limpio);
    this.podarVinculos();
  }

  /** Reemplaza todos los vínculos. Los vacíos se descartan: equivalen a "sin vínculo". */
  actualizarVinculos(vinculos: VinculosCatalogo): void {
    if (!this.admiteVinculos) {
      throw new CatalogoTextoInvalidoError(`El catálogo '${this.id}' no admite vínculos`);
    }
    const limpios: VinculosCatalogo = {};
    for (const [item, vinculo] of Object.entries(vinculos)) {
      if (!this._items.includes(item)) {
        throw new CatalogoTextoInvalidoError(`El item '${item}' no existe en el catálogo '${this.id}'`);
      }
      const limpio = vinculoLimpio(vinculo);
      if (limpio) limpios[item] = limpio;
    }
    this._vinculos = limpios;
  }

  private podarVinculos(): void {
    this._vinculos = Object.fromEntries(Object.entries(this._vinculos).filter(([item]) => this._items.includes(item)));
  }
}

function vinculoLimpio(v: VinculoItemCatalogo): VinculoItemCatalogo | null {
  const servicios = [...new Set(v.servicios ?? [])];
  const hallazgos = [...new Set((v.hallazgos ?? []).map((h) => h.trim()).filter(Boolean))];
  if (servicios.length === 0 && hallazgos.length === 0) return null;
  return { ...(servicios.length ? { servicios } : {}), ...(hallazgos.length ? { hallazgos } : {}) };
}
