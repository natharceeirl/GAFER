import type { Mock } from 'vitest';
import type { AlertaInventario, MovimientoInventario, Proveedor, StockInsumo } from '@gafer/contracts';

export const INSUMO_ID = '44444444-4444-4444-8444-444444444444';
export const OTRO_INSUMO_ID = '55555555-5555-4555-8555-555555555555';

export function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

export function stockApi(cambios: Partial<StockInsumo> = {}): StockInsumo {
  return {
    insumoId: INSUMO_ID,
    nombreComercial: 'Producto Demo A',
    unidadMedida: 'L',
    cantidadDisponible: 4,
    umbralMinimo: 5,
    bajoUmbral: true,
    stockInsuficiente: false,
    ultimoMovimiento: '2026-12-01T15:00:00.000Z',
    ...cambios,
  };
}

export function proveedorApi(razonSocial: string, estado: Proveedor['estado'] = 'ACTIVO'): Proveedor {
  return { id: `proveedor-${razonSocial}`, razonSocial, ruc: null, contactoNombre: null, contactoTelefono: null, contactoCorreo: null, estado };
}

export interface RespuestasInventario {
  stock?: Response;
  entrada?: Response;
  umbral?: Response;
}

/**
 * API simulada del inventario (GAF-80, GAF-79): guarda el stock en memoria, suma las entradas, fija umbrales y
 * calcula las alertas como el servidor. Una respuesta fijada en `respuestas` reemplaza a la simulada.
 */
export function simularApiInventario(
  fetchMock: Mock,
  inicial: { stock?: StockInsumo[]; movimientos?: MovimientoInventario[]; pendientes?: AlertaInventario[]; proveedores?: Proveedor[]; proveedorHabitual?: string; respuestas?: RespuestasInventario } = {},
) {
  const estado = {
    stock: inicial.stock ?? [stockApi(), stockApi({ insumoId: OTRO_INSUMO_ID, nombreComercial: 'Producto Demo B', unidadMedida: 'KG', cantidadDisponible: 20, umbralMinimo: null, bajoUmbral: false })],
    movimientos: inicial.movimientos ?? [],
    proveedores: inicial.proveedores ?? [proveedorApi('Distribuidora Demo')],
  };
  const r = inicial.respuestas ?? {};
  const recalcular = (s: StockInsumo): StockInsumo => ({
    ...s,
    bajoUmbral: s.umbralMinimo !== null && s.cantidadDisponible <= s.umbralMinimo,
    stockInsuficiente: s.cantidadDisponible < 0,
  });

  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const ruta = new URL(String(url)).pathname.replace(/^\/api/, '');
    const metodo = init?.method ?? 'GET';
    const cuerpo = init?.body ? JSON.parse(String(init.body)) : undefined;

    if (metodo === 'GET' && ruta === '/inventario/stock') return r.stock ?? json(200, { items: estado.stock });
    if (metodo === 'GET' && ruta === '/inventario/movimientos') return json(200, { items: estado.movimientos });
    if (metodo === 'GET' && ruta === '/inventario/alertas') {
      const items: AlertaInventario[] = [
        ...estado.stock
          .filter((s) => s.cantidadDisponible < 0)
          .map((s) => ({ tipo: 'STOCK_INSUFICIENTE' as const, insumoId: s.insumoId, nombreComercial: s.nombreComercial, unidadMedida: s.unidadMedida, cantidadDisponible: s.cantidadDisponible, faltante: -s.cantidadDisponible })),
        ...estado.stock
          .filter((s) => s.cantidadDisponible >= 0 && s.bajoUmbral && s.umbralMinimo !== null)
          .map((s) => ({ tipo: 'STOCK_BAJO' as const, insumoId: s.insumoId, nombreComercial: s.nombreComercial, unidadMedida: s.unidadMedida, cantidadDisponible: s.cantidadDisponible, umbralMinimo: s.umbralMinimo as number })),
        ...(inicial.pendientes ?? []),
      ];
      return json(200, { total: items.length, items });
    }
    if (metodo === 'POST' && ruta === '/inventario/entradas') {
      if (r.entrada) return r.entrada;
      estado.stock = estado.stock.map((s) => (s.insumoId === cuerpo.insumoId ? recalcular({ ...s, cantidadDisponible: s.cantidadDisponible + cuerpo.cantidad }) : s));
      const insumo = estado.stock.find((s) => s.insumoId === cuerpo.insumoId);
      if (insumo) {
        estado.movimientos.push({
          ...cuerpo,
          id: `entrada-${estado.movimientos.length + 1}`,
          tipo: 'ENTRADA',
          unidad: insumo.unidadMedida,
          cantidadRegistrada: null,
          unidadRegistrada: null,
          inspeccionId: null,
          actorUsuario: null,
          createdAt: new Date().toISOString(),
        });
      }
      return json(201, insumo);
    }
    if (metodo === 'PUT' && ruta.startsWith('/inventario/insumos/')) {
      if (r.umbral) return r.umbral;
      const id = ruta.split('/')[3];
      estado.stock = estado.stock.map((s) => (s.insumoId === id ? recalcular({ ...s, umbralMinimo: cuerpo.umbralMinimo }) : s));
      return json(200, estado.stock.find((s) => s.insumoId === id));
    }
    if (ruta === '/mantenimiento/proveedores') {
      if (metodo === 'GET') return json(200, { items: estado.proveedores });
      const creado = proveedorApi(cuerpo.razonSocial);
      estado.proveedores = [...estado.proveedores, creado];
      return json(201, creado);
    }
    if (metodo === 'GET' && ruta === '/mantenimiento/insumos') {
      const items = estado.stock.map((s) => ({ id: s.insumoId, nombreComercial: s.nombreComercial, proveedor: s.insumoId === INSUMO_ID ? (inicial.proveedorHabitual ?? null) : null }));
      return json(200, { total: items.length, limit: 100, offset: 0, items });
    }
    return json(404, { message: 'No se encontró el registro solicitado.' });
  });
  return estado;
}

/** Llamadas hechas al API con ese método y cuya ruta termina en el sufijo. */
export function llamadasApi(fetchMock: Mock, metodo: string, sufijo: string) {
  return fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === metodo && new URL(String(url)).pathname.endsWith(sufijo));
}

export function cuerpoDe(llamada: unknown[]): unknown {
  const init = llamada[1] as RequestInit | undefined;
  return init?.body ? JSON.parse(String(init.body)) : undefined;
}
