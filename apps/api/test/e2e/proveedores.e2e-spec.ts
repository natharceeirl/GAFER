/**
 * proveedores.e2e-spec.ts
 * Catálogo de proveedores contra la aplicación real y PostgreSQL: alta, corrección, estado, permisos, auditoría y
 * semilla de la migración 043 a partir de los nombres ya escritos en insumos y entradas.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';

const RUTA = '/mantenimiento/proveedores';
const migracion = (sentido: 'up' | 'down') => readFileSync(join(__dirname, `../../../../infra/migrations/043_proveedores.${sentido}.sql`), 'utf8');

describe('Proveedores (E2E)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let admin: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.PROV');
  });

  afterAll(async () => {
    await t.close();
  });

  const entrada = (lote: string, proveedor: string) =>
    http.post('/inventario/entradas', { insumoId: esc.insumoId, lote, cantidad: 2, fecha: '2026-12-01', fechaVencimiento: '2027-12-31', proveedor }, admin);

  const nombres = async () => (await http.get(RUTA, admin)).body.items.map((p: { razonSocial: string }) => p.razonSocial);

  it('registra, corrige y desactiva, y deja cada cambio en la auditoría', async () => {
    const alta = await http.post(RUTA, { razonSocial: '  Agro   Demo S.A.C. ', ruc: '20508565446', contactoNombre: 'Ana', contactoTelefono: '958123456', contactoCorreo: 'ventas@demo.pe' }, admin);
    expect(alta.status).toBe(201);
    expect(alta.body).toMatchObject({ razonSocial: 'Agro Demo S.A.C.', ruc: '20508565446', estado: 'ACTIVO' });

    const edicion = await http.patch(`${RUTA}/${alta.body.id}`, { ruc: null, contactoNombre: 'Luis' }, admin);
    expect(edicion.status).toBe(200);
    expect(edicion.body).toMatchObject({ razonSocial: 'Agro Demo S.A.C.', ruc: null, contactoNombre: 'Luis', contactoCorreo: 'ventas@demo.pe' });

    expect((await http.patch(`${RUTA}/${alta.body.id}`, { estado: 'INACTIVO' }, admin)).body.estado).toBe('INACTIVO');
    expect((await http.get(RUTA, admin)).body.items).toEqual([expect.objectContaining({ id: alta.body.id, estado: 'INACTIVO' })]);

    const { rows } = await t.db.query(`SELECT accion, actor_usuario FROM auditoria_eventos WHERE entidad = 'proveedor' ORDER BY created_at`);
    expect(rows).toEqual(['CREAR_PROVEEDOR', 'ACTUALIZAR_PROVEEDOR', 'DESACTIVAR_PROVEEDOR'].map((accion) => ({ accion, actor_usuario: 'ADM.PROV' })));
  });

  it('la razón social es única sin distinguir mayúsculas ni espacios, y los datos opcionales se validan', async () => {
    const primero = await http.post(RUTA, { razonSocial: 'Química Ñandú' }, admin);
    expect(primero.status).toBe(201);
    expect((await http.post(RUTA, { razonSocial: ' QUÍMICA   ÑANDÚ ' }, admin)).status).toBe(409);
    const otro = await http.post(RUTA, { razonSocial: 'Otro' }, admin);
    expect((await http.patch(`${RUTA}/${otro.body.id}`, { razonSocial: 'química ñandú' }, admin)).status).toBe(409);
    expect((await http.post(RUTA, { razonSocial: ' ' }, admin)).status).toBe(400);
    expect((await http.post(RUTA, { razonSocial: 'X', ruc: '123' }, admin)).status).toBe(400);
    expect((await http.patch(`${RUTA}/00000000-0000-4000-8000-000000000000`, { estado: 'INACTIVO' }, admin)).status).toBe(404);
  });

  it('solo el Administrador escribe; lee quien lee el catálogo de insumos', async () => {
    const supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.PROV');
    const tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.PROV' });
    expect((await http.get(RUTA, tecnico)).status).toBe(200);
    expect((await http.get(RUTA, supervisor)).status).toBe(403);
    expect((await http.post(RUTA, { razonSocial: 'X' }, supervisor)).status).toBe(403);
    expect((await http.post(RUTA, { razonSocial: 'X' }, tecnico)).status).toBe(403);
  });

  it('al renombrar, los movimientos conservan el nombre registrado y el insumo pasa al nuevo', async () => {
    const alta = await http.post(RUTA, { razonSocial: 'Nombre Antiguo' }, admin);
    await http.patch(`/mantenimiento/insumos/${esc.insumoId}`, { proveedor: 'Nombre Antiguo' }, admin);
    expect((await entrada('L-1', 'Nombre Antiguo')).status).toBe(201);

    expect((await http.patch(`${RUTA}/${alta.body.id}`, { razonSocial: 'Nombre Nuevo', estado: 'INACTIVO' }, admin)).status).toBe(200);

    const movimientos = (await http.get(`/inventario/movimientos?insumoId=${esc.insumoId}`, admin)).body.items;
    expect(movimientos.map((m: { proveedor: string }) => m.proveedor)).toEqual(['Nombre Antiguo']);
    expect((await http.get(`/mantenimiento/insumos/${esc.insumoId}`, admin)).body.proveedor).toBe('Nombre Nuevo');
  });

  it('la entrada de inventario solo admite un proveedor activo del catálogo y guarda su nombre tal como figura allí', async () => {
    const alta = await http.post(RUTA, { razonSocial: 'Agro Demo S.A.C.' }, admin);
    const ajena = await entrada('L-1', 'No Existe');
    expect(ajena.status).toBe(400);
    expect(ajena.body.errors).toEqual([expect.objectContaining({ path: 'proveedor' })]);

    expect((await entrada('L-1', 'agro  demo s.a.c.')).status).toBe(201);
    await http.patch(`${RUTA}/${alta.body.id}`, { estado: 'INACTIVO' }, admin);
    expect((await entrada('L-2', 'Agro Demo S.A.C.')).status).toBe(400);

    const movimientos = (await http.get(`/inventario/movimientos?insumoId=${esc.insumoId}`, admin)).body.items;
    expect(movimientos.map((m: { proveedor: string }) => m.proveedor)).toEqual(['Agro Demo S.A.C.']);
  });

  it('el proveedor habitual del insumo sale del catálogo; el que ya tenía se conserva aunque esté inactivo', async () => {
    const alta = await http.post(RUTA, { razonSocial: 'Agro Demo' }, admin);
    const insumo = `/mantenimiento/insumos/${esc.insumoId}`;
    expect((await http.patch(insumo, { proveedor: 'No Existe' }, admin)).status).toBe(400);
    expect((await http.patch(insumo, { proveedor: 'AGRO DEMO' }, admin)).body.proveedor).toBe('Agro Demo');

    await http.patch(`${RUTA}/${alta.body.id}`, { estado: 'INACTIVO' }, admin);
    expect((await http.patch(insumo, { proveedor: 'Agro Demo', dosisEstandar: '9 ml/L' }, admin)).status).toBe(200);
    expect((await http.patch(insumo, { proveedor: null }, admin)).body.proveedor).toBeNull();
    expect((await http.patch(insumo, { proveedor: 'Agro Demo' }, admin)).status).toBe(400);
  });

  it('la migración 043 toma los nombres ya usados sin repetirlos y no los vuelve a crear al reaplicarse', async () => {
    // Nombres escritos a mano antes de que existiera el catálogo.
    for (const [lote, nombre] of [['L-1', 'Distribuidora Demo'], ['L-2', 'DISTRIBUIDORA  DEMO'], ['L-3', 'Distribuidora Demo']]) {
      await t.db.query(
        `INSERT INTO inventario_movimientos (insumo_id, tipo, cantidad, unidad, lote, proveedor, fecha) VALUES ($1, 'ENTRADA', 2, 'L', $2, $3, '2026-12-01')`,
        [esc.insumoId, lote, nombre],
      );
    }
    await t.db.query('UPDATE insumos SET proveedor = $2 WHERE id = $1', [esc.insumoId, ' Agro Demo ']);

    await t.db.query(migracion('down'));
    await t.db.query(migracion('up'));
    expect(await nombres()).toEqual(['Agro Demo', 'Distribuidora Demo']);

    const [agro] = (await http.get(RUTA, admin)).body.items;
    await http.patch(`${RUTA}/${agro.id}`, { razonSocial: 'Agro Renombrada' }, admin);
    await t.db.query(migracion('up'));
    expect(await nombres()).toEqual(['Agro Renombrada', 'Distribuidora Demo']);
  });
});
