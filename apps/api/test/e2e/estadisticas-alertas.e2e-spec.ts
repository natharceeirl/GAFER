/**
 * estadisticas-alertas.e2e-spec.ts
 * GAF-74 contra PostgreSQL real: cada alerta del panel aparece cuando se cumple su regla y desaparece cuando deja de
 * cumplirse, incluidas las solicitudes de corrección de los técnicos.
 */
import { randomUUID } from 'crypto';
import { AlertasResponseSchema, type Alerta, type CategoriaAlerta } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { Api, api, crearEscenario, Escenario } from '../support/fixtures';
import { fechaHoyLima } from '../../src/shared/fecha-hoy';

/** Fecha de Lima desplazada `dias` desde hoy. */
function enDias(dias: number): string {
  const [a, m, d] = fechaHoyLima().split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

describe('GAF-74: alertas del panel de control (PostgreSQL E2E)', () => {
  let t: TestApp;
  let http: Api;
  let supervisor: Record<string, string>;
  let correlativo = 0;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });
  beforeEach(async () => {
    await resetDb(t.db);
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.ALERTAS');
  });
  afterAll(async () => {
    await t.close();
  });

  async function alertas(categoria: CategoriaAlerta, quien = supervisor): Promise<Alerta[]> {
    const res = await http.get('/estadisticas/alertas', quien);
    expect(res.status).toBe(200);
    return AlertasResponseSchema.parse(res.body).alertas.filter((a) => a.categoria === categoria);
  }

  async function inspeccionCerrada(esc: Escenario, fecha: string): Promise<void> {
    correlativo += 1;
    await t.db.query(
      `INSERT INTO inspecciones (servicio_id, codigo_inspeccion, estado, fecha_ejecucion, tecnicos_participantes)
       VALUES ($1, $2, 'CERRADO', $3, '[]'::jsonb)`,
      [esc.servicioId, `INS-GAF74-${correlativo}`, fecha],
    );
  }

  describe('certificados por vencer', () => {
    it('aparece según la anticipación del cliente o la del sistema, y desaparece al renovar el servicio', async () => {
      const esc = await crearEscenario(http);
      // Vigencia de 30 días (escenario): la inspección de hace 35 días venció hace 5.
      await inspeccionCerrada(esc, enDias(-35));
      let [alerta, ...resto] = await alertas('CERTIFICADO_POR_VENCER');
      expect(resto).toEqual([]);
      expect(alerta).toMatchObject({
        id: `CERTIFICADO_POR_VENCER:${esc.servicioId}`,
        severidad: 'ALTA',
        entidad: { tipo: 'CLIENTE', clienteId: esc.clienteId, servicioId: esc.servicioId },
        fecha: enDias(-5),
      });
      expect(alerta.mensaje).toMatch(/venció hace 5 días$/);

      // Un nuevo servicio renueva el certificado: vence en 20 días, dentro de los 30 por defecto.
      await inspeccionCerrada(esc, enDias(-10));
      [alerta] = await alertas('CERTIFICADO_POR_VENCER');
      expect(alerta).toMatchObject({ severidad: 'MEDIA', fecha: enDias(20) });
      expect(alerta.mensaje).toMatch(/vence en 20 días$/);

      // La ficha del cliente avisa con 15 días: todavía no corresponde.
      const ficha = await http.patch(`/mantenimiento/clientes/${esc.clienteId}`, { camposExtra: { anticipacionAlertaDias: 15 } });
      expect(ficha.status).toBe(200);
      expect(await alertas('CERTIFICADO_POR_VENCER')).toEqual([]);

      // Sin dato en la ficha manda la anticipación del sistema.
      await t.db.query(`UPDATE clientes SET campos_extra = '{}'::jsonb WHERE id = $1`, [esc.clienteId]);
      await t.db.query(`UPDATE configuracion_sistema SET parametros = '{"diasAnticipacionAlertaCertificado": 10}'::jsonb WHERE id = 'global'`);
      expect(await alertas('CERTIFICADO_POR_VENCER')).toEqual([]);
      await t.db.query(`UPDATE configuracion_sistema SET parametros = '{"diasAnticipacionAlertaCertificado": 25}'::jsonb WHERE id = 'global'`);
      expect(await alertas('CERTIFICADO_POR_VENCER')).toHaveLength(1);
      expect((await http.get('/estadisticas/alertas', supervisor)).body.anticipacionCertificadoPorDefecto).toBe(25);

      // Un servicio inactivo o un cliente inactivo no alertan.
      await t.db.query(`UPDATE clientes SET estado = 'INACTIVO' WHERE id = $1`, [esc.clienteId]);
      expect(await alertas('CERTIFICADO_POR_VENCER')).toEqual([]);
    });
  });

  describe('documentos pendientes de revisión', () => {
    /** `numerado: false` = como hoy (spec §2: sin número hasta aprobar); `true` = documento histórico numerado al crearse. */
    async function documentoEnRevision(esc: Escenario, horasAtras: number, numerado = true): Promise<{ id: string; codigo: string | null }> {
      correlativo += 1;
      const codigo = numerado ? `INF-GAF74-${correlativo}` : null;
      const res = await t.db.query(
        `INSERT INTO documentos (cliente_id, proyecto_id, tipo, codigo, numero_correlativo, estado)
         VALUES ($1, $2, 'INFORME', $3, $4, 'ENVIADO_A_REVISION') RETURNING id`,
        [esc.clienteId, esc.proyectoId, codigo, numerado ? correlativo : null],
      );
      const id = res.rows[0].id as string;
      await t.db.query(
        `INSERT INTO documentos_transiciones (documento_id, estado_anterior, estado_nuevo, created_at)
         VALUES ($1, 'CERRADO', 'ENVIADO_A_REVISION', now() - make_interval(hours => $2))`,
        [id, horasAtras],
      );
      return { id, codigo };
    }

    it('aparece pasadas las 48 horas desde el último envío y desaparece al revisarlo o reenviarlo', async () => {
      const esc = await crearEscenario(http);
      const viejo = await documentoEnRevision(esc, 50, false);
      const reciente = await documentoEnRevision(esc, 47);
      const reenviado = await documentoEnRevision(esc, 72);

      const iniciales = await alertas('DOCUMENTO_PENDIENTE');
      expect(iniciales.map((a) => a.entidad)).toEqual([
        { tipo: 'DOCUMENTO', documentoId: reenviado.id, codigo: reenviado.codigo, clienteId: esc.clienteId, codigoCorto: expect.stringMatching(/^QA/) },
        { tipo: 'DOCUMENTO', documentoId: viejo.id, codigo: viejo.codigo, clienteId: esc.clienteId, codigoCorto: expect.stringMatching(/^QA/) },
      ]);
      expect(iniciales[1]).toMatchObject({ severidad: 'MEDIA', fecha: fechaHoyLima(new Date(Date.now() - 50 * 3_600_000)) });
      expect(iniciales[1].mensaje).toMatch(/: el documento sin número espera revisión hace 50 h$/);
      expect(iniciales.map((a) => a.id)).not.toContain(`DOCUMENTO_PENDIENTE:${reciente.id}`);

      // Observado y enviado de nuevo hace una hora: el plazo vuelve a empezar.
      await t.db.query(
        `INSERT INTO documentos_transiciones (documento_id, estado_anterior, estado_nuevo, created_at)
         VALUES ($1, 'ENVIADO_A_REVISION', 'OBSERVADO', now() - interval '2 hours'),
                ($1, 'OBSERVADO', 'ENVIADO_A_REVISION', now() - interval '1 hour')`,
        [reenviado.id],
      );
      // Aprobado (y numerado al aprobarse, como exige la base): ya no está pendiente.
      await t.db.query(
        `UPDATE documentos SET estado = 'APROBADO', codigo = 'INF-GAF74-APROBADO', numero_correlativo = 999 WHERE id = $1`,
        [viejo.id],
      );

      expect(await alertas('DOCUMENTO_PENDIENTE')).toEqual([]);
    });
  });

  it('muestra la última corrección que pide el técnico y deja de mostrarla al devolver el informe', async () => {
    const esc = await crearEscenario(http);
    const tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId });
    const admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.ALERTAS');
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const inspeccionId = abierta.body.id as string;
    const cerrar = () => http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { equiposIds: [esc.equipoId] }, tecnico);
    expect((await cerrar()).status).toBe(201);
    const { rows: [informe] } = await t.db.query('SELECT id, codigo FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);

    const solicitar = async (motivo: string) => {
      const res = await http.post(`/operaciones/inspecciones/${inspeccionId}/solicitar-correccion`, { motivo }, tecnico);
      expect(res.status).toBe(201);
      return fechaHoyLima(new Date(res.body.solicitadaEn));
    };
    const categoria = 'CORRECCION_SOLICITADA';
    await solicitar('Falta la lectura inicial.');
    const motivo = 'Falta también la lectura final.';
    const fecha = await solicitar(motivo);

    const pendientes = await alertas(categoria);
    expect(pendientes).toHaveLength(1);
    expect(pendientes[0]).toMatchObject({
      id: `CORRECCION_SOLICITADA:${informe.id}`,
      severidad: 'MEDIA',
      entidad: { tipo: 'DOCUMENTO', documentoId: informe.id, codigo: informe.codigo, clienteId: esc.clienteId },
      fecha,
    });
    // El informe en revisión aún no tiene número (spec §2): el mensaje no muestra «null».
    expect(informe.codigo).toBeNull();
    expect(pendientes[0].mensaje).toContain(`Prueba TECNICO_OPERADOR pide corregir el informe sin número: ${motivo}`);
    expect(await alertas(categoria, admin)).toEqual(pendientes);

    const observacion = await http.post(`/documentos/${informe.id}/transicion`, {
      nuevoEstado: 'OBSERVADO',
      motivo: 'Completar las lecturas del informe.',
    }, supervisor);
    expect(observacion.status).toBe(201);
    expect(await alertas(categoria)).toEqual([]);
    expect((await cerrar()).status).toBe(201);
    expect(await alertas(categoria)).toEqual([]);

    const nuevoMotivo = 'Queda por corregir la ubicación.';
    await solicitar(nuevoMotivo);
    expect(await alertas(categoria)).toEqual([expect.objectContaining({ mensaje: expect.stringContaining(nuevoMotivo) })]);
    await t.db.query(`UPDATE clientes SET estado = 'INACTIVO' WHERE id = $1`, [esc.clienteId]);
    expect(await alertas(categoria)).toEqual([]);
  });

  describe('clientes sin servicio', () => {
    it('aparece a los 90 días del último servicio (o del alta si nunca lo tuvo) y desaparece con un servicio nuevo', async () => {
      const atendido = await crearEscenario(http);
      const nunca = await crearEscenario(http);
      const nuevo = await crearEscenario(http);
      await inspeccionCerrada(atendido, enDias(-90));
      await t.db.query(`UPDATE servicios_contratados SET requiere_certificado = false, vigencia_dias = NULL WHERE id = $1`, [atendido.servicioId]);
      await t.db.query(`UPDATE clientes SET created_at = now() - interval '120 days' WHERE id = $1`, [nunca.clienteId]);

      const iniciales = await alertas('CLIENTE_SIN_SERVICIO');
      expect(iniciales.map((a) => a.entidad.clienteId).sort()).toEqual([atendido.clienteId, nunca.clienteId].sort());
      expect(iniciales.map((a) => a.entidad.clienteId)).not.toContain(nuevo.clienteId);
      const deAtendido = iniciales.find((a) => a.entidad.clienteId === atendido.clienteId)!;
      expect(deAtendido).toMatchObject({ severidad: 'BAJA', fecha: enDias(-90), entidad: { tipo: 'CLIENTE', servicioId: null } });
      expect(deAtendido.mensaje).toMatch(/sin servicio hace 90 días/);
      expect(iniciales.find((a) => a.entidad.clienteId === nunca.clienteId)!.mensaje).toMatch(/sin ningún servicio desde su alta hace 120 días$/);

      await inspeccionCerrada(atendido, enDias(-3));
      await t.db.query(`UPDATE clientes SET estado = 'INACTIVO' WHERE id = $1`, [nunca.clienteId]);
      expect(await alertas('CLIENTE_SIN_SERVICIO')).toEqual([]);
    });
  });

  describe('estaciones en aura roja', () => {
    const inspeccion = (huboConsumo: boolean) => ({
      tipoCebo: 'Bloque',
      cantidadGramos: 20,
      lote: 'L-1',
      vencimiento: '2027-01-01',
      huboConsumo,
      ...(huboConsumo ? { porcentajeConsumo: 50 } : { estadoFisico: 'BUENAS_CONDICIONES' }),
    });
    const estacion = (estacionId: string, numero: number, consumo: boolean | null) => ({
      estacionId,
      numero,
      tipoEstacion: 'CEBO_RATICIDA',
      posicion: { x: 10 * numero, y: 10 },
      instalada: consumo === null,
      reubicada: false,
      inspeccion: consumo === null ? null : inspeccion(consumo),
    });

    it('aparece cuando la estación llega a ROJO en la última visita y desaparece cuando el aura baja', async () => {
      const esc = await crearEscenario(http);
      const plano = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, {
        nombre: 'Planta baja',
        puntos: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }],
        cerrado: true,
      });
      expect(plano.status).toBe(201);
      const roja = randomUUID();
      const tranquila = randomUUID();

      const registrar = async (dia: number, consumoRoja: boolean | null) => {
        const v = await t.db.query(
          `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1, $2, $3, $4, '08:00') RETURNING id`,
          [esc.clienteId, esc.proyectoId, esc.servicioId, enDias(dia)],
        );
        const res = await http.put(
          `/mapa-murino/planos/${plano.body.id}/visitas/${v.rows[0].id}`,
          { estaciones: [estacion(roja, 1, consumoRoja), estacion(tranquila, 2, consumoRoja === null ? null : false)] },
          autorizacion('SUPERVISOR'),
        );
        expect(res.status).toBe(200);
      };

      // Instalación y tres visitas con consumo: NARANJA, todavía sin alerta.
      await registrar(-50, null);
      for (const dia of [-40, -30, -20]) await registrar(dia, true);
      expect(await alertas('ESTACION_AURA_ROJA')).toEqual([]);

      // La cuarta visita seguida con consumo la lleva a ROJO.
      await registrar(-10, true);
      const [alerta, ...resto] = await alertas('ESTACION_AURA_ROJA');
      expect(resto).toEqual([]);
      expect(alerta).toMatchObject({
        id: `ESTACION_AURA_ROJA:${roja}`,
        severidad: 'ALTA',
        fecha: enDias(-10),
        entidad: {
          tipo: 'ESTACION',
          estacionId: roja,
          numero: 1,
          planoId: plano.body.id,
          planoNombre: 'Planta baja',
          proyectoId: esc.proyectoId,
          clienteId: esc.clienteId,
        },
      });
      expect(alerta.mensaje).toMatch(/la estación 1 del plano Planta baja .* está en aura roja$/);

      // Una visita sin consumo baja el aura a NARANJA: la alerta desaparece.
      await registrar(-1, false);
      expect(await alertas('ESTACION_AURA_ROJA')).toEqual([]);
    });
  });

  it('es solo de Administración y Supervisión', async () => {
    expect((await http.get('/estadisticas/alertas')).status).toBe(200);
    const tecnico = autorizacion('TECNICO_OPERADOR', { id: randomUUID(), usuario: 'TEC.ALERTAS' });
    expect((await http.get('/estadisticas/alertas', tecnico)).status).toBe(403);
  });
  describe('mantenimiento programado de equipos (spec §7.5)', () => {
    it('alerta los equipos operativos dentro de la anticipación o vencidos, y desaparece al reprogramar o retirarlos', async () => {
      const crear = async (codigo: string, proximo: string | null) =>
        (await http.post('/mantenimiento/equipos', { codigoInterno: codigo, nombre: `Equipo ${codigo}`, tipo: 'ASPERSION', proximoMantenimiento: proximo })).body.id as string;
      const cerca = await crear('EQ-ALR-1', enDias(5));
      const vencido = await crear('EQ-ALR-2', enDias(-2));
      await crear('EQ-ALR-3', enDias(60));
      await crear('EQ-ALR-4', null);

      const iniciales = await alertas('EQUIPO_MANTENIMIENTO');
      expect(iniciales.map((a) => [a.entidad, a.severidad, a.fecha])).toEqual([
        [{ tipo: 'EQUIPO', equipoId: vencido, codigoInterno: 'EQ-ALR-2', nombre: 'Equipo EQ-ALR-2' }, 'ALTA', enDias(-2)],
        [{ tipo: 'EQUIPO', equipoId: cerca, codigoInterno: 'EQ-ALR-1', nombre: 'Equipo EQ-ALR-1' }, 'MEDIA', enDias(5)],
      ]);
      expect(iniciales[1].mensaje).toBe('EQ-ALR-1 (Equipo EQ-ALR-1): el mantenimiento programado vence en 5 días');

      await http.patch(`/mantenimiento/equipos/${vencido}/estado`, { estadoOperativo: 'MANTENIMIENTO' });
      await http.patch(`/mantenimiento/equipos/${cerca}`, { proximoMantenimiento: enDias(90) });
      expect(await alertas('EQUIPO_MANTENIMIENTO')).toEqual([]);
    });
  });
});
