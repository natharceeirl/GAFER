/**
 * seed-operacion-demo.ts
 * Carga OPERACIÓN de prueba (ficticia) sobre los datos de `pnpm db:seed:demo` para que cada pantalla tenga datos en una
 * demo: programación, inspecciones de campo y actas DRT sincronizadas, fotos y firmas en el almacenamiento, documentos
 * en todos sus estados con PDF, Mapa Murino con auras e imagen de plano, reportes de roedores, inventario y alertas.
 *
 * Todo se hace contra la API REAL (HTTP), con los usuarios de ejemplo, para que las reglas, la auditoría, los PDF del
 * worker y los movimientos de inventario sean los de verdad. Requiere la API, el worker, PostgreSQL, Redis y MinIO
 * levantados, y los datos de `pnpm db:seed:demo` cargados.
 *
 * Uso (desde la raíz del monorepo):
 *   DATABASE_URL=postgresql://... \
 *   GAFER_SEED_CLAVE=<la misma clave que usaste en db:seed:demo> \
 *   pnpm db:seed:operacion [--confirmar-destino-remoto]
 *
 * GAFER_SEED_CLAVE es el valor por defecto de las cinco claves; cada GAFER_DEMO_CLAVE_ADMIN, _SUPERVISOR, _TECNICO1.._3
 * (si se define) tiene prioridad sobre ella, por si los usuarios tienen claves distintas.
 *
 * Variables opcionales: GAFER_API_URL (por defecto http://localhost:3000/api) y GAFER_DEMO_USUARIO_ADMIN,
 * _SUPERVISOR, _TECNICO1.._3 (por defecto admin, supervisor, tecnico1..3). Las claves NUNCA se
 * escriben en archivos: solo se leen del entorno.
 *
 * Re-ejecución: las visitas del seed se reconocen por su clave natural (servicio + fecha + hora; no llevan ninguna marca
 * visible en las observaciones) y las operaciones de campo usan identificadores deterministas, así que volver a correrlo
 * retoma lo que falte y no duplica lo ya hecho.
 * --limpiar NO está soportado: buena parte de lo que se genera vive en tablas de solo inserción (auditoría, kardex de
 * inventario, versiones de PDF, reportes de roedores, mapa de visitas en revisión) que la base protege con triggers.
 *
 * Fechas retroactivas: la API sella con la fecha del servidor y no deja programar visitas en el pasado. Después de
 * crear cada cosa por la API, el seed ajusta SOLO sus propias filas directamente en PostgreSQL:
 *   - visitas.fecha y created_at (antes de abrir la inspección, para que el mapa murino use la fecha de la visita),
 *   - inspecciones.fecha_ejecucion, hora_inicio, hora_fin, created_at y updated_at,
 *   - inspecciones_auditoria.server_received_at e inspecciones_evidencias.created_at / recibida_en,
 *   - documentos.fecha, created_at y updated_at, y documentos_transiciones.created_at (para la alerta de más de 48 h).
 * inspecciones_auditoria y documentos_transiciones son de solo inserción (§8.4): se fechan solo con permiso de superusuario
 * (ver sinTriggersDeBitacora); sin él, quedan con la fecha de carga.
 * No se tocan (triggers de inmutabilidad o solo inserción): auditoria_eventos, inventario_movimientos (los consumos
 * quedan con la fecha del día de carga), documentos_versiones_pdf, reportes_roedores, certificados_saneamiento (los
 * certificados se emiten con la fecha del día de carga; su vigencia sale de la fecha retroactiva del servicio),
 * planos_imagenes (la imagen de plano rige desde hoy) y mapa_visita_estaciones.
 *
 * Historial de versiones
 *   v1.0  2026-12-03  ihuayhuam  Creación del archivo.
 *   v1.1  2026-12-05  csalhuaa   Datos realistas sin textos "demo"; GAFER_SEED_CLAVE; visitas sin marca visible.
 */
import { Pool } from 'pg';
import {
  ActaServicioDrtSchema,
  claveEvidenciaDeInspeccion,
  estadoVisitaDe,
  PayloadEstacionSyncSchema,
  tipoEstacionDe,
  type EstadoFisicoEstacion,
  type ItemEstacionPlanilla,
  type TipoDispositivoElegible,
} from '@gafer/contracts';
import { createHash } from 'crypto';
import { createDatabasePool } from '../connection';
import { CODIGOS_CLIENTE_DEMO, NOMBRES_INSUMO_DEMO } from './datos-demo';
import { VARIABLE_CLAVE_UNICA } from './claves-demo';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import { describirDestino, exigirDestinoConfirmado, verificarEntorno } from './guardas';
import { ClienteApi, ErrorApi, Sesion, subirAUrlFirmada } from './operacion/cliente-api';
import { crearPdfSimple } from './operacion/pdf-demo';
import { dibujarFirma, dibujarFotoEvidencia, dibujarPlanoPlanta, PLANO_DEMO } from './operacion/imagenes-demo';
import {
  auraEsperada,
  destinoDocumento,
  DestinoDocumento,
  estadoEstacion,
  estadoFisicoEstacion,
  EstadoPlanilla,
  instanteLima,
  momentosTransiciones,
  semillaDe,
  sumarDias,
  sumarMinutos,
  tipoDispositivoEstacion,
  uuidDeterminista,
  informesACertificar,
} from './operacion/plan-demo';

// ---------------------------------------------------------------------------------------------------------------
// Plan de la demo (todo ficticio)
// ---------------------------------------------------------------------------------------------------------------

type TecnicoDemo = 'tecnico1' | 'tecnico2' | 'tecnico3';

interface PlanDrt {
  ref: string;
  cliente: string;
  proyecto: string;
  planos: string[];
  /** Días atrás de cada visita, de la más antigua a la más reciente (0 = hoy). La primera instala las estaciones. */
  dias: number[];
  tecnico: TecnicoDemo;
  rotacion: number;
}

const PROYECTOS_DRT: PlanDrt[] = [
  { ref: 'drt-pampa', cliente: 'PAMPADORA', proyecto: 'PLANTA_ATE', planos: ['Almacén de insumos', 'Patio de maniobras'], dias: [150, 120, 90, 60, 30, 0], tecnico: 'tecnico1', rotacion: 0 },
  { ref: 'drt-farma', cliente: 'NOVASALUD', proyecto: 'PLANTA_LURIN', planos: ['Planta de producción'], dias: [140, 112, 84, 56, 28, 7], tecnico: 'tecnico2', rotacion: 3 },
  { ref: 'drt-retail', cliente: 'DELBARRIO', proyecto: 'CENTRO_DISTRIB', planos: ['Nave principal', 'Zona de carga'], dias: [135, 105, 75, 45, 21, 3], tecnico: 'tecnico3', rotacion: 5 },
  { ref: 'drt-muni', cliente: 'PAMPALEGRE', proyecto: 'MERCADO_MUNICIPAL', planos: ['Pabellón de abastos'], dias: [160, 130, 100, 70, 40, 10], tecnico: 'tecnico1', rotacion: 6 },
];

/** Proyecto DRT cuyo primer plano recibe la imagen de fondo (su última visita es hoy: la imagen rige desde hoy). */
const DRT_CON_IMAGEN = 'drt-pampa';
/** Proyectos con reporte de roedores; el primero se aprueba (PDF), el segundo queda en revisión. */
const REPORTES_ROEDORES = ['drt-pampa', 'drt-retail'];

interface PlanCampo {
  cliente: string;
  proyecto: string;
  tipo: string;
  dias: number[];
  tecnico: TecnicoDemo | null;
}

/**
 * Servicios de campo (formulario por bloques). Las fechas están pensadas para las alertas: certificados por vencer y
 * vencidos (DSF de 30/60/90 días, LTG de 90) y clientes sin servicio hace 90 días o más (HORIZONTE, SOLARNORTE).
 */
const SERVICIOS_CAMPO: PlanCampo[] = [
  { cliente: 'VALLEVERDE', proyecto: 'PACKING_ICA', tipo: 'DSF', dias: [80, 50, 20], tecnico: 'tecnico2' },
  { cliente: 'VALLEVERDE', proyecto: 'FUNDO_CHINCHA', tipo: 'DSS', dias: [120, 30], tecnico: null },
  { cliente: 'NOVASALUD', proyecto: 'PLANTA_LURIN', tipo: 'DSF', dias: [100, 70, 40], tecnico: 'tecnico2' },
  { cliente: 'STAELVIRA', proyecto: 'CLINICA_CENTRAL', tipo: 'DSF', dias: [55, 25], tecnico: 'tecnico3' },
  { cliente: 'STAELVIRA', proyecto: 'LABORATORIO', tipo: 'LAM', dias: [12], tecnico: null },
  { cliente: 'DELBARRIO', proyecto: 'CENTRO_DISTRIB', tipo: 'DSF', dias: [75], tecnico: 'tecnico3' },
  { cliente: 'DELBARRIO', proyecto: 'TIENDA_MIRAFLORES', tipo: 'DSS', dias: [60, 15, 2], tecnico: 'tecnico1' },
  { cliente: 'HORIZONTE', proyecto: 'SEDE_PRIMARIA', tipo: 'DSF', dias: [160, 100], tecnico: 'tecnico2' },
  { cliente: 'SOLARNORTE', proyecto: 'OFICINA_PIURA', tipo: 'DSF', dias: [170, 120], tecnico: null },
  { cliente: 'MIRADOR', proyecto: 'HOTEL_CUSCO', tipo: 'LTG', dias: [95], tecnico: 'tecnico1' },
  { cliente: 'MIRADOR', proyecto: 'HOTEL_CUSCO', tipo: 'DSS', dias: [45, 5], tecnico: 'tecnico1' },
  { cliente: 'CHASQUI', proyecto: 'TERMINAL_LIMA', tipo: 'DSF', dias: [65, 35, 4], tecnico: 'tecnico3' },
  { cliente: 'SABORNORTE', proyecto: 'LOCAL_TRUJILLO', tipo: 'DSS', dias: [50, 20, 1], tecnico: 'tecnico2' },
  { cliente: 'CERROALTO', proyecto: 'COMEDOR_MINA', tipo: 'DSS', dias: [110, 14], tecnico: null },
  { cliente: 'CERROALTO', proyecto: 'CAMPAMENTO_BASE', tipo: 'LTS', dias: [140], tecnico: 'tecnico3' },
  { cliente: 'PAMPALEGRE', proyecto: 'CAMAL_MUNICIPAL', tipo: 'DSF', dias: [30, 9], tecnico: 'tecnico1' },
  { cliente: 'PAMPADORA', proyecto: 'ALMACEN_CALLAO', tipo: 'DSS', dias: [26, 6], tecnico: 'tecnico2' },
];

/** Documentos con destino especial (referencia de la visita). */
const DOCUMENTOS_ESPECIALES: Record<string, 'OBSERVADO' | 'REABIERTO'> = {
  'campo-VALLEVERDE-FUNDO_CHINCHA-DSS-30': 'OBSERVADO',
  'campo-CERROALTO-COMEDOR_MINA-DSS-14': 'OBSERVADO',
  'campo-MIRADOR-HOTEL_CUSCO-DSS-45': 'OBSERVADO',
  'campo-CHASQUI-TERMINAL_LIMA-DSF-35': 'REABIERTO',
};

const MOTIVOS_OBSERVACION = [
  'Falta detallar las zonas tratadas en el almacén y la dosis aplicada por zona.',
  'Las fotos no muestran el área de cocina indicada en el diagnóstico; adjuntar evidencia.',
  'El nombre del responsable del cliente no coincide con el cargo registrado; corregir.',
];

/** Visitas futuras (próximas dos semanas, algunas hoy). */
const VISITAS_FUTURAS: Array<{ cliente: string; proyecto: string; tipo: string; dias: number; hora: string; tecnico: TecnicoDemo | null }> = [
  { cliente: 'STAELVIRA', proyecto: 'CLINICA_CENTRAL', tipo: 'DSS', dias: 0, hora: '15:00', tecnico: 'tecnico3' },
  { cliente: 'SABORNORTE', proyecto: 'LOCAL_TRUJILLO', tipo: 'LTG', dias: 0, hora: '16:30', tecnico: 'tecnico2' },
  { cliente: 'CHASQUI', proyecto: 'PATIO_CALLAO', tipo: 'DRT', dias: 0, hora: '17:00', tecnico: null },
  { cliente: 'NOVASALUD', proyecto: 'PLANTA_LURIN', tipo: 'DSS', dias: 1, hora: '08:00', tecnico: 'tecnico2' },
  { cliente: 'VALLEVERDE', proyecto: 'PACKING_ICA', tipo: 'DRT', dias: 2, hora: '09:30', tecnico: 'tecnico1' },
  { cliente: 'DELBARRIO', proyecto: 'TIENDA_SURCO', tipo: 'DRT', dias: 3, hora: '07:30', tecnico: null },
  { cliente: 'MIRADOR', proyecto: 'HOTEL_CUSCO', tipo: 'DRT', dias: 4, hora: '10:00', tecnico: 'tecnico1' },
  { cliente: 'HORIZONTE', proyecto: 'SEDE_SECUNDARIA', tipo: 'DSS', dias: 5, hora: '14:00', tecnico: 'tecnico3' },
  { cliente: 'SOLARNORTE', proyecto: 'SUBESTACION_PIURA', tipo: 'DRT', dias: 6, hora: '08:30', tecnico: null },
  { cliente: 'PAMPALEGRE', proyecto: 'PALACIO_MUNICIPAL', tipo: 'DSS', dias: 7, hora: '09:00', tecnico: 'tecnico2' },
  { cliente: 'CERROALTO', proyecto: 'CAMPAMENTO_BASE', tipo: 'DSF', dias: 8, hora: '11:00', tecnico: 'tecnico3' },
  { cliente: 'PAMPADORA', proyecto: 'PLANTA_ATE', tipo: 'DRT', dias: 10, hora: '08:00', tecnico: 'tecnico1' },
  { cliente: 'STAELVIRA', proyecto: 'LABORATORIO', tipo: 'DSF', dias: 11, hora: '15:30', tecnico: null },
  { cliente: 'NOVASALUD', proyecto: 'PLANTA_LURIN', tipo: 'DRT', dias: 13, hora: '08:00', tecnico: 'tecnico2' },
  { cliente: 'DELBARRIO', proyecto: 'CENTRO_DISTRIB', tipo: 'DRT', dias: 14, hora: '07:00', tecnico: 'tecnico3' },
];
/** Visitas que se programan y luego se cancelan (quedan solo en la auditoría). */
const VISITAS_CANCELADAS = [
  { cliente: 'PAMPALEGRE', proyecto: 'MERCADO_MUNICIPAL', tipo: 'DSS', dias: 2, hora: '10:00' },
  { cliente: 'VALLEVERDE', proyecto: 'FUNDO_CHINCHA', tipo: 'DRT', dias: 6, hora: '08:00' },
  { cliente: 'MIRADOR', proyecto: 'HOTEL_CUSCO', tipo: 'LTG', dias: 9, hora: '09:00' },
];

const PROVEEDORES = ['Distribuidora Química Andina S.A.C.', 'Agroquímicos del Pacífico S.R.L.', 'Química Sanitaria del Perú E.I.R.L.'];

/** Insumos que deben quedar con stock bajo (entrada chica, umbral alto). */
const INSUMOS_STOCK_BAJO: Record<string, { entrada: number; umbral: number }> = {
  'Bromatox Bloque': { entrada: 40, umbral: 30 },
  'Cucaguard Gel': { entrada: 300, umbral: 400 },
  'Bactilarv Bti': { entrada: 12, umbral: 20 },
};

/** Insumos a los que se les sube además una resolución (anexo opcional). */
const INSUMOS_CON_RESOLUCION = ['Cipermax 25 EC', 'Brodistop Bloque', 'Hipoclor 5', 'Quatsan 10'];

const UNIDAD_CAMPO: Record<string, { unidad: string; cantidad: number; entradas: [number, number] }> = {
  L: { unidad: 'L', cantidad: 1.5, entradas: [40, 20] },
  ML: { unidad: 'ml', cantidad: 250, entradas: [6000, 3000] },
  G: { unidad: 'g', cantidad: 60, entradas: [3000, 2000] },
  KG: { unidad: 'kg', cantidad: 0.8, entradas: [25, 15] },
  SOBRE: { unidad: 'sobre', cantidad: 2, entradas: [80, 40] },
  BLOQUE: { unidad: 'bloque', cantidad: 6, entradas: [300, 200] },
  UNIDAD: { unidad: 'unidad', cantidad: 1, entradas: [50, 20] },
};

const HALLAZGOS = [
  'Presencia de cucarachas en zona de lavaderos',
  'Rastros de roedores en perímetro externo',
  'Acumulación de residuos orgánicos detrás de equipos',
  'Grietas en zócalos que sirven de refugio',
  'Sin hallazgos de plagas activas',
];
const ACCIONES = ['Sellado de grietas con masilla', 'Limpieza profunda de rejillas', 'Retiro de material en desuso', 'Reubicación de contenedores de basura'];

// ---------------------------------------------------------------------------------------------------------------
// Infraestructura
// ---------------------------------------------------------------------------------------------------------------

interface Servicio {
  id: string;
  tipo: string;
  clienteId: string;
  clienteCodigo: string;
  clienteRazon: string;
  proyectoId: string;
  proyectoNombre: string;
  direccion: string;
  contactoNombre: string;
  contactoCargo: string;
  requiereCertificado: boolean;
  insumos: string[];
  equipos: string[];
}

interface Insumo {
  id: string;
  nombre: string;
  unidad: string;
  fichaKey: string | null;
  msdsKey: string | null;
  resolucionKey: string | null;
}

interface Contexto {
  api: ClienteApi;
  db: Pool;
  hoy: string;
  admin: Sesion;
  supervisor: Sesion;
  tecnicos: Record<TecnicoDemo, Sesion>;
  servicios: Servicio[];
  insumos: Insumo[];
  catalogo: { observaciones: string[]; recomendaciones: string[] };
  conteo: Record<string, number>;
  avisos: string[];
}

/** Inspección ejecutada por el seed y lo necesario para ajustar sus fechas y su documento. */
interface Ejecutada {
  ref: string;
  inspeccionId: string;
  visitaId: string;
  servicio: Servicio;
  fecha: string;
  diasAtras: number;
  horaInicio: string;
  horaFin: string;
  tecnico: TecnicoDemo;
  destino: DestinoDocumento;
}

const log = (texto: string) => console.log(`[GAFER-SEED-OP] ${texto}`);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

function sumar(ctx: Contexto, ref: string, n = 1) {
  ctx.conteo[ref] = (ctx.conteo[ref] ?? 0) + n;
}

function servicioDe(ctx: Contexto, cliente: string, proyecto: string, tipo: string): Servicio {
  const s = ctx.servicios.find((x) => x.clienteCodigo === cliente && x.proyectoNombre === proyecto && x.tipo === tipo);
  if (!s) throw new Error(`No se encontró el servicio ${tipo} de ${cliente}/${proyecto}: ¿se cargó pnpm db:seed:demo?`);
  return s;
}

function leerClave(variable: string): string {
  const valor = process.env[variable]?.trim() || process.env[VARIABLE_CLAVE_UNICA]?.trim();
  if (!valor) throw new Error(`Falta la clave: define ${VARIABLE_CLAVE_UNICA} (una sola clave para todos) o ${variable}; no se guarda en archivos.`);
  return valor;
}

async function cargarCatalogo(db: Pool): Promise<{ servicios: Servicio[]; insumos: Insumo[] }> {
  const { rows } = await db.query(`
    SELECT s.id, s.tipo_servicio, s.requiere_certificado, s.insumos_autorizados, s.equipos_autorizados,
           c.id AS cliente_id, c.codigo_corto, c.razon_social, p.id AS proyecto_id, p.nombre AS proyecto,
           p.direccion_sede, p.contacto_nombre, p.contacto_cargo
      FROM servicios_contratados s
      JOIN proyectos p ON p.id = s.proyecto_id
      JOIN clientes c ON c.id = p.cliente_id
     WHERE c.codigo_corto = ANY($1::text[]) AND s.estado = 'ACTIVO'`, [CODIGOS_CLIENTE_DEMO]);
  const servicios: Servicio[] = rows.map((r) => ({
    id: r.id,
    tipo: r.tipo_servicio,
    clienteId: r.cliente_id,
    clienteCodigo: r.codigo_corto,
    clienteRazon: r.razon_social,
    proyectoId: r.proyecto_id,
    proyectoNombre: r.proyecto,
    direccion: r.direccion_sede || 'Dirección no registrada',
    contactoNombre: r.contacto_nombre || 'Responsable del cliente',
    contactoCargo: r.contacto_cargo || 'Jefe de mantenimiento',
    requiereCertificado: r.requiere_certificado,
    insumos: Array.isArray(r.insumos_autorizados) ? r.insumos_autorizados : [],
    equipos: Array.isArray(r.equipos_autorizados) ? r.equipos_autorizados : [],
  }));
  const ins = await db.query(
    `SELECT id, nombre_comercial, unidad_medida, ficha_tecnica_key, hoja_msds_key, resolucion_key FROM insumos WHERE nombre_comercial = ANY($1::text[]) AND estado = 'ACTIVO'`,
    [NOMBRES_INSUMO_DEMO],
  );
  const insumos: Insumo[] = ins.rows.map((r) => ({
    id: r.id,
    nombre: r.nombre_comercial,
    unidad: r.unidad_medida,
    fichaKey: r.ficha_tecnica_key || null,
    msdsKey: r.hoja_msds_key || null,
    resolucionKey: r.resolucion_key || null,
  }));
  return { servicios, insumos };
}

// ---------------------------------------------------------------------------------------------------------------
// Fases
// ---------------------------------------------------------------------------------------------------------------

async function configurarDirector(ctx: Contexto): Promise<void> {
  const { body } = await ctx.api.get('/mantenimiento/configuracion', ctx.admin);
  const nombre = body.director?.nombre ?? 'Ing. Ricardo Salazar Paredes';
  const cip = body.director?.cip ?? '98214';
  const firma = `data:image/png;base64,${dibujarFirma(20261203, 360, 140, [15, 15, 15]).toString('base64')}`;
  await ctx.api.patch('/mantenimiento/configuracion', { director: { nombre, cip, firma } }, ctx.admin);
  sumar(ctx, 'configuración: firma del director');
}

async function subirComoAdmin(ctx: Contexto, key: string, bytes: Buffer, contentType: string): Promise<void> {
  const { body } = await ctx.api.post('/mantenimiento/storage/upload-url', { key, contentType }, ctx.admin);
  await subirAUrlFirmada(body.uploadUrl, bytes, contentType);
}

async function anexosDeInsumos(ctx: Contexto): Promise<void> {
  for (const insumo of ctx.insumos) {
    const codigo = insumo.fichaKey?.split('/')[2] ?? insumo.id.slice(0, 8);
    if (INSUMOS_CON_RESOLUCION.includes(insumo.nombre) && !insumo.resolucionKey) {
      insumo.resolucionKey = `demo/insumos/${codigo}/resolucion.pdf`;
      await ctx.api.patch(`/mantenimiento/insumos/${insumo.id}`, { resolucionKey: insumo.resolucionKey }, ctx.admin);
    }
    const anexos: Array<[string | null, string, string[]]> = [
      [insumo.fichaKey, 'FICHA TÉCNICA', ['Composición: principio activo y coadyuvantes.', 'Modo de empleo: diluir según dosis de etiqueta.', 'Presentación y almacenamiento: lugar fresco y seco.']],
      [insumo.msdsKey, 'HOJA DE DATOS DE SEGURIDAD (MSDS)', ['Identificación de peligros: nocivo si se ingiere.', 'Primeros auxilios: lavar con abundante agua.', 'Equipo de protección: guantes, lentes y mascarilla.']],
      [insumo.resolucionKey, 'RESOLUCIÓN DE REGISTRO SANITARIO', ['Resolución directoral de registro sanitario de plaguicida de uso en salud pública.', 'Vigencia: cinco años desde su emisión.', 'Uso autorizado: salud pública y doméstico.']],
    ];
    for (const [ref, titulo, lineas] of anexos) {
      if (!ref) continue;
      const pdf = crearPdfSimple(`${titulo} - ${insumo.nombre}`, [`Producto: ${insumo.nombre}`, `Unidad de medida: ${insumo.unidad}`, '', ...lineas]);
      await subirComoAdmin(ctx, ref, pdf, 'application/pdf');
      sumar(ctx, 'anexos de insumos (PDF)');
    }
  }
}

async function inventarioInicial(ctx: Contexto): Promise<void> {
  const ya = await ctx.db.query(`SELECT 1 FROM inventario_movimientos WHERE tipo = 'ENTRADA' AND insumo_id = ANY($1::uuid[]) LIMIT 1`, [
    ctx.insumos.map((i) => i.id),
  ]);
  if (ya.rowCount) {
    log('Inventario: las entradas del seed ya estaban registradas.');
    return;
  }
  const { body: catalogo } = await ctx.api.get('/mantenimiento/proveedores', ctx.admin);
  for (const razonSocial of PROVEEDORES) {
    if (catalogo.items.some((p: { razonSocial: string }) => p.razonSocial === razonSocial)) continue;
    await ctx.api.post('/mantenimiento/proveedores', { razonSocial }, ctx.admin);
  }
  for (const [i, insumo] of ctx.insumos.entries()) {
    const base = UNIDAD_CAMPO[insumo.unidad] ?? UNIDAD_CAMPO.UNIDAD;
    const bajo = INSUMOS_STOCK_BAJO[insumo.nombre];
    const entradas = bajo ? [bajo.entrada] : base.entradas;
    for (const [j, cantidad] of entradas.entries()) {
      await ctx.api.post(
        '/inventario/entradas',
        {
          insumoId: insumo.id,
          lote: loteDe(insumo, j),
          cantidad,
          fecha: sumarDias(ctx.hoy, j === 0 ? -175 : -70),
          fechaVencimiento: sumarDias(ctx.hoy, j === 0 ? 180 + (i % 4) * 45 : 365 + (i % 5) * 30),
          proveedor: PROVEEDORES[(i + j) % PROVEEDORES.length],
        },
        ctx.admin,
      );
      sumar(ctx, 'inventario: entradas de stock');
    }
    const umbral = bajo ? bajo.umbral : Math.round((base.entradas[0] + base.entradas[1]) * 0.15 * 1000) / 1000;
    await ctx.api.put(`/inventario/insumos/${insumo.id}/umbral`, { umbralMinimo: umbral }, ctx.admin);
    sumar(ctx, 'inventario: umbrales');
  }
}

function loteDe(insumo: Insumo, indice: number): string {
  return `LT-${insumo.nombre.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}-${indice === 0 ? '25A' : '26B'}`;
}

/** Planos de los proyectos DRT: un rectángulo cerrado; cada plano numera sus estaciones en su propio tramo. */
async function prepararPlanos(ctx: Contexto): Promise<Map<string, Array<{ id: string; nombre: string }>>> {
  const planos = new Map<string, Array<{ id: string; nombre: string }>>();
  for (const plan of PROYECTOS_DRT) {
    const servicio = servicioDe(ctx, plan.cliente, plan.proyecto, 'DRT');
    const lista: Array<{ id: string; nombre: string }> = [];
    for (const nombre of plan.planos) {
      const existente = await ctx.db.query('SELECT id FROM planos WHERE proyecto_id = $1 AND nombre = $2', [servicio.proyectoId, nombre]);
      if (existente.rowCount) {
        lista.push({ id: existente.rows[0].id, nombre });
        continue;
      }
      const { body } = await ctx.api.post(
        `/mapa-murino/proyectos/${servicio.proyectoId}/planos`,
        { nombre, puntos: [{ x: 40, y: 40 }, { x: 760, y: 40 }, { x: 760, y: 460 }, { x: 40, y: 460 }], cerrado: true },
        ctx.supervisor,
      );
      lista.push({ id: body.id, nombre });
      sumar(ctx, 'mapa murino: planos');
    }
    planos.set(plan.ref, lista);
  }
  return planos;
}

/** Posiciones de las 8 estaciones de un plano (cerca de los muros de los ambientes del plano de ejemplo). */
const POSICIONES_ESTACION = [
  { x: 70, y: 70 },
  { x: 330, y: 70 },
  { x: 400, y: 215 },
  { x: 730, y: 70 },
  { x: 70, y: 430 },
  { x: 230, y: 270 },
  { x: 530, y: 430 },
  { x: 730, y: 430 },
];

async function asegurarVisita(
  ctx: Contexto,
  ref: string,
  servicio: Servicio,
  fecha: string,
  hora: string,
  tecnicoId: string | null,
  nota: string,
): Promise<{ id: string; creada: boolean }> {
  const pasada = fecha < ctx.hoy;
  // Clave natural (sin marca visible): servicio + hora + fecha. Una visita pasada nace con la fecha de hoy y se mueve
  // después; si una corrida anterior se cortó entre ambos pasos, se retoma aquí.
  const existente = await ctx.db.query('SELECT id, fecha::text AS fecha FROM visitas WHERE servicio_id = $1 AND hora = $2::time AND fecha IN ($3::date, $4::date)', [
    servicio.id,
    hora,
    fecha,
    ctx.hoy,
  ]);
  if (existente.rowCount) {
    const fila = existente.rows.find((r) => r.fecha === fecha) ?? existente.rows[0];
    if (pasada && fila.fecha !== fecha) {
      await ctx.db.query(`UPDATE visitas SET fecha = $2, created_at = $3, updated_at = $3 WHERE id = $1`, [fila.id, fecha, instanteLima(sumarDias(fecha, -10), '09:00')]);
    }
    return { id: fila.id, creada: false };
  }
  const { body } = await ctx.api.post(
    '/operaciones/visitas',
    {
      servicioId: servicio.id,
      fecha: pasada ? ctx.hoy : fecha,
      hora,
      ...(tecnicoId ? { tecnicoTitularId: tecnicoId } : {}),
      observaciones: nota,
    },
    ctx.supervisor,
  );
  if (pasada) {
    // La API no programa en el pasado: se lleva a su fecha real antes de atenderla.
    await ctx.db.query(`UPDATE visitas SET fecha = $2, created_at = $3, updated_at = $3 WHERE id = $1`, [
      body.id,
      fecha,
      instanteLima(sumarDias(fecha, -10), '09:00'),
    ]);
  }
  return { id: body.id, creada: true };
}

interface Archivo {
  fileId: string;
  tipo: 'PHOTO' | 'SIGNATURE';
  bytes: Buffer;
  rutaLocal: string;
  capturadaEn: string;
  nombre: string;
}

function archivosDe(ref: string, servicio: Servicio, fecha: string, hora: string, fotos: number): Archivo[] {
  const archivos: Archivo[] = [];
  for (let i = 0; i < fotos; i++) {
    const fileId = uuidDeterminista(`${ref}:foto:${i}`);
    archivos.push({
      fileId,
      tipo: 'PHOTO',
      bytes: dibujarFotoEvidencia(semillaDe(`${ref}:foto:${i}`)),
      rutaLocal: `inspections/INS_${servicio.id}/photos/PH_${fileId}.png`,
      capturadaEn: instanteLima(fecha, sumarMinutos(hora, 15 + i * 12)),
      nombre: `Foto ${i + 1}`,
    });
  }
  const firmaId = uuidDeterminista(`${ref}:firma`);
  archivos.push({
    fileId: firmaId,
    tipo: 'SIGNATURE',
    bytes: dibujarFirma(semillaDe(`${ref}:firma`)),
    rutaLocal: `inspections/INS_${servicio.id}/signatures/SIG_${firmaId}.png`,
    capturadaEn: instanteLima(fecha, sumarMinutos(hora, 80)),
    nombre: 'Firma del cliente',
  });
  return archivos;
}

/** Operación sync.v1 con id determinista: `claveOp` identifica la operación dentro del seed (re-ejecutar no la duplica). */
function operacion(claveOp: string, tipo: string, inspeccionId: string, actorId: string, cuando: string, payload: Record<string, unknown>) {
  return { operationId: uuidDeterminista(`op:${claveOp}`), tipo, agregadoId: inspeccionId, actorId, clienteTimestamp: cuando, payload };
}

function operacionesArchivo(ref: string, archivos: Archivo[], inspeccionId: string, actorId: string) {
  return archivos.map((a) => ({
    operationId: uuidDeterminista(`${ref}:op:archivo:${a.fileId}`),
    tipo: 'REGISTRO_ARCHIVO',
    agregadoId: inspeccionId,
    actorId,
    clienteTimestamp: a.capturadaEn,
    payload: {
      fileId: a.fileId,
      fileType: a.tipo,
      localPathRelative: a.rutaLocal,
      sha256: sha256(a.bytes),
      sizeBytes: a.bytes.length,
      mimeType: 'image/png',
      pinned: a.tipo === 'SIGNATURE',
      capturedAt: a.capturadaEn,
    },
  }));
}

/** Sube cada foto y firma con la URL firmada del técnico y confirma que llegó (GAF-39). */
async function subirEvidencias(ctx: Contexto, tecnico: Sesion, archivos: Archivo[], inspeccionId: string): Promise<void> {
  for (const a of archivos) {
    const key = claveEvidenciaDeInspeccion(a.rutaLocal, inspeccionId);
    if (!key) throw new Error(`Ruta de evidencia inválida: ${a.rutaLocal}`);
    const { body } = await ctx.api.post('/mantenimiento/storage/upload-url', { key, contentType: 'image/png' }, tecnico);
    await subirAUrlFirmada(body.uploadUrl, a.bytes, 'image/png');
    await ctx.api.post('/mantenimiento/storage/evidencias/confirmar', { key }, tecnico);
    sumar(ctx, a.tipo === 'PHOTO' ? 'evidencias: fotos subidas y confirmadas' : 'evidencias: firmas del cliente');
  }
}

async function inspeccionCerrada(ctx: Contexto, visitaId: string): Promise<{ id: string; estado: string } | null> {
  const { rows } = await ctx.db.query('SELECT id, estado FROM inspecciones WHERE visita_id = $1', [visitaId]);
  return rows[0] ?? null;
}

async function sincronizar(ctx: Contexto, tecnico: Sesion, inspeccionId: string, operaciones: object[]) {
  const { body } = await ctx.api.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { inspeccionId, operaciones }, tecnico);
  return body as { procesadas: string[]; mapa?: { estado: string; motivos: string[] } };
}

function consumosDeCampo(ctx: Contexto, servicio: Servicio, zonas: string) {
  return servicio.insumos.slice(0, 2).flatMap((insumoId) => {
    const insumo = ctx.insumos.find((i) => i.id === insumoId);
    if (!insumo) return [];
    const u = UNIDAD_CAMPO[insumo.unidad] ?? UNIDAD_CAMPO.UNIDAD;
    return [
      {
        insumoId,
        dosisAplicada: insumo.unidad === 'BLOQUE' ? '1 bloque por estación' : '10 ml por litro de agua',
        lote: loteDe(insumo, 0),
        cantidadUtilizada: u.cantidad,
        vencimiento: sumarDias(ctx.hoy, 400),
        unidad: u.unidad,
        zonas,
      },
    ];
  });
}

/** Servicio de campo (formulario por bloques): fotos, firma, registro del servicio y cierre. */
async function ejecutarCampo(ctx: Contexto, plan: PlanCampo, dias: number, indice: number, ejecutadas: Ejecutada[]): Promise<void> {
  const servicio = servicioDe(ctx, plan.cliente, plan.proyecto, plan.tipo);
  const ref = `campo-${plan.cliente}-${plan.proyecto}-${plan.tipo}-${dias}`;
  const quien: TecnicoDemo = plan.tecnico ?? (['tecnico1', 'tecnico2', 'tecnico3'] as const)[indice % 3];
  const tecnico = ctx.tecnicos[quien];
  const fecha = sumarDias(ctx.hoy, -dias);
  const horaInicio = ['08:00', '09:30', '14:00', '10:15'][indice % 4];
  const horaFin = sumarMinutos(horaInicio, 110);
  const visita = await asegurarVisita(ctx, ref, servicio, fecha, horaInicio, plan.tecnico ? tecnico.id : null, `Servicio ${plan.tipo} programado`);
  if (visita.creada) sumar(ctx, 'programación: visitas pasadas');

  const destino = destinoDocumento(dias, DOCUMENTOS_ESPECIALES[ref]);
  const previa = await inspeccionCerrada(ctx, visita.id);
  if (previa && previa.estado !== 'BORRADOR') {
    ejecutadas.push({ ref, inspeccionId: previa.id, visitaId: visita.id, servicio, fecha, diasAtras: dias, horaInicio, horaFin, tecnico: quien, destino });
    return;
  }

  const { body: insp } = await ctx.api.post('/operaciones/inspecciones', { servicioId: servicio.id, visitaId: visita.id }, tecnico);
  const archivos = archivosDe(ref, servicio, fecha, horaInicio, 2 + (indice % 2));
  const zonas = ['Cocina y almacén', 'Áreas comunes y servicios higiénicos', 'Perímetro y patio', 'Oficinas y archivo'][indice % 4];
  const consumos = consumosDeCampo(ctx, servicio, zonas);
  const obs = ctx.catalogo.observaciones;
  const rec = ctx.catalogo.recomendaciones;
  const formulario = {
    id: uuidDeterminista(`${ref}:formulario`),
    clienteId: servicio.clienteId,
    clienteCodigo: servicio.clienteCodigo,
    clienteRazon: servicio.clienteRazon,
    proyectoId: servicio.proyectoId,
    proyectoNombre: servicio.proyectoNombre,
    servicioId: servicio.id,
    servicioEtiqueta: `${servicio.tipo} - ${servicio.proyectoNombre}`,
    tipoServicio: servicio.tipo,
    requiereCertificado: servicio.requiereCertificado,
    fecha,
    horaInicio,
    horaFin,
    personal: [tecnico.nombre],
    equipos: servicio.equipos.slice(0, 2),
    insumos: consumos.map((c) => ({
      insumoId: c.insumoId,
      nombreComercial: ctx.insumos.find((i) => i.id === c.insumoId)?.nombre,
      dosisReal: c.dosisAplicada,
      aplicado: true,
      lote: c.lote,
      vencimiento: c.vencimiento,
      cantidad: String(c.cantidadUtilizada),
      unidad: c.unidad,
      zonas: c.zonas,
    })),
    metodos: [['Aspersión'], ['Nebulización', 'Gel'], ['Termonebulización'], ['Aspersión', 'Cebado']][indice % 4],
    temperatura: String(18 + (indice % 9)),
    humedad: String(55 + (indice % 25)),
    viento: ['Calmo', 'Leve', 'Moderado'][indice % 3],
    estadoGeneral: ['Bueno', 'Regular', 'Bueno', 'Deficiente'][indice % 4],
    nivelInfestacion: ['Bajo', 'Nulo', 'Moderado', 'Bajo'][indice % 4],
    hallazgos: [HALLAZGOS[indice % HALLAZGOS.length]],
    hallazgosDetalle: 'Hallazgos registrados durante el recorrido de la sede.',
    acciones: [ACCIONES[indice % ACCIONES.length]],
    observaciones: obs.length ? [obs[indice % obs.length]] : ['Ambientes ordenados al momento del servicio'],
    observacionesLibre: `Servicio ejecutado en ${zonas.toLowerCase()} sin interrupciones de la operación del cliente.`,
    recomendaciones: rec.length ? [rec[indice % rec.length]] : ['Mantener la limpieza diaria de las zonas tratadas'],
    fotos: archivos.filter((a) => a.tipo === 'PHOTO').map((a) => ({ id: a.fileId, nombre: a.nombre, url: a.rutaLocal })),
    firma: null,
    firmanteNombre: servicio.contactoNombre,
    firmanteCargo: servicio.contactoCargo,
    responsableNoDisponible: false,
    estado: 'ENVIADO_A_REVISION',
    guardados: [
      { usuario: tecnico.usuario, fechaHora: instanteLima(fecha, horaFin), accion: 'Cierre de inspección' },
      { usuario: tecnico.usuario, fechaHora: instanteLima(fecha, horaFin), accion: 'Enviado a revisión' },
    ],
  };

  await sincronizar(ctx, tecnico, insp.id, [
    ...operacionesArchivo(ref, archivos, insp.id, tecnico.id),
    operacion(`${ref}:campo`, 'REGISTRO_SERVICIO_CAMPO', insp.id, tecnico.id, instanteLima(fecha, horaFin), formulario),
  ]);
  await subirEvidencias(ctx, tecnico, archivos, insp.id);
  // Algunos servicios los hicieron dos técnicos: el que cierra va siempre en el personal.
  const otro = ctx.tecnicos[(['tecnico1', 'tecnico2', 'tecnico3'] as const)[(indice + 1) % 3]];
  await ctx.api.post(
    `/operaciones/inspecciones/${insp.id}/cerrar`,
    { consumos, equiposIds: servicio.equipos.slice(0, 2), ...(indice % 3 === 0 && otro.id !== tecnico.id ? { personalIds: [tecnico.id, otro.id] } : {}) },
    tecnico,
  );
  sumar(ctx, 'inspecciones de campo cerradas');
  ejecutadas.push({ ref, inspeccionId: insp.id, visitaId: visita.id, servicio, fecha, diasAtras: dias, horaInicio, horaFin, tecnico: quien, destino });
}

/** Visita DRT: acta con planilla por estación, operaciones de estación hacia el mapa murino, fotos, firma y cierre. */
async function ejecutarDrt(
  ctx: Contexto,
  plan: PlanDrt,
  planos: Array<{ id: string; nombre: string }>,
  visitaIndice: number,
  ejecutadas: Ejecutada[],
): Promise<void> {
  const servicio = servicioDe(ctx, plan.cliente, plan.proyecto, 'DRT');
  const dias = plan.dias[visitaIndice];
  const ref = `${plan.ref}-v${visitaIndice + 1}`;
  const tecnico = ctx.tecnicos[plan.tecnico];
  const fecha = sumarDias(ctx.hoy, -dias);
  const horaInicio = dias === 0 ? '07:30' : ['07:00', '08:00', '09:00'][visitaIndice % 3];
  const horaFin = sumarMinutos(horaInicio, 95);
  const visita = await asegurarVisita(ctx, ref, servicio, fecha, horaInicio, tecnico.id, `Control de roedores, visita ${visitaIndice + 1}`);
  if (visita.creada) sumar(ctx, 'programación: visitas pasadas');
  const destino = destinoDocumento(dias);

  const previa = await inspeccionCerrada(ctx, visita.id);
  if (previa && previa.estado !== 'BORRADOR') {
    ejecutadas.push({ ref, inspeccionId: previa.id, visitaId: visita.id, servicio, fecha, diasAtras: dias, horaInicio, horaFin, tecnico: plan.tecnico, destino });
    return;
  }

  const { body: insp } = await ctx.api.post('/operaciones/inspecciones', { servicioId: servicio.id, visitaId: visita.id }, tecnico);
  const instalacion = visitaIndice === 0;
  const lote = 'RB-2026-0412';
  const vencimiento = sumarDias(ctx.hoy, 300);
  const planilla: ItemEstacionPlanilla[] = [];
  const estados: Array<{ numero: number; tipo: TipoDispositivoElegible; estado: EstadoPlanilla; cambioCebo: boolean }> = [];
  planos.forEach((plano, p) => {
    for (let n = 1; n <= 8; n++) {
      // La numeración es por plano: 1..8 en cada plano (UNIQUE (plano_id, numero)).
      const numero = n;
      // GAF-102: mayoría de cebo raticida y una trampa de cada tipo por plano; estados que dan los 4 de la leyenda.
      const tipo = tipoDispositivoEstacion(n, plan.rotacion + p);
      const esCebo = tipo === 'CEBO_RATICIDA';
      const estado = estadoEstacion(n, visitaIndice, plan.rotacion + p);
      const estadoFisico: EstadoFisicoEstacion = estadoFisicoEstacion(n, visitaIndice, plan.rotacion + p);
      const consumo = estado === 'CON_CONSUMO';
      const cambioCebo = !instalacion && esCebo && estado === 'SIN_ACTIVIDAD' && estadoFisico === 'MALAS_CONDICIONES';
      const porcentaje = consumo ? ([25, 50, 75, 100] as const)[(numero + visitaIndice) % 4] : 0;
      const gramos = esCebo ? 40 : 0;
      const consumidos = Math.round((gramos * porcentaje) / 100);
      const repuestos = cambioCebo ? gramos : consumidos;
      estados.push({ numero, tipo, estado, cambioCebo });
      planilla.push({
        numero,
        estado,
        consumoGramos: consumidos,
        repuestoGramos: repuestos,
        // Como la app: una trampa no lleva cebo, gramos, lote ni vencimiento (su atrayente es opcional).
        ...(esCebo ? { tipoCebo: 'BLOQUE_10G', cantidadGramos: gramos, lote, vencimiento } : {}),
        huboConsumo: instalacion ? false : consumo,
        porcentajeConsumo: porcentaje,
        estadoFisico,
        cantidadReposicion: repuestos,
        esInstalacion: instalacion,
        planoId: plano.id,
        ...(instalacion
          ? { posicion: { x: POSICIONES_ESTACION[n - 1].x + p * 6, y: POSICIONES_ESTACION[n - 1].y }, tipoEstacion: tipoEstacionDe(tipo), tipoDispositivo: tipo }
          : {}),
        ...(estado === 'SIN_ACCESO' ? { observaciones: 'Sin acceso: zona cerrada con candado por el cliente' } : {}),
        ...(estado === 'EXTRAVIADA' ? { observaciones: 'Estación extraviada; se repuso en el mismo punto' } : {}),
        ...(cambioCebo ? { observaciones: 'Cebo húmedo y enmohecido: se cambió por mal estado' } : {}),
        ...(!esCebo && consumo ? { observaciones: 'Trampa activada con captura' } : {}),
      });
    }
  });

  const archivos = archivosDe(ref, servicio, fecha, horaInicio, 2);
  const firma = archivos.find((a) => a.tipo === 'SIGNATURE')!;
  const cebos = estados.filter((e) => e.tipo === 'CEBO_RATICIDA');
  const trampas = estados.filter((e) => e.tipo !== 'CEBO_RATICIDA');
  const consumidos = instalacion ? 0 : cebos.filter((e) => e.estado === 'CON_CONSUMO').length;
  const cambiados = cebos.filter((e) => e.cambioCebo).length;
  const activadas = instalacion ? 0 : trampas.filter((e) => e.estado === 'CON_CONSUMO').length;
  const acta = ActaServicioDrtSchema.parse({
    servicioId: servicio.id,
    clienteRazonSocial: servicio.clienteRazon,
    sedeDireccion: servicio.direccion,
    fecha,
    areaTratadaM2: 850 + planos.length * 400,
    horaInicio,
    horaTermino: horaFin,
    primeraVisita: instalacion,
    actividad: instalacion ? 'INSTALACION' : 'MONITOREO',
    tipoCebo: 'BLOQUE_10G',
    cebosInstalados: cebos.length,
    cebosConsumidos: consumidos,
    cebosRepuestos: consumidos + cambiados,
    tipoTrampa: 'MECANICA',
    trampasInstaladas: trampas.length,
    trampasActivadas: activadas,
    roedoresDetectados: consumidos === 0 ? [] : consumidos > 3 ? ['R_NORVEGICUS', 'MUS_MUSCULUS'] : ['MUS_MUSCULUS'],
    resultadosRecomendaciones:
      consumidos > 3
        ? 'Actividad alta de roedores en el sector norte: reforzar el sellado de accesos y retirar residuos a diario.'
        : 'Actividad baja o nula: mantener el programa de monitoreo y el orden en los almacenes.',
    observacionesCliente: 'Conforme con el servicio realizado.',
    firmas: {
      personalResponsableNombre: tecnico.nombre,
      personalResponsableCargo: 'Técnico operador',
      clienteConformidadNombre: servicio.contactoNombre,
      clienteConformidadCargo: servicio.contactoCargo,
      fecha,
      firmaArchivoId: firma.fileId,
      firmaRutaLocalRelativa: firma.rutaLocal,
    },
    planillaEstaciones: planilla,
    fotos: archivos
      .filter((a) => a.tipo === 'PHOTO')
      .map((a) => ({ id: a.fileId, nombre: a.nombre, rutaLocalRelativa: a.rutaLocal, tamanoBytes: a.bytes.length, sha256: sha256(a.bytes), mimeType: 'image/png', capturadaEn: a.capturadaEn })),
    actualizadoEn: instanteLima(fecha, horaFin),
    actualizadoPor: tecnico.usuario,
    cerradaEnRevision: true,
    cerradoPor: tecnico.nombre,
  });

  const cuando = instanteLima(fecha, sumarMinutos(horaInicio, 60));
  const opsEstacion = planilla.map((est) => {
    const huboConsumo = est.huboConsumo ?? false;
    // GAF-102: como la app, una trampa solo informa su captura (`huboConsumo`), sin datos de cebo.
    const datosCebo =
      est.tipoCebo === undefined
        ? {}
        : {
            porcentajeConsumo: huboConsumo ? est.porcentajeConsumo : 0,
            cantidadGramos: est.cantidadGramos,
            consumoGramos: huboConsumo ? est.consumoGramos : 0,
            cantidadReposicion: est.cantidadReposicion ?? 0,
            tipoCebo: est.tipoCebo,
            lote: est.lote,
            vencimiento: est.vencimiento,
          };
    const payload = PayloadEstacionSyncSchema.parse({
      numeroEstacion: est.numero,
      huboConsumo,
      ...datosCebo,
      estadoFisico: est.estadoFisico,
      esInstalacion: instalacion,
      planoId: est.planoId,
      ...(est.posicion ? { posicion: est.posicion } : {}),
      ...(est.tipoEstacion ? { tipoEstacion: est.tipoEstacion } : {}),
      ...(est.tipoDispositivo ? { tipoDispositivo: est.tipoDispositivo } : {}),
      // GAF-102: el estado de la planilla decide "sin inspección" en la leyenda del mapa.
      estadoEstacion: est.estado,
      colorIcono: huboConsumo ? 'ROJO' : 'VERDE',
      ...(instalacion ? { colorAura: 'SIN_COLOR' } : {}),
      ...(est.observaciones ? { observaciones: est.observaciones } : {}),
    });
    return operacion(`${ref}:estacion:${est.planoId}:${est.numero}`, 'REGISTRO_ESTACION', insp.id, tecnico.id, cuando, payload);
  });

  const res = await sincronizar(ctx, tecnico, insp.id, [
    ...operacionesArchivo(ref, archivos, insp.id, tecnico.id),
    ...opsEstacion,
    operacion(`${ref}:drt`, 'REGISTRO_SERVICIO_DRT', insp.id, tecnico.id, instanteLima(fecha, horaFin), acta as unknown as Record<string, unknown>),
  ]);
  if (res.mapa && res.mapa.estado !== 'ACTUALIZADO') {
    ctx.avisos.push(`Mapa ${ref}: ${res.mapa.estado} (${res.mapa.motivos.join('; ')})`);
  }
  await subirEvidencias(ctx, tecnico, archivos, insp.id);

  const raticida = ctx.insumos.find((i) => servicio.insumos.includes(i.id) && i.unidad === 'BLOQUE') ?? ctx.insumos.find((i) => i.unidad === 'BLOQUE');
  const bloques = instalacion ? cebos.length : consumidos + cambiados;
  const consumosDrt =
    raticida && bloques > 0
      ? [{ insumoId: raticida.id, dosisAplicada: '1 bloque por estación', lote: loteDe(raticida, 0), cantidadUtilizada: bloques, vencimiento, unidad: 'bloque', zonas: planos.map((p) => p.nombre).join(', ') }]
      : [];
  await ctx.api.post(`/operaciones/inspecciones/${insp.id}/cerrar`, { consumos: consumosDrt, equiposIds: servicio.equipos.slice(0, 1) }, tecnico);
  sumar(ctx, 'actas DRT cerradas');
  sumar(ctx, 'mapa murino: registros de estación', planilla.length);
  ejecutadas.push({ ref, inspeccionId: insp.id, visitaId: visita.id, servicio, fecha, diasAtras: dias, horaInicio, horaFin, tecnico: plan.tecnico, destino });
}

async function imagenDePlano(ctx: Contexto, planos: Map<string, Array<{ id: string; nombre: string }>>): Promise<void> {
  const plano = planos.get(DRT_CON_IMAGEN)?.[0];
  if (!plano) return;
  const ya = await ctx.db.query('SELECT 1 FROM planos_imagenes WHERE plano_id = $1', [plano.id]);
  if (!ya.rowCount) {
    const png = dibujarPlanoPlanta();
    const { body } = await ctx.api.post(`/mapa-murino/planos/${plano.id}/imagen/subida`, { contentType: 'image/png', tamanoBytes: png.length }, ctx.supervisor);
    await subirAUrlFirmada(body.uploadUrl, png, 'image/png');
    await ctx.api.put(`/mapa-murino/planos/${plano.id}/imagen`, { key: body.key }, ctx.supervisor);
    sumar(ctx, 'mapa murino: imágenes de plano');
  }
  const { rows } = await ctx.db.query('SELECT id, numero FROM mapa_estaciones WHERE plano_id = $1 ORDER BY numero', [plano.id]);
  for (const e of rows) {
    const p = POSICIONES_ESTACION[(e.numero - 1) % 8];
    await ctx.api.put(
      `/mapa-murino/planos/${plano.id}/estaciones/${e.id}/ubicacion`,
      { posicion: { x: p.x / PLANO_DEMO.ancho, y: p.y / PLANO_DEMO.alto } },
      ctx.supervisor,
    );
  }
  sumar(ctx, 'mapa murino: estaciones ubicadas en la imagen', rows.length);
}

async function programacionFutura(ctx: Contexto): Promise<void> {
  let nuevas = 0;
  for (const [i, v] of VISITAS_FUTURAS.entries()) {
    const servicio = servicioDe(ctx, v.cliente, v.proyecto, v.tipo);
    const r = await asegurarVisita(
      ctx,
      `futura-${i + 1}-${v.cliente}-${v.tipo}`,
      servicio,
      sumarDias(ctx.hoy, v.dias),
      v.hora,
      v.tecnico ? ctx.tecnicos[v.tecnico].id : null,
      v.tecnico ? 'Visita programada' : 'Visita programada; titular por asignar',
    );
    if (r.creada) {
      nuevas++;
      sumar(ctx, v.dias === 0 ? 'programación: visitas de hoy' : 'programación: visitas próximas');
    }
  }
  if (nuevas === 0) return; // ya se habían programado (y cancelado) en una corrida anterior
  for (const v of VISITAS_CANCELADAS) {
    const servicio = servicioDe(ctx, v.cliente, v.proyecto, v.tipo);
    const { body } = await ctx.api.post(
      '/operaciones/visitas',
      { servicioId: servicio.id, fecha: sumarDias(ctx.hoy, v.dias), hora: v.hora, observaciones: 'Cliente pidió reprogramar' },
      ctx.supervisor,
    );
    await ctx.api.delete(`/operaciones/visitas/${body.id}`, ctx.supervisor);
    sumar(ctx, 'programación: visitas canceladas');
  }
}

/**
 * Spec §8.4: `inspecciones_auditoria` y `documentos_transiciones` son de solo inserción (migración 030). El seed de demo
 * necesita fechar en el pasado sus propias filas para simular historial; lo hace en una transacción con
 * `session_replication_role = replica`, que solo puede activar un superusuario de PostgreSQL. La aplicación nunca puede
 * saltarse el trigger. Si el usuario de la base no tiene ese permiso, el ajuste se omite con un aviso.
 */
async function sinTriggersDeBitacora(ctx: Contexto, que: string, fn: (q: (sql: string, valores: unknown[]) => Promise<unknown>) => Promise<void>): Promise<void> {
  const cliente = await ctx.db.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query("SET LOCAL session_replication_role = 'replica'");
    await fn((sql, valores) => cliente.query(sql, valores));
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => undefined);
    ctx.avisos.push(`No se fecharon en el pasado ${que}: ${(error as Error).message}`);
  } finally {
    cliente.release();
  }
}

/** Fechas retroactivas de lo que generó cada inspección (ver la cabecera del archivo). */
async function ajustarFechas(ctx: Contexto, ejecutadas: Ejecutada[]): Promise<void> {
  for (const e of ejecutadas) {
    const inicio = instanteLima(e.fecha, e.horaInicio);
    const fin = instanteLima(e.fecha, e.horaFin);
    await ctx.db.query(
      `UPDATE inspecciones SET fecha_ejecucion = $2, hora_inicio = $3, hora_fin = $4, created_at = $5, updated_at = $6 WHERE id = $1`,
      [e.inspeccionId, e.fecha, e.horaInicio, e.horaFin, inicio, fin],
    );
    await sinTriggersDeBitacora(ctx, 'los registros de auditoría de la inspección', (q) =>
      q(`UPDATE inspecciones_auditoria SET server_received_at = $2 WHERE inspeccion_id = $1 AND server_received_at > $2`, [e.inspeccionId, fin]).then(() => undefined),
    );
    await ctx.db.query(`UPDATE inspecciones_evidencias SET created_at = $2, recibida_en = CASE WHEN recibida_en IS NULL THEN NULL ELSE $2::timestamptz END WHERE inspeccion_id = $1`, [
      e.inspeccionId,
      fin,
    ]);
    await ctx.db.query(`UPDATE documentos SET fecha = $2, created_at = $3, updated_at = GREATEST($3, LEAST(updated_at, now())) WHERE inspeccion_id = $1`, [
      e.inspeccionId,
      e.fecha,
      fin,
    ]);
  }
}

async function ajustarTransiciones(ctx: Contexto, ejecutadas: Ejecutada[]): Promise<void> {
  const ahora = new Date().toISOString();
  for (const e of ejecutadas) {
    const doc = await ctx.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [e.inspeccionId]);
    if (!doc.rowCount) continue;
    const { rows } = await ctx.db.query('SELECT id FROM documentos_transiciones WHERE documento_id = $1 ORDER BY created_at, id', [doc.rows[0].id]);
    const momentos = momentosTransiciones(rows.length, instanteLima(e.fecha, e.horaFin), ahora);
    await sinTriggersDeBitacora(ctx, 'las transiciones del documento', async (q) => {
      for (const [i, t] of rows.entries()) await q('UPDATE documentos_transiciones SET created_at = $2 WHERE id = $1', [t.id, momentos[i]]);
    });
    if (momentos.length) await ctx.db.query('UPDATE documentos SET updated_at = $2 WHERE id = $1', [doc.rows[0].id, momentos[momentos.length - 1]]);
  }
}

async function documentoDe(ctx: Contexto, inspeccionId: string) {
  const { rows } = await ctx.db.query('SELECT id, codigo, estado, pdf_estado, pdf_version FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
  return rows[0] as { id: string; codigo: string; estado: string; pdf_estado: string | null; pdf_version: number } | undefined;
}

async function esperarPdfs(ctx: Contexto, ids: string[], minutos = 8): Promise<void> {
  if (ids.length === 0) return;
  const limite = Date.now() + minutos * 60_000;
  for (;;) {
    const { rows } = await ctx.db.query(`SELECT pdf_estado, count(*)::int AS n FROM documentos WHERE id = ANY($1) GROUP BY pdf_estado`, [ids]);
    const pendientes = rows.filter((r) => r.pdf_estado === 'PENDIENTE' || r.pdf_estado === 'GENERANDO').reduce((s, r) => s + r.n, 0);
    if (pendientes === 0) {
      const errores = rows.find((r) => r.pdf_estado === 'ERROR');
      if (errores) ctx.avisos.push(`${errores.n} PDF quedaron en ERROR (ver documentos.pdf_error)`);
      return;
    }
    if (Date.now() > limite) {
      ctx.avisos.push(`${pendientes} PDF seguían pendientes tras ${minutos} min (¿está corriendo el worker?)`);
      return;
    }
    log(`Esperando al worker: ${pendientes} PDF pendientes...`);
    await esperar(4000);
  }
}

async function flujoDocumentos(ctx: Contexto, ejecutadas: Ejecutada[]): Promise<void> {
  let motivo = 0;
  const aprobados: string[] = [];
  for (const e of ejecutadas) {
    const doc = await documentoDe(ctx, e.inspeccionId);
    if (!doc || doc.estado !== 'ENVIADO_A_REVISION') continue;
    if (e.destino === 'OBSERVADO') {
      await ctx.api.post(`/documentos/${doc.id}/transicion`, { nuevoEstado: 'OBSERVADO', motivo: MOTIVOS_OBSERVACION[motivo++ % MOTIVOS_OBSERVACION.length] }, ctx.supervisor);
      sumar(ctx, 'documentos: observados');
    } else if (e.destino !== 'EN_REVISION' && !(e.destino === 'REABIERTO' && doc.pdf_version > 1)) {
      await ctx.api.post(`/documentos/${doc.id}/transicion`, { nuevoEstado: 'APROBADO' }, ctx.supervisor);
      aprobados.push(doc.id);
      sumar(ctx, 'documentos: aprobados (PDF)');
    }
  }
  await esperarPdfs(ctx, aprobados);

  for (const e of ejecutadas) {
    const doc = await documentoDe(ctx, e.inspeccionId);
    if (!doc) continue;
    if (e.destino === 'ENVIADO' && doc.estado === 'APROBADO' && doc.pdf_estado === 'GENERADO') {
      await ctx.api.post(`/documentos/${doc.id}/transicion`, { nuevoEstado: 'ENVIADO' }, ctx.supervisor);
      sumar(ctx, 'documentos: enviados al cliente');
    }
    if (e.destino === 'REABIERTO') await reabrirYCorregir(ctx, e);
  }
}

/** GAF-51: el administrador reabre un documento aprobado, el técnico corrige y vuelve a cerrar, y se aprueba otra vez. */
async function reabrirYCorregir(ctx: Contexto, e: Ejecutada): Promise<void> {
  let doc = await documentoDe(ctx, e.inspeccionId);
  if (!doc) return;
  if (doc.estado === 'APROBADO' && doc.pdf_version === 1 && doc.pdf_estado === 'GENERADO') {
    await ctx.api.post(
      `/documentos/${doc.id}/reabrir`,
      // Spec §7.7: el motivo sale del catálogo «Motivos de modificación» (sembrado por la migración 001).
      { motivoCatalogo: 'Solicitud del cliente', detalle: 'El cliente pidió corregir las zonas tratadas indicadas en el informe aprobado.' },
      ctx.admin,
    );
    sumar(ctx, 'documentos: reabiertos por el administrador');
    doc = await documentoDe(ctx, e.inspeccionId);
  }
  if (!doc) return;
  if (doc.estado === 'OBSERVADO') {
    const tecnico = ctx.tecnicos[e.tecnico];
    await ctx.api.post('/operaciones/inspecciones', { servicioId: e.servicio.id, visitaId: e.visitaId }, tecnico);
    await sincronizar(ctx, tecnico, e.inspeccionId, [
      operacion(`${e.ref}:correccion`, 'REGISTRO_SERVICIO_CAMPO', e.inspeccionId, tecnico.id, instanteLima(e.fecha, sumarMinutos(e.horaFin, 30)), {
        servicioId: e.servicio.id,
        observaciones: ['Zonas tratadas corregidas a pedido del cliente'],
        observacionesLibre: 'Se trataron almacén, cocina y patio de carga (corrección del informe).',
        recomendaciones: ['Mantener cerradas las puertas de carga fuera del horario de recepción'],
      }),
    ]).catch((error: Error) => ctx.avisos.push(`Corrección ${e.ref}: ${error.message}`));
    await ctx.api.post(`/operaciones/inspecciones/${e.inspeccionId}/cerrar`, { consumos: consumosDeCampo(ctx, e.servicio, 'Almacén, cocina y patio de carga') }, tecnico);
    doc = await documentoDe(ctx, e.inspeccionId);
  }
  if (doc && doc.estado === 'ENVIADO_A_REVISION') {
    await ctx.api.post(`/documentos/${doc.id}/transicion`, { nuevoEstado: 'APROBADO' }, ctx.supervisor);
    await esperarPdfs(ctx, [doc.id]);
    sumar(ctx, 'documentos: aprobados de nuevo tras reabrir (PDF v2)');
  }
}

async function reportesRoedores(ctx: Contexto): Promise<void> {
  for (const [i, ref] of REPORTES_ROEDORES.entries()) {
    const plan = PROYECTOS_DRT.find((p) => p.ref === ref)!;
    const servicio = servicioDe(ctx, plan.cliente, plan.proyecto, 'DRT');
    const existente = await ctx.db.query(
      `SELECT d.id, d.estado FROM documentos d JOIN reportes_roedores r ON r.documento_id = d.id WHERE d.proyecto_id = $1 ORDER BY d.created_at DESC LIMIT 1`,
      [servicio.proyectoId],
    );
    let id: string;
    let estado: string;
    if (existente.rowCount) {
      ({ id, estado } = existente.rows[0]);
    } else {
      const { body } = await ctx.api.post('/documentos/reportes-roedores', { proyectoId: servicio.proyectoId }, ctx.supervisor);
      id = body.id;
      estado = body.estado;
      sumar(ctx, 'reportes de roedores');
    }
    if (i === 0 && estado === 'ENVIADO_A_REVISION') {
      await ctx.api.post(`/documentos/${id}/transicion`, { nuevoEstado: 'APROBADO' }, ctx.supervisor);
      await esperarPdfs(ctx, [id]);
      sumar(ctx, 'reportes de roedores aprobados (PDF)');
    }
  }
}

/** Certificados de saneamiento que emite el seed como máximo (uno por servicio, el informe más reciente). */
const MAX_CERTIFICADOS = 6;

/**
 * Certificado de Saneamiento Ambiental de los informes aprobados (o enviados) de servicios que requieren certificado:
 * el más reciente de cada servicio, como lo haría la Supervisión desde el informe. Un informe que ya tiene certificado
 * no se vuelve a pedir, así que re-ejecutar el seed no emite otro.
 */
async function certificados(ctx: Contexto): Promise<void> {
  const { rows } = await ctx.db.query<{ informe_id: string; servicio_id: string; fecha: string }>(
    `SELECT d.id AS informe_id, s.id AS servicio_id, to_char(i.fecha_ejecucion, 'YYYY-MM-DD') AS fecha
       FROM documentos d
       JOIN inspecciones i ON i.id = d.inspeccion_id
       JOIN servicios_contratados s ON s.id = i.servicio_id
      WHERE d.tipo = 'INFORME' AND d.estado IN ('APROBADO', 'ENVIADO')
        AND s.requiere_certificado AND s.vigencia_dias IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM certificados_saneamiento c WHERE c.servicio_id = s.id AND c.fecha_servicio >= i.fecha_ejecucion)`,
  );
  const emitidos: string[] = [];
  for (const informeId of informesACertificar(rows.map((r) => ({ informeId: r.informe_id, servicioId: r.servicio_id, fecha: r.fecha })), MAX_CERTIFICADOS)) {
    try {
      // Spec §4, §7.3: las fechas las ingresa quien emite; el demo usa las sugeridas por el detalle del informe.
      const { body: informe } = await ctx.api.get(`/documentos/${informeId}`, ctx.supervisor);
      const fechas = informe?.certificado?.sugerencia;
      if (!fechas) throw new Error('el informe no ofrece fechas sugeridas para el certificado');
      const { body } = await ctx.api.post(`/documentos/${informeId}/certificado`, fechas, ctx.supervisor);
      emitidos.push(body.id);
      sumar(ctx, 'certificados de saneamiento emitidos (PDF)');
    } catch (error) {
      ctx.avisos.push(`Certificado del informe ${informeId}: ${(error as Error).message}`);
    }
  }
  await esperarPdfs(ctx, emitidos);
}

// ---------------------------------------------------------------------------------------------------------------
// Verificación
// ---------------------------------------------------------------------------------------------------------------

async function verificar(ctx: Contexto): Promise<string[]> {
  const lineas: string[] = [];
  const desde = sumarDias(ctx.hoy, -180);
  const periodo = `desde=${desde}&hasta=${ctx.hoy}`;
  const probar = async (nombre: string, ruta: string, resumen: (b: any) => string) => {
    try {
      const { body } = await ctx.api.get(ruta, ctx.admin);
      lineas.push(`  OK   ${nombre.padEnd(34)} ${resumen(body)}`);
    } catch (error) {
      lineas.push(`  FALLA ${nombre.padEnd(33)} ${(error as Error).message.slice(0, 160)}`);
    }
  };
  const largo = (x: unknown) => (Array.isArray(x) ? x.length : 0);
  await probar('/estadisticas/alertas', '/estadisticas/alertas', (b) => {
    const items: Array<{ categoria: string }> = Array.isArray(b) ? b : (b.items ?? b.alertas ?? []);
    const por = items.reduce<Record<string, number>>((acc, a) => ({ ...acc, [a.categoria]: (acc[a.categoria] ?? 0) + 1 }), {});
    return `${items.length} alertas ${JSON.stringify(por)}`;
  });
  await probar('/estadisticas/drt', `/estadisticas/drt?${periodo}`, (b) => JSON.stringify(b).slice(0, 160));
  await probar('/estadisticas/clientes/resumen', `/estadisticas/clientes/resumen?${periodo}`, (b) => `${largo(b.clientes ?? b.items ?? b)} filas`);
  await probar('/estadisticas/actividades', `/estadisticas/actividades?${periodo}`, (b) => JSON.stringify(b).slice(0, 160));
  await probar('/inventario/alertas', '/inventario/alertas', (b) => `${b.total} alertas (${(b.items ?? []).map((a: { tipo: string; nombreComercial: string }) => `${a.tipo}:${a.nombreComercial}`).join(', ')})`);
  await probar('/auditoria', '/auditoria?limit=5', (b) => `total ${b.total ?? largo(b.items)}`);
  for (const estado of ['ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO', 'ENVIADO']) {
    await probar(`/documentos?estado=${estado}`, `/documentos?estado=${estado}`, (b) => `${largo(b)} documentos`);
  }
  await probar('/documentos?tipo=CERTIFICADO', '/documentos?tipo=CERTIFICADO', (b) => `${largo(b)} certificados`);
  const { rows } = await ctx.db.query(
    `SELECT id, codigo FROM documentos WHERE pdf_estado = 'GENERADO' AND estado IN ('APROBADO', 'ENVIADO') ORDER BY pdf_generado_at DESC LIMIT 3`,
  );
  for (const d of rows) {
    const res = await ctx.api.crudo('GET', `/documentos/${d.id}/pdf`, ctx.supervisor);
    const bytes = Buffer.from(await res.arrayBuffer());
    const ok = res.ok && bytes.subarray(0, 5).toString('latin1') === '%PDF-';
    lineas.push(`  ${ok ? 'OK  ' : 'FALLA'} PDF ${d.codigo.padEnd(30)} ${res.status} ${bytes.length} bytes desde el almacenamiento`);
  }
  return lineas;
}

// ---------------------------------------------------------------------------------------------------------------

async function main(): Promise<void> {
  const argumentos = process.argv.slice(2);
  if (argumentos.includes('--limpiar')) {
    throw new Error(
      '--limpiar no está soportado: la operación se registra en tablas de solo inserción (auditoría, kardex, versiones de PDF, ' +
        'reportes de roedores, mapa de visitas en revisión). Para volver a empezar, recrea la base y corre db:migrate y db:seed:demo.',
    );
  }
  const desconocidos = argumentos.filter((a) => a !== '--confirmar-destino-remoto');
  if (desconocidos.length) throw new Error(`Argumento desconocido: ${desconocidos.join(' ')}. Admitido: --confirmar-destino-remoto`);

  const destino = verificarEntorno(process.env);
  log('Operación de prueba (ficticia), no son datos reales de GAFER.');
  log(`Base: ${describirDestino(destino)}`);
  exigirDestinoConfirmado(destino, { limpiar: false, regenerarClaves: false, confirmarDestinoRemoto: argumentos.includes('--confirmar-destino-remoto') });

  const api = new ClienteApi((process.env.GAFER_API_URL ?? 'http://localhost:3000/api').replace(/\/$/, ''));
  const usuario = (rol: string, porDefecto: string) => process.env[`GAFER_DEMO_USUARIO_${rol}`]?.trim() || porDefecto;
  const db = createDatabasePool();
  try {
    const admin = await api.iniciarSesion(usuario('ADMIN', 'admin'), leerClave('GAFER_DEMO_CLAVE_ADMIN'), 'web');
    const supervisor = await api.iniciarSesion(usuario('SUPERVISOR', 'supervisor'), leerClave('GAFER_DEMO_CLAVE_SUPERVISOR'), 'web');
    const tecnicos = {
      tecnico1: await api.iniciarSesion(usuario('TECNICO1', 'tecnico1'), leerClave('GAFER_DEMO_CLAVE_TECNICO1'), 'mobile'),
      tecnico2: await api.iniciarSesion(usuario('TECNICO2', 'tecnico2'), leerClave('GAFER_DEMO_CLAVE_TECNICO2'), 'mobile'),
      tecnico3: await api.iniciarSesion(usuario('TECNICO3', 'tecnico3'), leerClave('GAFER_DEMO_CLAVE_TECNICO3'), 'mobile'),
    };
    const { servicios, insumos } = await cargarCatalogo(db);
    if (servicios.length === 0) throw new Error('No hay servicios del seed: corre primero pnpm db:seed:demo.');
    const catalogoTexto = async (id: string) => {
      try {
        return ((await api.get(`/mantenimiento/catalogos-texto/${id}`, supervisor)).body.items as string[]) ?? [];
      } catch {
        return [];
      }
    };
    const ctx: Contexto = {
      api,
      db,
      hoy: fechaHoyLima(),
      admin,
      supervisor,
      tecnicos,
      servicios,
      insumos,
      catalogo: { observaciones: await catalogoTexto('observaciones'), recomendaciones: await catalogoTexto('recomendaciones') },
      conteo: {},
      avisos: [],
    };

    log('1/9 Configuración: firma del Director Técnico');
    await configurarDirector(ctx);
    log('2/9 Anexos de insumos (ficha técnica, MSDS, resolución)');
    await anexosDeInsumos(ctx);
    log('3/9 Inventario: entradas por lote y umbrales');
    await inventarioInicial(ctx);
    log('4/9 Planos del Mapa Murino');
    const planos = await prepararPlanos(ctx);

    log('5/9 Visitas pasadas e inspecciones (sincronización real, evidencias y cierre)');
    type Tarea = { dias: number; correr: (ej: Ejecutada[]) => Promise<void> };
    const tareas: Tarea[] = [];
    for (const plan of PROYECTOS_DRT) {
      plan.dias.forEach((dias, v) => tareas.push({ dias, correr: (ej) => ejecutarDrt(ctx, plan, planos.get(plan.ref)!, v, ej) }));
    }
    let indice = 0;
    for (const plan of SERVICIOS_CAMPO) {
      for (const dias of plan.dias) {
        const i = indice++;
        tareas.push({ dias, correr: (ej) => ejecutarCampo(ctx, plan, dias, i, ej) });
      }
    }
    tareas.sort((a, b) => b.dias - a.dias);
    const ejecutadas: Ejecutada[] = [];
    for (const [n, tarea] of tareas.entries()) {
      await tarea.correr(ejecutadas);
      if ((n + 1) % 10 === 0) log(`  ${n + 1}/${tareas.length} inspecciones`);
    }
    await imagenDePlano(ctx, planos);

    log('6/9 Programación futura y visitas canceladas');
    await programacionFutura(ctx);

    log('7/9 Fechas retroactivas de inspecciones y documentos');
    await ajustarFechas(ctx, ejecutadas);

    log('8/9 Revisión de documentos (observar, aprobar con PDF, enviar, reabrir), reportes de roedores y certificados');
    await flujoDocumentos(ctx, ejecutadas);
    await reportesRoedores(ctx);
    await certificados(ctx);
    await ajustarFechas(ctx, ejecutadas);
    await ajustarTransiciones(ctx, ejecutadas);

    log('9/9 Verificación por la API');
    const verificacion = await verificar(ctx);

    console.log('\nCreado en esta corrida:');
    for (const [k, n] of Object.entries(ctx.conteo).sort()) console.log(`  ${k.padEnd(52)}${n}`);
    console.log('\nAuras esperadas al final (estación 1..8 de cada plano, por rotación):');
    for (const plan of PROYECTOS_DRT) {
      const auras = (planos.get(plan.ref) ?? []).map((_, p) =>
        Array.from({ length: 8 }, (_, n) => auraEsperada(plan.dias.map((__, v) => estadoEstacion(n + 1, v, plan.rotacion + p)))).join(','),
      );
      console.log(`  ${plan.cliente}/${plan.proyecto}: ${auras.join(' | ')}`);
    }
    console.log('\nLeyenda GAFER esperada (tipos de dispositivo y estados en todas las visitas de los planos DRT):');
    const tipos = new Map<string, number>();
    const estadosVisita = new Map<string, number>();
    for (const plan of PROYECTOS_DRT) {
      (planos.get(plan.ref) ?? []).forEach((_, p) => {
        for (let n = 1; n <= 8; n++) {
          const tipo = tipoDispositivoEstacion(n, plan.rotacion + p);
          tipos.set(tipo, (tipos.get(tipo) ?? 0) + 1);
          plan.dias.forEach((__, v) => {
            const estado = estadoEstacion(n, v, plan.rotacion + p);
            const inspeccion = v === 0 ? null : { huboConsumo: estado === 'CON_CONSUMO', estadoEstacion: estado, estadoFisico: estadoFisicoEstacion(n, v, plan.rotacion + p) };
            const visita = estadoVisitaDe(inspeccion);
            estadosVisita.set(visita, (estadosVisita.get(visita) ?? 0) + 1);
          });
        }
      });
    }
    console.log(`  estaciones por tipo: ${[...tipos].map(([k, n]) => `${k}=${n}`).join(', ')}`);
    console.log(`  estados en visitas: ${[...estadosVisita].map(([k, n]) => `${k}=${n}`).join(', ')}`);
    console.log('\nVerificación:');
    for (const l of verificacion) console.log(l);
    if (ctx.avisos.length) {
      console.log('\nAvisos:');
      for (const a of ctx.avisos) console.log(`  - ${a}`);
    }
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error: Error) => {
      console.error(`[GAFER-SEED-OP] ${error instanceof ErrorApi ? error.message : (error.stack ?? error.message)}`);
      process.exit(1);
    });
}
