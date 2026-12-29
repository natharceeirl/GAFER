/**
 * inventario.e2e-spec.ts
 * Fase 5: entradas de stock (GAF-80), descuento al cerrar cada servicio (GAF-78) y umbral mínimo con alertas
 * (GAF-79). Contra la aplicación real y PostgreSQL; cola y almacenamiento del PDF en memoria.
 */
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { leerMigraciones } from '../../src/database/migrator';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';

const MOTIVO = 'Corregir la cantidad aplicada del insumo en el almacén';

describe('Inventario (GAF-78, GAF-79, GAF-80)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let admin: Record<string, string>;
  let supervisor: Record<string, string>;
  let tecnico: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http); // el insumo del escenario se mide en L
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.INV');
    await t.db.query(`INSERT INTO proveedores (razon_social) VALUES ('Distribuidora Demo'), ('P')`);
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.INV');
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.INV' });
  });

  afterAll(async () => {
    await t.close();
  });

  const entrada = (cantidad: number, quien = admin, lote = 'l-100') =>
    http.post('/inventario/entradas', {
      insumoId: esc.insumoId, lote, cantidad, fecha: '2026-12-01', fechaVencimiento: '2027-12-31', proveedor: 'Distribuidora Demo',
    }, quien);

  async function stockDelInsumo(quien = admin) {
    const res = await http.get('/inventario/stock', quien);
    expect(res.status).toBe(200);
    return res.body.items.find((s: { insumoId: string }) => s.insumoId === esc.insumoId);
  }

  const consumo = (cantidadUtilizada: number, unidad?: string) => ({
    insumoId: esc.insumoId,
    dosisAplicada: '5 ml/L',
    lote: 'L-100',
    cantidadUtilizada,
    ...(unidad ? { unidad } : {}),
  });

  async function abrirInspeccion(): Promise<string> {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    return abierta.body.id as string;
  }

  const cerrar = (inspeccionId: string, consumos: object[]) =>
    http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos }, tecnico);

  async function observar(inspeccionId: string) {
    const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    const res = await http.post(`/documentos/${rows[0].id}/transicion`, { nuevoEstado: 'OBSERVADO', motivo: MOTIVO }, supervisor);
    expect(res.status).toBe(201);
  }

  const alertas = async (quien = supervisor) => {
    const res = await http.get('/inventario/alertas', quien);
    expect(res.status).toBe(200);
    return res.body as { total: number; items: Array<Record<string, unknown>> };
  };

  it('la migración 018 es idempotente y los movimientos no se modifican ni se borran', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('018_inventario_stock.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);

    expect((await entrada(5)).status).toBe(201);
    await expect(t.db.query('UPDATE inventario_movimientos SET cantidad = 1')).rejects.toThrow(/no se modifican/);
    await expect(t.db.query('DELETE FROM inventario_movimientos')).rejects.toThrow(/no se modifican/);
  });

  describe('GAF-80: entradas de stock', () => {
    it('una entrada real aumenta la cantidad disponible y queda en el kardex y en la auditoría', async () => {
      expect((await stockDelInsumo()).cantidadDisponible).toBe(0);

      const res = await entrada(12.5);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ insumoId: esc.insumoId, unidadMedida: 'L', cantidadDisponible: 12.5 });
      expect((await entrada(2.5, admin, 'L-200')).body.cantidadDisponible).toBe(15);
      expect((await stockDelInsumo(supervisor)).cantidadDisponible).toBe(15);

      const kardex = await http.get(`/inventario/movimientos?insumoId=${esc.insumoId}`, supervisor);
      expect(kardex.status).toBe(200);
      expect(kardex.body.items.map((m: Record<string, unknown>) => [m.tipo, m.cantidad, m.lote, m.proveedor, m.actorUsuario])).toEqual([
        ['ENTRADA', 2.5, 'L-200', 'Distribuidora Demo', 'ADM.INV'],
        ['ENTRADA', 12.5, 'L-100', 'Distribuidora Demo', 'ADM.INV'],
      ]);
      const eventos = await t.db.query(
        `SELECT actor_usuario, payload_nuevo FROM auditoria_eventos WHERE modulo = 'INVENTARIO' AND accion = 'ENTRADA_STOCK' ORDER BY created_at`,
      );
      expect(eventos.rows).toHaveLength(2);
      expect(eventos.rows[0]).toMatchObject({ actor_usuario: 'ADM.INV', payload_nuevo: expect.objectContaining({ lote: 'L-100', cantidad: 12.5 }) });
    });

    it('solo el Administrador registra entradas (decisión C5): Supervisor y Técnico reciben 403', async () => {
      expect((await entrada(5, supervisor)).status).toBe(403);
      expect((await entrada(5, tecnico)).status).toBe(403);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(0);
      expect((await http.get('/inventario/stock', tecnico)).status).toBe(403);
    });

    it('un insumo con movimientos no cambia de unidad (409); sin movimientos, sí', async () => {
      const insumo = `/mantenimiento/insumos/${esc.insumoId}`;
      expect((await http.patch(insumo, { unidadMedida: 'ML' }, admin)).status).toBe(200);
      expect((await http.patch(insumo, { unidadMedida: 'L' }, admin)).status).toBe(200);
      expect((await entrada(10)).status).toBe(201);

      const cambio = await http.patch(insumo, { unidadMedida: 'ML' }, admin);
      expect(cambio.status).toBe(409);
      expect(cambio.body.message).toContain('movimientos de inventario');
      expect((await http.get(insumo, admin)).body.unidadMedida).toBe('L');
      // El formulario reenvía la unidad sin cambios junto con lo que sí se editó.
      expect((await http.patch(insumo, { unidadMedida: 'L', dosisEstandar: '7 ml/L' }, admin)).status).toBe(200);
    });

    it('valida la entrada (400) y un insumo inexistente responde 404', async () => {
      expect((await entrada(0)).status).toBe(400);
      const res = await http.post(
        '/inventario/entradas',
        { insumoId: '99999999-9999-4999-8999-999999999999', lote: 'X', cantidad: 1, fecha: '2026-12-01', fechaVencimiento: '2027-12-31', proveedor: 'P' },
        admin,
      );
      expect(res.status).toBe(404);
    });

    it('exige el vencimiento del lote en una entrada nueva (400 nombrando el campo) y no registra nada', async () => {
      const sinVencimiento = { insumoId: esc.insumoId, lote: 'L-SV', cantidad: 3, fecha: '2026-12-01', proveedor: 'P' };
      for (const cuerpo of [sinVencimiento, { ...sinVencimiento, fechaVencimiento: null }]) {
        const res = await http.post('/inventario/entradas', cuerpo, admin);
        expect(res.status).toBe(400);
        expect(JSON.stringify(res.body.message)).toContain('fechaVencimiento');
      }
      expect((await stockDelInsumo()).cantidadDisponible).toBe(0);
    });
  });

  describe('D2a-5: raticida en bloques en una visita DRT con reposición', () => {
    async function raticidaEnBloques(): Promise<string> {
      const insumo = await http.post('/mantenimiento/insumos', {
        nombreComercial: 'Raticida Bloque 10 g',
        principioActivo: 'Brodifacoum',
        registroDigesa: 'RD-0001-2025/DIGESA/BLOQUE',
        concentracion: '0,005%',
        presentacion: 'BLOQUE',
        unidadMedida: 'BLOQUE',
        dosisEstandar: '1 bloque (10 g) por estación',
        fichaTecnicaKey: 'insumos/fichas/raticida.pdf',
        hojaMsdsKey: 'insumos/msds/raticida.pdf',
        resolucionKey: 'insumos/resolucion/raticida.pdf',
      });
      expect(insumo.status).toBe(201);
      const id = insumo.body.id as string;
      expect((await http.post('/inventario/entradas', { insumoId: id, lote: 'L-RAT', cantidad: 40, fecha: '2026-12-01', fechaVencimiento: '2028-12-01', proveedor: 'P' }, admin)).status).toBe(201);
      return id;
    }
    const disponible = async (insumoId: string) =>
      (await http.get('/inventario/stock', admin)).body.items.find((s: { insumoId: string }) => s.insumoId === insumoId).cantidadDisponible;
    const cebo = (insumoId: string, cantidadUtilizada: number, unidad: string) => ({
      insumoId, dosisAplicada: '1 bloque (10 g) por estación', lote: 'L-RAT', cantidadUtilizada, unidad, zonas: 'Perímetro',
    });

    it('antes: la reposición enviada en gramos no se puede convertir a BLOQUE y el stock no baja (queda pendiente)', async () => {
      const raticida = await raticidaEnBloques();
      const inspeccionId = await abrirInspeccion();
      expect((await cerrar(inspeccionId, [cebo(raticida, 40, 'g')])).status).toBe(201);
      expect(await disponible(raticida)).toBe(40);
      const { rows } = await t.db.query('SELECT unidad_registrada, motivo FROM inventario_consumos_pendientes WHERE inspeccion_id = $1', [inspeccionId]);
      expect(rows).toEqual([{ unidad_registrada: 'g', motivo: 'La unidad g no se puede convertir a bloques' }]);
    });

    it('ahora: la app envía la reposición en la unidad del insumo (4 bloques de 10 g) y el stock baja lo repuesto', async () => {
      const raticida = await raticidaEnBloques();
      const inspeccionId = await abrirInspeccion();
      expect((await cerrar(inspeccionId, [cebo(raticida, 4, 'bloque')])).status).toBe(201);
      expect(await disponible(raticida)).toBe(36);
      const { rows } = await t.db.query(
        'SELECT tipo, cantidad::float AS cantidad, unidad FROM inventario_movimientos WHERE inspeccion_id = $1',
        [inspeccionId],
      );
      expect(rows).toEqual([{ tipo: 'CONSUMO', cantidad: -4, unidad: 'BLOQUE' }]);
      expect((await t.db.query('SELECT 1 FROM inventario_consumos_pendientes WHERE inspeccion_id = $1', [inspeccionId])).rows).toEqual([]);
    });
  });

  describe('dos lotes del mismo insumo en una visita', () => {
    const porLote = (lote: string, cantidadUtilizada: number, vencimiento: string) => ({ ...consumo(cantidadUtilizada), lote, vencimiento });
    const saldos = async () =>
      Object.fromEntries((await stockDelInsumo()).lotes.map((l: { lote: string; cantidadDisponible: number }) => [l.lote, l.cantidadDisponible]));

    it('descuenta cada lote una sola vez, los imprime a ambos y al volver a cerrar solo registra la diferencia', async () => {
      await entrada(10, admin, 'L-A');
      await entrada(10, admin, 'L-B');
      const inspeccionId = await abrirInspeccion();
      const consumos = [porLote('L-A', 2, '2027-06-30'), porLote('L-B', 3, '2028-01-31')];

      expect((await cerrar(inspeccionId, consumos)).status).toBe(201);
      expect(await saldos()).toEqual({ 'L-A': 8, 'L-B': 7 });

      const { rows: [documento] } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
      const contenido = await http.get(`/documentos/${documento.id}/contenido`, supervisor);
      expect(contenido.status).toBe(200);
      expect(contenido.body.insumos.map((i: Record<string, unknown>) => [i.lote, i.vencimiento, i.cantidad])).toEqual([
        ['L-A', '2027-06-30', 2],
        ['L-B', '2028-01-31', 3],
      ]);

      // Recierre idéntico: ningún movimiento nuevo.
      await observar(inspeccionId);
      expect((await cerrar(inspeccionId, consumos)).status).toBe(201);
      expect(await saldos()).toEqual({ 'L-A': 8, 'L-B': 7 });

      // Se corrige solo el segundo lote (el número escrito en minúsculas es el mismo lote).
      await observar(inspeccionId);
      expect((await cerrar(inspeccionId, [consumos[0], porLote('l-b', 4, '2028-01-31')])).status).toBe(201);
      expect(await saldos()).toEqual({ 'L-A': 8, 'L-B': 6 });

      // Todo era del segundo lote: el primero se devuelve completo.
      await observar(inspeccionId);
      expect((await cerrar(inspeccionId, [porLote('L-B', 6, '2028-01-31')])).status).toBe(201);
      expect(await saldos()).toEqual({ 'L-A': 10, 'L-B': 4 });

      const { rows } = await t.db.query(
        'SELECT tipo, lote, cantidad::float AS cantidad FROM inventario_movimientos WHERE inspeccion_id = $1 ORDER BY created_at, lote',
        [inspeccionId],
      );
      expect(rows).toEqual([
        { tipo: 'CONSUMO', lote: 'L-A', cantidad: -2 },
        { tipo: 'CONSUMO', lote: 'L-B', cantidad: -3 },
        { tipo: 'AJUSTE_CONSUMO', lote: 'L-B', cantidad: -1 },
        { tipo: 'AJUSTE_CONSUMO', lote: 'L-A', cantidad: 2 },
        { tipo: 'AJUSTE_CONSUMO', lote: 'L-B', cantidad: -2 },
      ]);
    });
  });

  describe('D2b: monitoreo sin consumo', () => {
    it('cierra declarando «sin aplicación» sin inventar cantidades y no toca el stock', async () => {
      await entrada(10);
      const inspeccionId = await abrirInspeccion();
      const res = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos: [], sinAplicacion: true }, tecnico);
      expect(res.status).toBe(201);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(10);
    });

    it('el PDF solo recibe «sin aplicación» si el técnico lo declaró; un cierre sin datos no lo afirma', async () => {
      const datos = t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS);
      const informeDe = async (cuerpo: object) => {
        const inspeccionId = await abrirInspeccion();
        expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, cuerpo, tecnico)).status).toBe(201);
        const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
        return datos.cargar(rows[0].id);
      };
      expect(await informeDe({ consumos: [], sinAplicacion: true })).toMatchObject({ insumos: [], sinAplicacion: true });
      // La app vuelve a cerrar sin datos cuando el servidor rechaza los insumos (400): se aplicó producto, pero no consta.
      expect(await informeDe({})).toMatchObject({ insumos: [], sinAplicacion: false });
    });

    it('rechaza (400) declarar sin aplicación y a la vez enviar consumos', async () => {
      const inspeccionId = await abrirInspeccion();
      const res = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos: [consumo(1)], sinAplicacion: true }, tecnico);
      expect(res.status).toBe(400);
    });
  });

  describe('GAF-78: descuento al cerrar el servicio', () => {
    it('cerrar una inspección descuenta una sola vez lo consumido, convertido a la unidad del insumo', async () => {
      await entrada(10);
      const inspeccionId = await abrirInspeccion();

      expect((await cerrar(inspeccionId, [consumo(500, 'ml')])).status).toBe(201);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(9.5);

      // Un segundo cierre choca (409) y no descuenta otra vez.
      expect((await cerrar(inspeccionId, [consumo(500, 'ml')])).status).toBe(409);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(9.5);

      const { rows } = await t.db.query(
        `SELECT tipo, cantidad::float AS cantidad, unidad, cantidad_registrada::float AS registrada, unidad_registrada, lote, actor_usuario
         FROM inventario_movimientos WHERE inspeccion_id = $1`,
        [inspeccionId],
      );
      expect(rows).toEqual([
        { tipo: 'CONSUMO', cantidad: -0.5, unidad: 'L', registrada: 500, unidad_registrada: 'ml', lote: 'L-100', actor_usuario: 'TEC.INV' },
      ]);
    });

    it('volver a cerrar tras OBSERVADO no descuenta dos veces: solo registra la diferencia', async () => {
      await entrada(10);
      const inspeccionId = await abrirInspeccion();
      expect((await cerrar(inspeccionId, [consumo(1)])).status).toBe(201);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(9);

      await observar(inspeccionId);
      expect((await cerrar(inspeccionId, [consumo(1)])).status).toBe(201);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(9);

      await observar(inspeccionId);
      expect((await cerrar(inspeccionId, [consumo(1500, 'ml')])).status).toBe(201);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(8.5);

      await observar(inspeccionId);
      expect((await cerrar(inspeccionId, [])).status).toBe(201);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(10);

      const { rows } = await t.db.query(
        'SELECT tipo, cantidad::float AS cantidad FROM inventario_movimientos WHERE inspeccion_id = $1 ORDER BY created_at',
        [inspeccionId],
      );
      expect(rows).toEqual([
        { tipo: 'CONSUMO', cantidad: -1 },
        { tipo: 'AJUSTE_CONSUMO', cantidad: -0.5 },
        { tipo: 'AJUSTE_CONSUMO', cantidad: 1.5 },
      ]);
    });

    it('el stock puede quedar negativo: el cierre del técnico nunca se bloquea, pero se informa como stock insuficiente', async () => {
      const inspeccionId = await abrirInspeccion();
      expect((await cerrar(inspeccionId, [consumo(2)])).status).toBe(201);
      expect(await stockDelInsumo()).toMatchObject({ cantidadDisponible: -2, stockInsuficiente: true });
      expect((await alertas()).items).toEqual([
        expect.objectContaining({ tipo: 'STOCK_INSUFICIENTE', insumoId: esc.insumoId, cantidadDisponible: -2, faltante: 2 }),
      ]);

      // Una entrada que cubre el faltante quita la alerta.
      await entrada(2);
      expect(await stockDelInsumo()).toMatchObject({ cantidadDisponible: 0, stockInsuficiente: false });
      expect((await alertas()).items).toEqual([]);
    });

    it('una unidad incompatible no descuenta: queda como alerta pendiente hasta un recierre con unidad compatible', async () => {
      await entrada(10);
      const inspeccionId = await abrirInspeccion();

      expect((await cerrar(inspeccionId, [consumo(300, 'g')])).status).toBe(201);

      expect((await stockDelInsumo()).cantidadDisponible).toBe(10);
      expect((await alertas()).items).toEqual([
        expect.objectContaining({
          tipo: 'CONSUMO_SIN_CONVERSION',
          insumoId: esc.insumoId,
          inspeccionId,
          lote: 'L-100',
          cantidadRegistrada: 300,
          unidadRegistrada: 'g',
          motivo: 'La unidad g no se puede convertir a L',
        }),
      ]);

      await observar(inspeccionId);
      expect((await cerrar(inspeccionId, [consumo(300, 'ml')])).status).toBe(201);
      expect((await stockDelInsumo()).cantidadDisponible).toBe(9.7);
      expect((await alertas()).items).toEqual([]);
    });
  });

  describe('GAF-79: umbral mínimo y alertas de stock bajo', () => {
    it('al llegar al umbral aparece la alerta y una entrada la quita; el umbral queda en la auditoría', async () => {
      await entrada(10);
      const umbral = await http.put(`/inventario/insumos/${esc.insumoId}/umbral`, { umbralMinimo: 9 }, admin);
      expect(umbral.status).toBe(200);
      expect(umbral.body).toMatchObject({ umbralMinimo: 9, bajoUmbral: false });
      expect((await alertas()).items).toEqual([]);

      const inspeccionId = await abrirInspeccion();
      expect((await cerrar(inspeccionId, [consumo(1)])).status).toBe(201);

      const conAlerta = await alertas(admin);
      expect(conAlerta.total).toBe(1);
      expect(conAlerta.items).toEqual([
        { tipo: 'STOCK_BAJO', insumoId: esc.insumoId, nombreComercial: esc.insumoOriginal.nombreComercial, unidadMedida: 'L', cantidadDisponible: 9, umbralMinimo: 9 },
      ]);
      expect((await stockDelInsumo()).bajoUmbral).toBe(true);
      const delPanel = async () =>
        ((await http.get('/estadisticas/alertas', supervisor)).body.alertas as Array<{ id: string; categoria: string }>).filter(
          (a) => a.categoria === 'STOCK_BAJO',
        );
      expect(await delPanel()).toEqual([expect.objectContaining({ id: `STOCK_BAJO:${esc.insumoId}`, severidad: 'MEDIA' })]);

      expect((await entrada(0.5)).status).toBe(201);
      expect((await alertas()).items).toEqual([]);
      expect(await delPanel()).toEqual([]);

      const eventos = await t.db.query(
        `SELECT payload_anterior, payload_nuevo FROM auditoria_eventos WHERE modulo = 'INVENTARIO' AND accion = 'UMBRAL_STOCK'`,
      );
      expect(eventos.rows).toEqual([{ payload_anterior: { umbralMinimo: null }, payload_nuevo: { umbralMinimo: 9 } }]);
    });

    it('solo el Administrador fija el umbral; el Técnico no ve las alertas', async () => {
      expect((await http.put(`/inventario/insumos/${esc.insumoId}/umbral`, { umbralMinimo: 1 }, supervisor)).status).toBe(403);
      expect((await http.get('/inventario/alertas', tecnico)).status).toBe(403);
    });

    it('quitar el umbral (null) quita la alerta', async () => {
      await http.put(`/inventario/insumos/${esc.insumoId}/umbral`, { umbralMinimo: 5 }, admin);
      expect((await alertas()).total).toBe(1);
      expect((await http.put(`/inventario/insumos/${esc.insumoId}/umbral`, { umbralMinimo: null }, admin)).status).toBe(200);
      expect((await alertas()).total).toBe(0);
    });
  });
});
