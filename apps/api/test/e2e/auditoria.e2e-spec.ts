/**
 * auditoria.e2e-spec.ts
 * GAF-75: registro de auditoría completo contra PostgreSQL real. Inmutabilidad en la base (migración 017),
 * consulta y exportación exclusivas del Administrador, filtros y CSV.
 *
 * Historial de versiones
 *   v1.0  2026-12-03  ihuayhuam  Creación del archivo.
 */
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal, crearUsuarioConClave } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario } from '../support/fixtures';

const BOM = '﻿';

/** Inserta un evento directamente en la base, con la fecha indicada. */
async function insertarEvento(
  t: TestApp,
  evento: Partial<{
    actorId: string | null;
    actorUsuario: string;
    actorRol: string;
    modulo: string;
    accion: string;
    entidad: string;
    entidadId: string;
    anterior: object | null;
    nuevo: object | null;
    createdAt: string;
  }> = {},
): Promise<string> {
  const res = await t.db.query(
    `INSERT INTO auditoria_eventos (actor_id, actor_usuario, actor_rol, modulo, accion, entidad, entidad_id, payload_anterior, payload_nuevo, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10) RETURNING id`,
    [
      evento.actorId ?? null,
      evento.actorUsuario ?? 'ADMIN.UNO',
      evento.actorRol ?? 'ADMINISTRADOR',
      evento.modulo ?? 'MANTENIMIENTO',
      evento.accion ?? 'ACTUALIZAR_CLIENTE',
      evento.entidad ?? 'cliente',
      evento.entidadId ?? 'c-1',
      evento.anterior === undefined ? null : JSON.stringify(evento.anterior),
      evento.nuevo === undefined ? null : JSON.stringify(evento.nuevo),
      evento.createdAt ?? new Date().toISOString(),
    ],
  );
  return res.rows[0].id as string;
}

describe('Registro de auditoría (GAF-75)', () => {
  let t: TestApp;
  let http: Api;
  let admin: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADMIN.GAF75');
  });

  afterAll(async () => {
    await t.close();
  });

  describe('inmutabilidad en la base (migración 017)', () => {
    it('rechaza UPDATE y DELETE sobre un evento, incluso con SQL directo', async () => {
      const id = await insertarEvento(t, { nuevo: { razonSocial: 'Original' } });

      await expect(
        t.db.query(`UPDATE auditoria_eventos SET payload_nuevo = '{"razonSocial":"Falsa"}'::jsonb WHERE id = $1`, [id]),
      ).rejects.toThrow(/no se modifican ni se borran/);
      await expect(t.db.query(`UPDATE auditoria_eventos SET actor_usuario = 'OTRO' WHERE id = $1`, [id])).rejects.toThrow(
        /no se modifican ni se borran/,
      );
      await expect(t.db.query('DELETE FROM auditoria_eventos WHERE id = $1', [id])).rejects.toThrow(/no se modifican ni se borran/);

      const fila = await t.db.query('SELECT actor_usuario, payload_nuevo FROM auditoria_eventos WHERE id = $1', [id]);
      expect(fila.rows[0]).toEqual({ actor_usuario: 'ADMIN.UNO', payload_nuevo: { razonSocial: 'Original' } });
    });

    it('al borrar a una persona solo se desvincula su ID (ON DELETE SET NULL); el usuario y el rol del evento se conservan', async () => {
      const persona = await crearUsuarioConClave(t.db, 'SUPERVISOR', 'SUP.BORRADO');
      const id = await insertarEvento(t, { actorId: persona.id, actorUsuario: 'SUP.BORRADO', actorRol: 'SUPERVISOR' });

      await t.db.query('DELETE FROM personal WHERE id = $1', [persona.id]);

      const fila = await t.db.query('SELECT actor_id, actor_usuario, actor_rol FROM auditoria_eventos WHERE id = $1', [id]);
      expect(fila.rows[0]).toEqual({ actor_id: null, actor_usuario: 'SUP.BORRADO', actor_rol: 'SUPERVISOR' });
    });

    it('fuera de esa desvinculación, poner actor_id en NULL a mano también se rechaza', async () => {
      const persona = await crearUsuarioConClave(t.db, 'SUPERVISOR', 'SUP.MANUAL');
      const id = await insertarEvento(t, { actorId: persona.id, actorUsuario: 'SUP.MANUAL', actorRol: 'SUPERVISOR' });

      await expect(t.db.query('UPDATE auditoria_eventos SET actor_id = NULL WHERE id = $1', [id])).rejects.toThrow(
        /no se modifican ni se borran/,
      );
    });
  });

  describe('GET /api/auditoria', () => {
    it.each(['SUPERVISOR', 'TECNICO_OPERADOR'] as const)('%s recibe 403 al consultar y al exportar', async (cargo) => {
      expect((await http.get('/auditoria', autorizacion(cargo))).status).toBe(403);
      expect((await http.get('/auditoria/exportar', autorizacion(cargo))).status).toBe(403);
    });

    it('sin sesión responde 401', async () => {
      const anonimo = api(t.baseUrl, null);
      expect((await anonimo.get('/auditoria')).status).toBe(401);
    });

    it('devuelve los eventos del más reciente al más antiguo, paginados', async () => {
      await insertarEvento(t, { accion: 'PRIMERO', createdAt: '2026-05-01T15:00:00Z' });
      await insertarEvento(t, { accion: 'SEGUNDO', createdAt: '2026-05-02T15:00:00Z' });
      await insertarEvento(t, { accion: 'TERCERO', createdAt: '2026-05-03T15:00:00Z' });

      const pagina = await http.get('/auditoria?limit=2&offset=0', admin);
      expect(pagina.status).toBe(200);
      expect(pagina.body.total).toBe(3);
      expect(pagina.body.items.map((e: { accion: string }) => e.accion)).toEqual(['TERCERO', 'SEGUNDO']);

      const siguiente = await http.get('/auditoria?limit=2&offset=2', admin);
      expect(siguiente.body.items.map((e: { accion: string }) => e.accion)).toEqual(['PRIMERO']);
    });

    it('filtra por usuario, rol, módulo, acción, entidad e ID', async () => {
      await insertarEvento(t, { actorUsuario: 'SUP.UNO', actorRol: 'SUPERVISOR', modulo: 'DOCUMENTOS', accion: 'TRANSICION', entidad: 'documento', entidadId: 'd-1' });
      await insertarEvento(t, { actorUsuario: 'SUP.UNO', actorRol: 'SUPERVISOR', modulo: 'DOCUMENTOS', accion: 'DESCARGAR_PDF', entidad: 'documento', entidadId: 'd-1' });
      await insertarEvento(t, { actorUsuario: 'ADMIN.UNO', modulo: 'MANTENIMIENTO', accion: 'ACTUALIZAR_CLIENTE', entidad: 'cliente', entidadId: 'c-1' });

      const consultar = async (query: string) =>
        (await http.get(`/auditoria?${query}`, admin)).body.items.map((e: { accion: string }) => e.accion).sort();

      expect(await consultar('actorUsuario=sup.uno')).toEqual(['DESCARGAR_PDF', 'TRANSICION']);
      expect(await consultar('actorRol=ADMINISTRADOR')).toEqual(['ACTUALIZAR_CLIENTE']);
      expect(await consultar('modulo=DOCUMENTOS&accion=transicion')).toEqual(['TRANSICION']);
      expect(await consultar('entidad=documento&entidadId=d-1')).toEqual(['DESCARGAR_PDF', 'TRANSICION']);
      expect(await consultar('entidad=cliente&entidadId=d-1')).toEqual([]);
    });

    it('filtra por rango de fechas (días completos en hora de Lima)', async () => {
      // 2026-05-02 00:30 en Lima es 05:30 UTC; 2026-05-02 23:30 en Lima es 2026-05-03 04:30 UTC.
      await insertarEvento(t, { accion: 'ANTES', createdAt: '2026-05-02T04:59:00Z' });
      await insertarEvento(t, { accion: 'INICIO_DIA', createdAt: '2026-05-02T05:30:00Z' });
      await insertarEvento(t, { accion: 'FIN_DIA', createdAt: '2026-05-03T04:30:00Z' });
      await insertarEvento(t, { accion: 'DESPUES', createdAt: '2026-05-03T05:01:00Z' });

      const res = await http.get('/auditoria?desde=2026-05-02&hasta=2026-05-02', admin);
      expect(res.body.items.map((e: { accion: string }) => e.accion)).toEqual(['FIN_DIA', 'INICIO_DIA']);
    });

    it('busca texto libre en el usuario, la entidad y los valores anterior y nuevo, sin interpretar comodines', async () => {
      await insertarEvento(t, { accion: 'CON_TEXTO', anterior: { razonSocial: 'Kappa Renovación' }, nuevo: { razonSocial: 'Kappa S.A.' } });
      await insertarEvento(t, { accion: 'SIN_TEXTO', nuevo: { razonSocial: 'Sigma' } });
      await insertarEvento(t, { accion: 'CON_PORCENTAJE', nuevo: { descuento: '100%' } });

      const kappa = await http.get(`/auditoria?texto=${encodeURIComponent('kappa renovación')}`, admin);
      expect(kappa.body.items.map((e: { accion: string }) => e.accion)).toEqual(['CON_TEXTO']);

      const porcentaje = await http.get(`/auditoria?texto=${encodeURIComponent('%')}`, admin);
      expect(porcentaje.body.items.map((e: { accion: string }) => e.accion)).toEqual(['CON_PORCENTAJE']);
    });

    it('rechaza filtros inválidos con 400 nombrando el campo', async () => {
      const res = await http.get('/auditoria?desde=2026-05-10&hasta=2026-05-01', admin);
      expect(res.status).toBe(400);
      expect(res.body.errors).toEqual([expect.objectContaining({ path: 'hasta' })]);
    });
  });

  describe('GET /api/auditoria/exportar', () => {
    it('entrega un CSV UTF-8 con BOM, separado por punto y coma, con los mismos filtros, y la exportación queda auditada', async () => {
      await insertarEvento(t, {
        accion: 'ACTUALIZAR_CLIENTE',
        entidadId: 'c-1',
        anterior: { razonSocial: 'Kappa; "Antigua"' },
        nuevo: { razonSocial: 'Kappa Nueva' },
        createdAt: '2026-05-02T15:04:05Z',
      });
      await insertarEvento(t, { modulo: 'DOCUMENTOS', accion: 'DESCARGAR_PDF', entidad: 'documento', entidadId: 'd-1' });

      const res = await http.get('/auditoria/exportar?modulo=MANTENIMIENTO', admin).buffer(true).parse((r, cb) => {
        const partes: Buffer[] = [];
        r.on('data', (c: Buffer) => partes.push(c));
        r.on('end', () => cb(null, Buffer.concat(partes)));
      });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="auditoria-\d{8}-\d{6}\.csv"$/);
      const texto = (res.body as Buffer).toString('utf-8');
      expect(texto.startsWith(BOM)).toBe(true);
      const lineas = texto.slice(1).split('\r\n');
      expect(lineas[0]).toBe('Fecha (Lima);Usuario;Rol;Módulo;Acción;Entidad;ID entidad;Valor anterior;Valor nuevo;Detalles;ID evento');
      expect(lineas).toHaveLength(3); // cabecera, un evento y la línea vacía final
      expect(lineas[1]).toMatch(
        /^2026-05-02 10:04:05;ADMIN\.UNO;ADMINISTRADOR;MANTENIMIENTO;ACTUALIZAR_CLIENTE;cliente;c-1;"\{""razonSocial"":""Kappa; \\""Antigua\\""""\}";"\{""razonSocial"":""Kappa Nueva""\}";\{\};[0-9a-f-]{36}$/,
      );

      const exportacion = await t.db.query(
        `SELECT actor_usuario, actor_rol, modulo, accion, entidad, payload_nuevo FROM auditoria_eventos WHERE accion = 'EXPORTAR_AUDITORIA'`,
      );
      expect(exportacion.rows).toEqual([
        {
          actor_usuario: 'ADMIN.GAF75',
          actor_rol: 'ADMINISTRADOR',
          modulo: 'AUDITORIA',
          accion: 'EXPORTAR_AUDITORIA',
          entidad: 'auditoria_eventos',
          payload_nuevo: { filtros: { modulo: 'MANTENIMIENTO' }, filas: 1 },
        },
      ]);
    });

    it('con más de 50 000 eventos responde 422 pidiendo acotar los filtros, y no exporta', async () => {
      await t.db.query(
        `INSERT INTO auditoria_eventos (actor_usuario, actor_rol, modulo, accion, entidad, entidad_id)
         SELECT 'ADMIN.UNO', 'ADMINISTRADOR', 'MANTENIMIENTO', 'MASIVO', 'cliente', g::text FROM generate_series(1, 50001) g`,
      );

      const res = await http.get('/auditoria/exportar?accion=MASIVO', admin);
      expect(res.status).toBe(422);
      expect(res.body.message).toBe(
        'La exportación tiene 50001 eventos y el máximo es 50000. Acote los filtros (por ejemplo, el rango de fechas) e intente de nuevo.',
      );
      const exportaciones = await t.db.query(`SELECT count(*)::int AS n FROM auditoria_eventos WHERE accion = 'EXPORTAR_AUDITORIA'`);
      expect(exportaciones.rows[0].n).toBe(0);
    });
  });

  describe('nombre de la entidad', () => {
    it('lo toma del evento o lo busca en la base; si la entidad no existe es null', async () => {
      const esc = await crearEscenario(http);
      const insumo = (await t.db.query('SELECT id, nombre_comercial FROM insumos LIMIT 1')).rows[0];
      const persona = (await t.db.query('SELECT id, nombres, apellidos FROM personal LIMIT 1')).rows[0];
      const cliente = (await t.db.query('SELECT razon_social FROM clientes WHERE id = $1', [esc.clienteId])).rows[0].razon_social as string;
      const sede = (await t.db.query('SELECT nombre FROM proyectos WHERE id = $1', [esc.proyectoId])).rows[0].nombre as string;
      const visita = (
        await t.db.query(`INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1, $2, $3, '2026-05-01', '08:00') RETURNING id`, [
          esc.clienteId,
          esc.proyectoId,
          esc.servicioId,
        ])
      ).rows[0].id as string;
      const documento = (
        await t.db.query(`INSERT INTO documentos (cliente_id, tipo, fecha) VALUES ($1, 'INFORME', '2026-05-01') RETURNING id`, [esc.clienteId])
      ).rows[0].id as string;
      const catalogo = (await t.db.query(`SELECT id, titulo FROM catalogos_texto ORDER BY id LIMIT 1`)).rows[0];

      const casos: Array<[string, string, string | null]> = [
        ['INSUMO', insumo.id, insumo.nombre_comercial],
        ['personal', persona.id, `${persona.nombres} ${persona.apellidos}`],
        ['cliente', esc.clienteId, cliente],
        ['proyecto', esc.proyectoId, sede],
        ['visita', visita, `${cliente} · ${sede}`],
        ['documento', documento, `Informe de ${cliente} (sin número)`],
        ['catalogo_texto', catalogo.id, catalogo.titulo],
        ['cliente', '99999999-9999-4999-8999-999999999999', null],
        ['cliente', 'no-es-uuid', null],
        ['desconocida', 'x', null],
      ];
      for (const [entidad, entidadId] of casos) await insertarEvento(t, { accion: 'PRUEBA_NOMBRE', entidad, entidadId });

      const res = await http.get('/auditoria?accion=PRUEBA_NOMBRE&limit=50', admin);
      expect(res.status).toBe(200);
      const nombres = new Map(res.body.items.map((e: { entidad: string; entidadId: string; entidadNombre: string | null }) => [`${e.entidad}:${e.entidadId}`, e.entidadNombre]));
      for (const [entidad, entidadId, nombre] of casos) expect([entidad, entidadId, nombres.get(`${entidad}:${entidadId}`)]).toEqual([entidad, entidadId, nombre]);

      const servicio = await http.get(`/auditoria?entidad=servicio_contratado&entidadId=${esc.servicioId}`, admin);
      expect(servicio.body.items[0].entidadNombre).toContain(` · ${cliente} · ${sede}`);
    });

    it('el filtro de entidad no distingue mayúsculas: Inventario escribe INSUMO y Mantenimiento insumo', async () => {
      await insertarEvento(t, { accion: 'PRUEBA_CAJA', entidad: 'INSUMO', entidadId: 'i-1' });
      await insertarEvento(t, { accion: 'PRUEBA_CAJA', entidad: 'insumo', entidadId: 'i-1' });
      const res = await http.get('/auditoria?accion=PRUEBA_CAJA&entidad=insumo', admin);
      expect(res.body.total).toBe(2);
    });
  });

  describe('cobertura: las acciones dejan evento con valor anterior y nuevo', () => {
    it('crear y editar un cliente quedan con el valor anterior y el nuevo (aunque el token no tenga persona en la base)', async () => {
      const { clienteId } = await crearEscenario(http);
      const editar = await http.patch(`/mantenimiento/clientes/${clienteId}`, { razonSocial: 'Razón Social Editada S.A.C.' }, admin);
      expect(editar.status).toBe(200);

      const res = await http.get(`/auditoria?entidad=cliente&entidadId=${clienteId}`, admin);
      const [actualizar, crear] = res.body.items;
      expect(crear).toEqual(expect.objectContaining({ accion: 'CREAR_CLIENTE', modulo: 'MANTENIMIENTO', payloadAnterior: null }));
      expect(crear.payloadNuevo).toEqual(expect.objectContaining({ id: clienteId, estado: 'ACTIVO' }));
      expect(actualizar).toEqual(expect.objectContaining({ accion: 'ACTUALIZAR_CLIENTE', actorUsuario: 'ADMIN.GAF75' }));
      expect(actualizar.payloadAnterior.razonSocial).toBe(crear.payloadNuevo.razonSocial);
      expect(actualizar.payloadNuevo.razonSocial).toBe('Razón Social Editada S.A.C.');
    });

    it('cada alta de Mantenimiento deja su evento de creación', async () => {
      await crearEscenario(http);

      const res = await http.get('/auditoria?modulo=MANTENIMIENTO&limit=100', admin);
      const acciones = res.body.items.map((e: { accion: string }) => e.accion);
      for (const accion of ['CREAR_CLIENTE', 'CREAR_PROYECTO', 'CREAR_SERVICIO_CONTRATADO', 'CREAR_INSUMO', 'CREAR_EQUIPO', 'CREAR_PERSONAL']) {
        expect(acciones).toContain(accion);
      }
    });
  });
});
