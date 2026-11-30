/**
 * Recorrido real contra una API en marcha (GAF-111): el mismo cliente HTTP y el mismo motor de sincronización
 * que usa la app, sin simulaciones de red. Solo corre si se indica una API:
 *
 *   GAFER_E2E_API_URL=http://127.0.0.1:3055 GAFER_E2E_JWT_SECRET=<secreto de la API> pnpm --filter mobile test
 *
 * La API debe apuntar a una base de PRUEBAS y tener el almacenamiento (MinIO) arriba. Sin esas variables se omite.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { MobileApiClient } from '../../../shared/api/api-client';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { sincronizarServicio } from './sincronizador';

const API = process.env.GAFER_E2E_API_URL;
const SECRETO = process.env.GAFER_E2E_JWT_SECRET;
/** Contenedor de Postgres de PRUEBAS donde insertar una visita programada (no hay API para programarlas todavía: GAF-72). */
const PG_CONTENEDOR = process.env.GAFER_E2E_PG_CONTAINER;
const PG_BASE = process.env.GAFER_E2E_PG_DB ?? 'gafer_test';

function token(cargo: 'ADMINISTRADOR' | 'TECNICO_OPERADOR', id: string): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    id,
    dni: '00000000',
    usuario: `${cargo}.E2E`,
    cargo,
    nombreCompleto: 'Prueba E2E',
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}`;
  return `${cuerpo}.${createHmac('sha256', SECRETO!).update(cuerpo).digest('base64url')}`;
}

describe.skipIf(!API || !SECRETO)('Sincronización contra la API real (GAF-111)', () => {
  const admin = () => token('ADMINISTRADOR', randomUUID());

  async function http(metodo: string, ruta: string, tk: string, cuerpo?: object) {
    const r = await fetch(`${API}/api${ruta}`, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    const texto = await r.text();
    return { status: r.status, body: texto ? JSON.parse(texto) : null };
  }

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
  });
  afterEach(async () => cerrarBaseDeDatos());

  async function recorrido(conVisitaProgramada: boolean) {
    const n = String(Date.now()).slice(-7);
    const tk = admin();

    // --- Datos del servidor (lo que la oficina dejó cargado)
    const cliente = await http('POST', '/mantenimiento/clientes', tk, {
      razonSocial: `Cliente E2E ${n} S.A.`, ruc: `20${n.padStart(9, '0')}`, codigoCorto: `E${n}`,
      direccionFiscal: 'Av. Prueba 123', giroNegocio: 'Pruebas', contactoNombre: 'Ana Ruiz',
      contactoCargo: 'Jefa', contactoTelefono: '958123456', contactoCorreo: 'ana@example.com',
    });
    expect(cliente.status, JSON.stringify(cliente.body)).toBe(201);
    const proyecto = await http('POST', '/mantenimiento/proyectos', tk, {
      clienteId: cliente.body.id, nombre: `PLANTA_E${n}`, direccionSede: 'Km 12', distrito: 'Mollendo',
      provincia: 'Islay', departamento: 'Arequipa', contactoNombre: 'Mario', contactoCargo: 'Supervisor', contactoTelefono: '954987654',
    });
    expect(proyecto.status, JSON.stringify(proyecto.body)).toBe(201);
    const servicio = await http('POST', '/mantenimiento/servicios-contratados', tk, {
      proyectoId: proyecto.body.id, tipoServicio: 'DRT', frecuencia: 'MENSUAL', areaTotalM2: 5000, areaTratarM2: 3500, requiereCertificado: false,
    });
    expect(servicio.status, JSON.stringify(servicio.body)).toBe(201);
    const tecnico = await http('POST', '/mantenimiento/personal', tk, {
      dni: `4${n}`, nombres: 'Juan', apellidos: 'Perez', cargo: 'TECNICO_OPERADOR', telefono: '958123456', usuario: `JPE${n}`,
    });
    expect(tecnico.status, JSON.stringify(tecnico.body)).toBe(201);
    const plano = await http('POST', `/mapa-murino/proyectos/${proyecto.body.id}/planos`, tk, {
      nombre: 'Planta baja', cerrado: true, puntos: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
    });
    expect(plano.status, JSON.stringify(plano.body)).toBe(201);

    // --- Lo que hace la app con el token del técnico
    const tokenTecnico = token('TECNICO_OPERADOR', tecnico.body.id);
    const cliente_api = new MobileApiClient(API!);

    const sedes = await cliente_api.obtenerSedesActivas(tokenTecnico);
    const sede = sedes.sedes.find((s) => s.proyectoId === proyecto.body.id);
    expect(sede, 'la sede cargada aparece para el técnico').toBeDefined();
    const srv = sede!.servicios[0];
    expect(srv.servicioId).toBe(servicio.body.id);

    const planos = await cliente_api.listarPlanos(proyecto.body.id, tokenTecnico);
    expect(planos.map((p) => p.id)).toContain(plano.body.id);

    if (conVisitaProgramada) {
      const hoy = new Date();
      const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
      execFileSync('docker', [
        'exec', PG_CONTENEDOR!, 'psql', '-U', 'gafer', '-d', PG_BASE, '-c',
        `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, tecnico_titular_id, fecha, hora) VALUES ('${cliente.body.id}', '${proyecto.body.id}', '${srv.servicioId}', '${tecnico.body.id}', '${fecha}', '09:00');`,
      ]);
    }

    const db = await inicializarBaseDeDatos();
    const fs = new MemoryFilesystemAdapter();
    const archivos = new ArchivosLocalRepository(db, fs);
    const outbox = new OutboxQueue(db);
    await outbox.inicializar();

    const ahora = new Date().toISOString();
    for (const numero of [1, 2]) {
      await outbox.encolar({
        operationId: randomUUID(),
        tipo: 'REGISTRO_ESTACION',
        agregadoId: srv.servicioId,
        actorId: tecnico.body.id,
        clienteTimestamp: ahora,
        payload: {
          numeroEstacion: numero, esInstalacion: true, tipoEstacion: 'CEBO_RATICIDA',
          planoId: plano.body.id, posicion: { x: 10 * numero, y: 20 * numero }, huboConsumo: false,
        },
      });
    }
    await archivos.guardarFoto({
      inspectionId: srv.servicioId,
      buffer: new Uint8Array([0xff, 0xd8, 1, 2, 3, 4, 0xff, 0xd9]),
      actorId: tecnico.body.id,
    });
    await outbox.inicializar();

    const r = await sincronizarServicio(srv.servicioId, {
      api: cliente_api, outbox, archivos, fs, apiUrl: API!, token: tokenTecnico,
    });

    expect(r, JSON.stringify(r)).toMatchObject({ estado: 'SINCRONIZADO', archivosSubidos: 1 });
    expect(r.inspeccionId).toBeDefined();
    expect((await archivos.listarPorInspeccion(srv.servicioId))[0].upload_status).toBe('UPLOADED');
    expect(outbox.obtenerPendientes()).toHaveLength(0);

    // --- Lo que ve la oficina
    const inspeccion = await http('GET', `/operaciones/inspecciones/${r.inspeccionId}`, tk);
    expect(inspeccion.status).toBe(200);
    const visitas = await http('GET', `/mapa-murino/planos/${plano.body.id}/visitas`, tk);
    expect(visitas.status).toBe(200);
    if (conVisitaProgramada) {
      expect(r.mapa?.estado, JSON.stringify(r.mapa)).toBe('ACTUALIZADO');
      expect(JSON.stringify(visitas.body)).toContain(r.mapa!.visitaId as string);
    } else {
      // Sin visita programada el mapa no se puede ligar a nada: el servidor lo dice y no pierde lo enviado.
      expect(r.mapa?.estado, JSON.stringify(r.mapa)).toBe('PENDIENTE');
      expect(r.mapa?.motivos.join(' ')).toMatch(/visita/i);
    }

    // --- Una segunda pasada no duplica nada (idempotencia con el servidor real)
    const otra = await sincronizarServicio(srv.servicioId, {
      api: cliente_api, outbox, archivos, fs, apiUrl: API!, token: tokenTecnico,
    });
    expect(['SIN_PENDIENTES', 'SINCRONIZADO']).toContain(otra.estado);
  }

  it('atención en sede sin visita programada: todo llega al servidor y el mapa queda pendiente avisando el motivo', () => recorrido(false));

  it.skipIf(!PG_CONTENEDOR)('con visita programada del servicio ese día: todo llega y el mapa se actualiza', () => recorrido(true));
});
