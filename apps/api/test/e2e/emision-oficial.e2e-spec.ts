/**
 * Modo de operación `produccion` contra la base real: con los datos que dejan las migraciones no se aprueba ningún
 * informe; al completarlos por la misma API que usa «Mantenimiento → Empresa y firma», sí.
 */
import { createTestApp, TestApp } from '../support/app';
import { autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario } from '../support/fixtures';

describe('Emisión oficial con GAFER_MODO_OPERACION=produccion (e2e)', () => {
  let t: TestApp;
  let http: Api;
  const modoOriginal = process.env.GAFER_MODO_OPERACION;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    await resetDb(t.db);
    process.env.GAFER_MODO_OPERACION = 'produccion';
  });

  afterAll(async () => {
    if (modoOriginal === undefined) delete process.env.GAFER_MODO_OPERACION;
    else process.env.GAFER_MODO_OPERACION = modoOriginal;
    await t.close();
  });

  it('rechaza los datos de fábrica, dice qué completar y dónde, y aprueba al completarlos', async () => {
    const esc = await crearEscenario(http);
    const supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.UNO');
    const admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.UNO');
    const { body: doc } = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'INFORME', proyectoId: esc.proyectoId }, supervisor);
    const transicionar = (nuevoEstado: string) => http.post(`/documentos/${doc.id}/transicion`, { nuevoEstado }, supervisor);
    await transicionar('CERRADO');
    await transicionar('ENVIADO_A_REVISION');

    const deFabrica = await transicionar('APROBADO');
    expect(deFabrica.status).toBe(409);
    for (const parte of ['la razón social', 'el RUC', 'el nombre del Director Técnico', 'el CIP', 'la resolución sanitaria', '«Mantenimiento → Empresa y firma»']) {
      expect(deFabrica.body.message).toContain(parte);
    }

    // H-020: con CIP y resolución reales, el nombre de demostración y la empresa vacía pasaban.
    const parcial = await http.patch('/mantenimiento/configuracion', { director: { nombre: 'Ing. Director Demo', cip: '72431' }, resolucionSanitaria: '0045-2026-DESA/MINSA' }, admin);
    expect(parcial.status).toBe(200);
    const conNombreDemo = await transicionar('APROBADO');
    expect(conNombreDemo.status).toBe(409);
    expect(conNombreDemo.body.message).toContain('Debe reemplazar el nombre del Director Técnico');
    expect(conNombreDemo.body.message).toContain('Debe configurar el RUC de la empresa');

    const completa = await http.patch('/mantenimiento/configuracion', {
      director: { nombre: 'Ing. Ana Torres Vega', cip: '72431' },
      parametros: { empresa: { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456786' } },
    }, admin);
    expect(completa.status).toBe(200);
    const aprobado = await transicionar('APROBADO');
    expect(aprobado.status).toBe(201);
    expect(aprobado.body.estado).toBe('APROBADO');
  });
});
