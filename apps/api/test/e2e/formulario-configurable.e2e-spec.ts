/**
 * formulario-configurable.e2e-spec.ts
 * Spec §4, §7.7 y §13: catálogos del formulario de campo, vínculos, etiquetas de códigos fijos y campos personalizados.
 */
import { CatalogoTextoSchema, ConfiguracionFormularioSchema, DISTRITOS_AREQUIPA } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { api, Api } from '../support/fixtures';

describe('Formulario de campo configurable (§4, §7.7, §13)', () => {
  let t: TestApp;
  let admin: Api;
  let supervisor: Api;
  let tecnico: Api;

  beforeAll(async () => {
    t = await createTestApp();
    admin = api(t.baseUrl);
    supervisor = api(t.baseUrl, 'SUPERVISOR');
    tecnico = api(t.baseUrl, 'TECNICO_OPERADOR');
  });

  beforeEach(async () => {
    await resetDb(t.db);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('Catálogos de texto', () => {
    it('sin ?todos entrega solo los catálogos que validan las apps instaladas', async () => {
      const res = await tecnico.get('/mantenimiento/catalogos-texto');
      expect(res.status).toBe(200);
      expect(res.body.map((c: { id: string }) => c.id).sort()).toEqual(
        ['acciones-correctivas', 'giros', 'hallazgos', 'observaciones', 'recomendaciones'].sort(),
      );
      // Una app anterior valida la lista completa con su esquema: no debe fallar.
      expect(CatalogoTextoSchema.array().safeParse(res.body).success).toBe(true);
    });

    it('con ?todos=true entrega los del formulario con los valores que la app traía escritos', async () => {
      const res = await tecnico.get('/mantenimiento/catalogos-texto?todos=true');
      expect(res.status).toBe(200);
      const de = (id: string) => res.body.find((c: { id: string }) => c.id === id)?.items;
      expect(de('metodos-aplicacion')).toEqual(['Aspersión', 'Nebulización', 'Termonebulización', 'Cebado', 'Fumigación', 'Gel', 'Espolvoreo']);
      expect(de('estados-generales')).toEqual(['Bueno', 'Regular', 'Deficiente']);
      expect(de('niveles-infestacion')).toEqual(['Nulo', 'Bajo', 'Moderado', 'Alto']);
      expect(de('causas-malas-condiciones')).toEqual(['Agua', 'Polvo', 'Calor']);
      expect(de('tipos-infestacion').length).toBeGreaterThan(0);
    });

    it('los distritos traen la provincia de Arequipa y se amplían desde el alta de una sede', async () => {
      const distritos = await admin.get('/mantenimiento/catalogos-texto/distritos');
      expect(distritos.status).toBe(200);
      expect(distritos.body.items).toEqual([...DISTRITOS_AREQUIPA]);

      expect((await admin.post('/mantenimiento/catalogos-texto/distritos/items', { item: 'Mollendo' })).status).toBe(201);
      expect((await admin.get('/mantenimiento/catalogos-texto/distritos')).body.items).toContain('Mollendo');
    });

    it('el Supervisor edita un catálogo del formulario y agrega opciones', async () => {
      const put = await supervisor.put('/mantenimiento/catalogos-texto/niveles-infestacion', { items: ['Nulo', 'Bajo', 'Moderado', 'Alto', 'Severo'] });
      expect(put.status).toBe(200);
      const res = await tecnico.get('/mantenimiento/catalogos-texto/niveles-infestacion');
      expect(res.body.items).toContain('Severo');
    });

    it.each(['hallazgos', 'acciones-correctivas', 'observaciones', 'recomendaciones', 'giros'])(
      '§7.7: el Supervisor agrega y edita textos de %s',
      async (id) => {
        const agregado = await supervisor.post(`/mantenimiento/catalogos-texto/${id}/items`, { item: 'Texto del Supervisor' });
        expect(agregado.status).toBe(201);
        const items = [...agregado.body.items.filter((i: string) => i !== 'Texto del Supervisor'), 'Texto editado'];
        const editado = await supervisor.put(`/mantenimiento/catalogos-texto/${id}`, { items });
        expect(editado.status).toBe(200);
        expect(editado.body.items).toEqual(items);
      },
    );

    it('§7.7: "Motivos de modificación" lo edita solo el Administrador', async () => {
      expect((await supervisor.post('/mantenimiento/catalogos-texto/motivos-modificacion/items', { item: 'Otro' })).status).toBe(403);
      expect((await supervisor.put('/mantenimiento/catalogos-texto/motivos-modificacion', { items: ['Otro'] })).status).toBe(403);
      expect((await admin.post('/mantenimiento/catalogos-texto/motivos-modificacion/items', { item: 'Otro' })).status).toBe(201);
    });

    it('vincula hallazgos a servicios y acciones a hallazgos; el técnico los recibe', async () => {
      const hallazgos = await supervisor.put('/mantenimiento/catalogos-texto/hallazgos/vinculos', {
        vinculos: { 'Roedores vivos': { servicios: ['DRT'] } },
      });
      expect(hallazgos.status).toBe(200);
      expect(hallazgos.body.vinculos).toEqual({ 'Roedores vivos': { servicios: ['DRT'] } });

      const acciones = await admin.put('/mantenimiento/catalogos-texto/acciones-correctivas/vinculos', {
        vinculos: { 'Refuerzo de cebado': { servicios: ['DRT'], hallazgos: ['Roedores vivos'] } },
      });
      expect(acciones.status).toBe(200);

      const lista = await tecnico.get('/mantenimiento/catalogos-texto');
      const acc = lista.body.find((c: { id: string }) => c.id === 'acciones-correctivas');
      expect(acc.vinculos['Refuerzo de cebado']).toEqual({ servicios: ['DRT'], hallazgos: ['Roedores vivos'] });

      // Quitar el item borra su vínculo.
      await admin.put('/mantenimiento/catalogos-texto/hallazgos', { items: ['Excretas frescas'] });
      const tras = await tecnico.get('/mantenimiento/catalogos-texto/hallazgos');
      expect(tras.body.vinculos).toBeUndefined();
    });

    it('rechaza vínculos de un técnico, en un catálogo sin vínculos o de un item inexistente', async () => {
      expect((await tecnico.put('/mantenimiento/catalogos-texto/hallazgos/vinculos', { vinculos: {} })).status).toBe(403);
      expect((await admin.put('/mantenimiento/catalogos-texto/observaciones/vinculos', { vinculos: {} })).status).toBe(400);
      expect(
        (await admin.put('/mantenimiento/catalogos-texto/hallazgos/vinculos', { vinculos: { Inexistente: { servicios: ['DRT'] } } })).status,
      ).toBe(400);
      expect(
        (await admin.put('/mantenimiento/catalogos-texto/hallazgos/vinculos', { vinculos: { 'Roedores vivos': { servicios: ['XYZ'] } } })).status,
      ).toBe(400);
    });
  });

  describe('Etiquetas de códigos fijos', () => {
    it('lista las etiquetas iniciales y cambia el texto de un código', async () => {
      const lista = await tecnico.get('/mantenimiento/etiquetas-catalogo');
      expect(lista.status).toBe(200);
      const cebo = lista.body.find((c: { id: string }) => c.id === 'tipos-cebo');
      expect(cebo.opciones).toContainEqual({ codigo: 'BLOQUE_5G', etiqueta: 'Bloque de 5 g' });

      const opciones = cebo.opciones.map((o: { codigo: string; etiqueta: string }) =>
        o.codigo === 'PELLETS' ? { ...o, etiqueta: 'Pellet granulado' } : o,
      );
      const put = await admin.put('/mantenimiento/etiquetas-catalogo/tipos-cebo', { opciones });
      expect(put.status).toBe(200);
      const tras = await tecnico.get('/mantenimiento/etiquetas-catalogo');
      expect(tras.body.find((c: { id: string }) => c.id === 'tipos-cebo').opciones).toContainEqual({ codigo: 'PELLETS', etiqueta: 'Pellet granulado' });
    });

    it('no admite códigos nuevos ni catálogos desconocidos, ni ediciones del técnico', async () => {
      const lista = await admin.get('/mantenimiento/etiquetas-catalogo');
      const equipo = lista.body.find((c: { id: string }) => c.id === 'tipos-equipo');
      expect(
        (await admin.put('/mantenimiento/etiquetas-catalogo/tipos-equipo', { opciones: [...equipo.opciones, { codigo: 'DRON', etiqueta: 'Dron' }] }))
          .status,
      ).toBe(400);
      expect((await admin.put('/mantenimiento/etiquetas-catalogo/otro', { opciones: equipo.opciones })).status).toBe(404);
      expect((await tecnico.put('/mantenimiento/etiquetas-catalogo/tipos-equipo', { opciones: equipo.opciones })).status).toBe(403);
    });

    it('opciones personalizadas: códigos de 2 a 40 caracteres y ninguna para los tipos de cebo', async () => {
      const agregar = (id: string, codigo: string) => admin.post(`/mantenimiento/catalogos-personalizados/${id}`, { codigo, etiqueta: 'Nueva' });
      expect((await agregar('tipos-cebo', 'GRANULADO')).status).toBe(400);
      expect((await agregar('tipos-equipo', 'A')).status).toBe(400);
      expect((await agregar('tipos-equipo', 'A'.repeat(41))).status).toBe(400);
      expect((await agregar('tipos-equipo', 'dron')).status).toBe(201);
      expect((await admin.get('/mantenimiento/catalogos-personalizados')).body).toEqual({
        'tipos-equipo': [{ codigo: 'DRON', etiqueta: 'Nueva', activo: true }],
      });
    });

    it('son catálogos de códigos, no de texto: el Supervisor los lee pero no los edita (§12)', async () => {
      const lista = await supervisor.get('/mantenimiento/etiquetas-catalogo');
      expect(lista.status).toBe(200);
      const equipo = lista.body.find((c: { id: string }) => c.id === 'tipos-equipo');
      expect((await supervisor.put('/mantenimiento/etiquetas-catalogo/tipos-equipo', { opciones: equipo.opciones })).status).toBe(403);
      expect((await supervisor.get('/mantenimiento/catalogos-personalizados')).status).toBe(403);
    });
  });

  describe('Campos personalizados (§4.5)', () => {
    const campo = {
      tipoServicio: 'DSS',
      bloque: 'DIAGNOSTICO',
      etiqueta: 'Temperatura de la cámara',
      tipo: 'NUMERO',
      requerido: true,
    };

    it('el Administrador crea, edita y desactiva; el técnico recibe solo los activos', async () => {
      const creado = await admin.post('/mantenimiento/campos-personalizados', campo);
      expect(creado.status).toBe(201);
      expect(creado.body).toMatchObject({ ...campo, opciones: [], orden: 0, activo: true });

      const lista = await admin.post('/mantenimiento/campos-personalizados', {
        ...campo,
        tipoServicio: null,
        bloque: 'CONFORMIDAD',
        etiqueta: 'Turno',
        tipo: 'LISTA',
        opciones: ['Mañana', 'Tarde'],
        requerido: false,
      });
      expect(lista.status).toBe(201);

      const editado = await admin.patch(`/mantenimiento/campos-personalizados/${creado.body.id}`, { activo: false });
      expect(editado.status).toBe(200);
      expect(editado.body.activo).toBe(false);

      expect((await admin.get('/mantenimiento/campos-personalizados')).body).toHaveLength(2);
      const delTecnico = await tecnico.get('/mantenimiento/campos-personalizados');
      expect(delTecnico.body.map((c: { etiqueta: string }) => c.etiqueta)).toEqual(['Turno']);

      const configuracion = await tecnico.get('/mantenimiento/configuracion-formulario');
      expect(configuracion.status).toBe(200);
      const parsed = ConfiguracionFormularioSchema.parse(configuracion.body);
      expect(parsed.camposPersonalizados.map((c) => c.etiqueta)).toEqual(['Turno']);
      expect(parsed.etiquetas.map((e) => e.id)).toEqual(['presentaciones-insumo', 'tipos-equipo', 'tipos-cebo']);
    });

    it('solo el Administrador define campos y una lista exige opciones', async () => {
      expect((await supervisor.post('/mantenimiento/campos-personalizados', campo)).status).toBe(403);
      expect((await admin.post('/mantenimiento/campos-personalizados', { ...campo, tipo: 'LISTA' })).status).toBe(400);
      expect((await admin.post('/mantenimiento/campos-personalizados', { ...campo, bloque: 'FOTOGRAFIAS' })).status).toBe(400);
      expect((await admin.patch('/mantenimiento/campos-personalizados/00000000-0000-4000-8000-000000000000', { activo: false })).status).toBe(404);
    });
  });
});
