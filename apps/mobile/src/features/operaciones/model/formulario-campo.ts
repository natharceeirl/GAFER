/**
 * GAFER Mobile — Modelo y Lógica de Negocio del Formulario de Campo por Bloques (§4, §8.2, §8.3)
 * Reutiliza las reglas contractuales probadas en el prototipo web.
 */

import {
  FechaSchema,
  type CerrarInspeccion,
  type ConsumoInsumo,
  type FotoEvidenciaDrt,
  type HallazgoZona,
  type LoteDisponibleAgenda,
  type ValorCampoPersonalizado,
  type PersonalCierre,
  type TipoDocumento,
  type TipoServicio,
  type UltimaVisitaServicio,
} from '@gafer/contracts';
import { esFirmaDataUriValida } from './firma-svg';
import { claveLote, loteSugerido } from './lotes-inventario';
import { numeroOVacio, textoConPuntoDecimal } from './numeros';
import { erroresCamposPersonalizados } from './campos-personalizados';
import type { DrtLocal } from './drt-visita';
import { detalleServicioVacio, errorDetalleCierre, validarDetalleCampos, type DetalleServicio } from './detalle-servicio';
import {
  esCargoSupervisor,
  esDniValido,
  integrantesDe,
  problemaDePersonal,
  type IntegrantePersonal,
} from './personal-firmas';

export type EstadoFormulario = 'BORRADOR' | 'ENVIADO_A_REVISION' | 'CERRADO';

export type EstadoPaso = 'completo' | 'faltan' | 'sinRevisar';
export type EstadoAvancePaso = 'completo' | 'prellenado' | 'pendiente' | 'opcional';

export interface ResumenPaso {
  numero: number;
  titulo: string;
  estado: EstadoPaso;
  faltan: number;
  texto: string;
}

/** Un paso sin revisar y sin faltantes ya tiene los datos necesarios para continuar. */
export function estadoAvancePaso({ titulo, estado, faltan }: ResumenPaso): EstadoAvancePaso {
  if (faltan > 0 || estado === 'faltan') return 'pendiente';
  // Ambos formularios usan este título y sus resúmenes no incluyen la clave del paso.
  if (titulo === 'Fotos de evidencia') return 'opcional';
  return estado === 'completo' ? 'completo' : 'prellenado';
}

/** Otro lote del mismo insumo usado en la visita: el inventario descuenta cada lote por separado. */
export interface LoteAdicionalInsumo {
  lote: string;
  vencimiento: string;
  cantidad: string;
  unidad: string;
  /** El técnico corrigió la cantidad: ya no sigue a las estaciones. */
  cantidadManual?: boolean;
}

export interface InsumoAplicado {
  insumoId: string;
  nombreComercial?: string;
  principioActivo?: string;
  dosisReferencial?: string;
  dosisReal?: string;
  /** Registro sanitario DIGESA y concentración del catálogo (solo se muestran). */
  registroDigesa?: string;
  concentracion?: string;
  /** Vacía: el inventario no tiene lotes con stock. Ausente: el inventario no se descargó. */
  lotesDisponibles?: LoteDisponibleAgenda[];
  /** Cuándo recibió el teléfono esos lotes (ISO); ausente en borradores anteriores. */
  lotesActualizadosEn?: string;
  aplicado: boolean;
  lote: string;
  vencimiento: string;
  cantidad: string;
  unidad: string;
  /** `true` cuando la unidad proviene del catálogo del insumo y no debe cambiarse a mano. */
  unidadFija?: boolean;
  zonas: string;
  /** DRT: los demás lotes del cebo usados en las estaciones (la línea principal lleva uno). */
  lotesAdicionales?: LoteAdicionalInsumo[];
}

export type FotoCampo = FotoEvidenciaDrt;

export interface EventoFormulario {
  usuario: string;
  fechaHora: string;
  accion: 'Guardado parcial' | 'Cierre de inspección' | 'Enviado a revisión';
}

export interface FormularioCampo {
  id: string;
  clienteId?: string;
  clienteCodigo?: string;
  clienteRazon: string;
  proyectoId?: string;
  proyectoNombre: string;
  /** Dirección real de la sede. Ausente en borradores anteriores: se usa el nombre de la sede. */
  sedeDireccion?: string;
  servicioId: string;
  servicioEtiqueta: string;
  tipoServicio: TipoServicio;
  requiereCertificado: boolean;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  /** Áreas atendidas en la visita (cabecera del acta). */
  areas?: string;
  prellenadoDesdeFecha?: string;
  /** Nombres del personal que intervino (se mantiene en sintonía con `personalDetalle`). */
  personal: string[];
  /** Personal con cargo y DNI. Ausente en borradores anteriores: ver `integrantesDe`. */
  personalDetalle?: IntegrantePersonal[];
  equipos: string[]; // IDs de equipos utilizados
  /** Catálogo de equipos autorizados del servicio (permite mostrar equipos fuera de la semilla). */
  equiposCatalogo?: EquipoCatalogoItem[];
  insumos: InsumoAplicado[]; // Insumos autorizados con dosis y datos aplicados
  /**
   * D2b: la visita se cierra sin aplicar productos (monitoreo sin consumo, DSS/DSF sin producto). Cumple el bloque de
   * insumos sin inventar cantidades. Ausente en borradores anteriores.
   */
  sinAplicacion?: boolean;
  metodos: string[]; // Métodos de aplicación seleccionados
  /** Detalle propio de DSS, DSF, LRA y LTG. Ausente en otros servicios y en borradores anteriores. */
  detalleServicio?: DetalleServicio;
  temperatura: string;
  humedad: string;
  viento: string;
  estadoGeneral: string;
  nivelInfestacion: string;
  /** §4.12 — tipo de infestación (catálogo). Ausente en borradores anteriores. */
  tipoInfestacion?: string;
  hallazgos: string[];
  /** §4.12 — zona o área de cada hallazgo marcado. Ausente en borradores anteriores. */
  hallazgosZona?: HallazgoZona[];
  /** §4.5 — campos que agregó el Administrador, con su definición congelada y el valor. */
  camposPersonalizados?: ValorCampoPersonalizado[];
  hallazgosDetalle: string;
  acciones: string[];
  observaciones: string[];
  observacionesLibre: string;
  recomendaciones: string[];
  /** Observaciones que el cliente pide dejar en el acta (Conformidad). */
  observacionesCliente?: string;
  fotos: FotoCampo[];
  firma: string | null;
  /** Fecha y hora ISO en que firmó el cliente. */
  firmaClienteEn?: string;
  firmanteNombre: string;
  firmanteCargo: string;
  responsableNoDisponible: boolean;
  /** Firma (data URL PNG) del técnico responsable. Obligatoria al cerrar. */
  firmaTecnico?: string | null;
  /** Firma (data URL PNG) del supervisor de campo. Opcional; solo se pide si hay un integrante con cargo Supervisor. */
  firmaSupervisor?: string | null;
  /** ¿Se entregó el certificado al cliente? Obligatorio (Sí/No) cuando el servicio emite certificado; `undefined` = sin responder. */
  certificadoEntregado?: boolean;
  /**
   * Número y fechas del certificado: el número lo asigna el servidor (requisito 19), la app ya no los pide. Se conservan
   * para leer borradores anteriores.
   */
  certificadoNumero?: string;
  certificadoEmision?: string;
  certificadoVencimiento?: string;
  estado: EstadoFormulario;
  guardados: EventoFormulario[];
  /** Datos de la visita DRT que solo viven en el teléfono (cebo de la visita, cebo propio, totales corregidos). No se envía al cierre. */
  drtLocal?: DrtLocal;
}

/*
 * Métodos de aplicación, estado general y nivel de infestación vienen de catálogos editables en Mantenimiento (§13):
 * ver `opcionesCatalogoCampo`. Sin descarga se usan los valores iniciales de `CATALOGOS_TEXTO_DEFECTO`.
 */
export const UNIDADES = ['g', 'kg', 'ml', 'L', 'unidad', 'sobre', 'bloque'];

export type BloqueCierre =
  | 'personal'
  | 'equipos'
  | 'insumos'
  | 'metodos'
  | 'detalle'
  | 'condiciones'
  | 'diagnostico'
  | 'conformidad';

export const NOMBRE_BLOQUE: Record<BloqueCierre, string> = {
  personal: 'Personal que intervino',
  equipos: 'Herramientas y equipos',
  insumos: 'Insumos aplicados',
  metodos: 'Método de aplicación',
  detalle: 'Detalle del servicio',
  condiciones: 'Condiciones ambientales',
  diagnostico: 'Diagnóstico y hallazgos',
  conformidad: 'Conformidad del cliente',
};

export interface InsumoCatalogoItem {
  id: string;
  nombreComercial: string;
  principioActivo?: string;
  dosisReferencial?: string;
  unidadMedida?: string;
}

export interface EquipoCatalogoItem {
  id: string;
  nombre: string;
  codigoInterno: string;
  tipo?: string;
}

export interface CatalogoCampoOpciones {
  hallazgos: string[];
  acciones: string[];
  observaciones: string[];
  recomendaciones: string[];
  /** Catálogos del formulario editables en Mantenimiento (§4, §13). */
  metodos: string[];
  estadosGenerales: string[];
  nivelesInfestacion: string[];
  tiposInfestacion: string[];
  causasMalasCondiciones: string[];
}

/** Textos de respaldo (sin descarga) de los catálogos que la app ya traía escritos. */
export const CATALOGOS_CAMPO_DEFECTO: Pick<CatalogoCampoOpciones, 'hallazgos' | 'acciones' | 'observaciones' | 'recomendaciones'> = {
  hallazgos: [
    'Actividad de roedores en área perimetral',
    'Presencia de insectos rastreros en trastienda',
    'Excretas frescas en zócalos',
    'Fisuras o hendiduras en paredes',
    'Residuos orgánicos acumulados',
    'Sin incidencias / Inspección conforme',
  ],
  acciones: [
    'Sellado preventivo de accesos',
    'Reubicación de puntos de control',
    'Refuerzo de cebado perimetral',
    'Aplicación focalizada de gel',
    'Desinfección profunda de superficies',
  ],
  observaciones: [
    'Acceso normal a todas las zonas asignadas',
    'Humedad moderada en el área de lavado',
    'Ventilación adecuada durante la aplicación',
  ],
  recomendaciones: [
    'Mantener despejada la franja de 30 cm de los zócalos',
    'Evitar almacenamiento directo en el suelo',
    'Reparar cierres automáticos de puertas',
    'Realizar limpieza previa a la próxima visita programada',
  ],
};

/** Hallazgo ofrecido en Diagnóstico con los servicios donde tiene sentido (`undefined` = todos). */
export interface HallazgoCatalogo {
  texto: string;
  servicios?: readonly TipoServicio[];
}

export const HALLAZGOS_CATALOGO: readonly HallazgoCatalogo[] = [
  { texto: 'Actividad de roedores en área perimetral', servicios: ['DRT'] },
  { texto: 'Presencia de insectos rastreros en trastienda', servicios: ['DSS'] },
  { texto: 'Excretas frescas en zócalos', servicios: ['DRT', 'DSS'] },
  { texto: 'Fisuras o hendiduras en paredes' },
  { texto: 'Residuos orgánicos acumulados' },
  { texto: 'Sin incidencias / Inspección conforme' },
];

/** Hallazgos que se ofrecen para un tipo de servicio; los ya marcados se conservan para poder quitarlos. */
export function hallazgosParaServicio(tipo: TipoServicio, marcados: readonly string[] = []): string[] {
  const ofrecidos = HALLAZGOS_CATALOGO.filter((h) => !h.servicios || h.servicios.includes(tipo)).map((h) => h.texto);
  const extras = HALLAZGOS_CATALOGO.map((h) => h.texto).filter((t) => marcados.includes(t) && !ofrecidos.includes(t));
  return [...ofrecidos, ...extras];
}

export const INSUMOS_CATALOGO_SEMILLA: InsumoCatalogoItem[] = [
  {
    id: 'i1111111-0001-4000-8000-000000000001',
    nombreComercial: 'DemoCiper 25 EC',
    principioActivo: 'Cipermetrina',
    dosisReferencial: '10 ml por litro de agua',
    unidadMedida: 'L',
  },
  {
    id: 'i1111111-0002-4000-8000-000000000002',
    nombreComercial: 'DemoRaticida Bloque B',
    principioActivo: 'Brodifacoum',
    dosisReferencial: '1 bloque (20 g) por estación',
    unidadMedida: 'BLOQUE',
  },
  {
    id: 'i1111111-0003-4000-8000-000000000003',
    nombreComercial: 'DemoRaticida Bloque M',
    principioActivo: 'Bromadiolona',
    dosisReferencial: '1 bloque (20 g) por estación',
    unidadMedida: 'BLOQUE',
  },
  {
    id: 'i1111111-0004-4000-8000-000000000004',
    nombreComercial: 'DemoDelta PM 5',
    principioActivo: 'Deltametrina',
    dosisReferencial: '2 g por litro de agua',
    unidadMedida: 'KG',
  },
  {
    id: 'i1111111-0005-4000-8000-000000000005',
    nombreComercial: 'DemoGel Cucaracha',
    principioActivo: 'Imidacloprid',
    dosisReferencial: '1 g por punto de aplicación',
    unidadMedida: 'G',
  },
  {
    id: 'i1111111-0006-4000-8000-000000000006',
    nombreComercial: 'DemoCloro 5',
    principioActivo: 'Hipoclorito de sodio',
    dosisReferencial: '5 ml por litro de agua',
    unidadMedida: 'L',
  },
  {
    id: 'i1111111-0007-4000-8000-000000000007',
    nombreComercial: 'DemoQuat 10',
    principioActivo: 'Cloruro de didecildimetilamonio',
    dosisReferencial: '5 ml por litro de agua',
    unidadMedida: 'L',
  },
];

export const EQUIPOS_CATALOGO_SEMILLA: EquipoCatalogoItem[] = [
  {
    id: 'e1111111-0001-4000-8000-000000000001',
    codigoInterno: 'EQ-DEMO-001',
    nombre: 'Motomochila fumigadora 20 L',
    tipo: 'FUMIGACION',
  },
  {
    id: 'e1111111-0002-4000-8000-000000000002',
    codigoInterno: 'EQ-DEMO-002',
    nombre: 'Nebulizador ULV portátil',
    tipo: 'NEBULIZACION',
  },
  {
    id: 'e1111111-0003-4000-8000-000000000003',
    codigoInterno: 'EQ-DEMO-003',
    nombre: 'Aspersora manual 10 L',
    tipo: 'ASPERSION',
  },
  {
    id: 'e1111111-0004-4000-8000-000000000004',
    codigoInterno: 'EQ-DEMO-004',
    nombre: 'Aspersora manual 20 L',
    tipo: 'ASPERSION',
  },
  {
    id: 'e1111111-0008-4000-8000-000000000008',
    codigoInterno: 'EQ-DEMO-008',
    nombre: 'Termohigrómetro digital',
    tipo: 'MEDICION',
  },
  {
    id: 'e1111111-0010-4000-8000-000000000010',
    codigoInterno: 'EQ-DEMO-010',
    nombre: 'Kit de protección personal (EPP completo)',
    tipo: 'PROTECCION',
  },
];

export interface InsumoServicioConfig {
  insumoId: string;
  nombreComercial?: string;
  principioActivo?: string;
  dosisReferencial?: string;
  registroDigesa?: string;
  concentracion?: string;
  unidadMedida?: string;
  lotesDisponibles?: LoteDisponibleAgenda[];
}

export interface ConfigServicioBorrador {
  /** Motivo del supervisor que acompaña al borrador reabierto para corrección. */
  observacionSupervisor?: string;
  /** Proyecto (sede) del servidor: permite reabrir el borrador con su Mapa Murino sin tener la visita ni la sede a mano. */
  proyectoId?: string;
  /** Dirección real de la sede, para la cabecera del acta. */
  sedeDireccion?: string;
  tipoServicio?: TipoServicio;
  requiereCertificado?: boolean;
  insumosAutorizados?: Array<string | InsumoServicioConfig>;
  dosisReferencial?: Record<string, string>;
  equiposAutorizados?: Array<string | EquipoCatalogoItem>;
  /** Contacto por defecto de la sede (respaldo del cliente) para la primera visita. */
  contactoSede?: { nombre: string; cargo: string } | null;
  ultimaVisita?: UltimaVisitaServicio | null;
  /** Superficie a tratar del contrato (§7.3), en m²: precarga «Área tratada (m²)» del acta DRT. */
  areaTratarM2?: number | null;
}

export interface CrearFormularioCampoArgs {
  cliente: { id?: string; codigo?: string; razonSocial: string };
  sede: { id?: string; nombre: string; direccion?: string };
  servicio: ConfigServicioBorrador & {
    id: string;
    tipo: string;
  };
  fecha?: string;
  horaInicio?: string;
  horaFin?: string;
  tecnicoId?: string;
  tecnicoNombre?: string;
  /** Cargo y DNI con los que se prellena al técnico que inicia el servicio (sesión o lo recordado en el teléfono). */
  personalPorDefecto?: { cargo?: string; dni?: string };
}

function vacio(v: string | null | undefined): boolean {
  return !v || v.trim() === '';
}

function esFechaIsoValida(v: string | null | undefined): boolean {
  if (vacio(v)) return false;
  return FechaSchema.safeParse(v!.trim()).success;
}

function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

/**
 * Clasifica el tipo de servicio de forma determinista.
 * Si se pasa `tipoServicio` explícito se respeta directamente.
 * En servicios combinados (p. ej. "DESINSECTACION Y DESRATIZACION"), DRT tiene prioridad
 * para habilitar la planilla de estaciones/cebaderos y generar Reporte de Inspección (§2).
 */
export function clasificarTipoServicio(
  tipo?: string,
  tipoServicioExplicito?: TipoServicio,
): TipoServicio {
  if (tipoServicioExplicito) {
    return tipoServicioExplicito;
  }

  const tipoUpper = normalizarTexto(tipo || '');
  if (
    tipoUpper.includes('DRT') ||
    tipoUpper.includes('DESRATIZACION') ||
    tipoUpper.includes('ROEDOR') ||
    tipoUpper.includes('MURINO')
  ) {
    return 'DRT';
  }
  if (tipoUpper.includes('DSF') || tipoUpper.includes('DESINFECCION')) {
    return 'DSF';
  }
  if (tipoUpper.includes('DSS') || tipoUpper.includes('DESINSECTACION')) {
    return 'DSS';
  }
  if (tipoUpper.includes('LRA')) {
    return 'LRA';
  }
  if (tipoUpper.includes('LTG')) {
    return 'LTG';
  }
  if (tipoUpper.includes('LTS')) {
    return 'LTS';
  }
  if (tipoUpper.includes('LAM')) {
    return 'LAM';
  }
  return 'DRT';
}

function numeroEntre(v: string, min: number, max: number): boolean {
  const n = numeroOVacio(v);
  return n !== undefined && n >= min && n <= max;
}

function cantidadPositiva(v: string): boolean {
  return (numeroOVacio(v) ?? 0) > 0;
}

/** Qué le falta a un lote adicional para descontarlo; undefined si está completo. */
function faltaEnLoteAdicional(l: LoteAdicionalInsumo): string | undefined {
  if (vacio(l.lote)) return 'Falta el número de lote: complételo en la estación.';
  if (!cantidadPositiva(l.cantidad)) return 'Ingrese una cantidad mayor a 0.';
  if (!esFechaIsoValida(l.vencimiento)) return 'Falta el vencimiento del lote: complételo en la estación.';
  return undefined;
}

function hoyFechaIso(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function ahoraHoraIso(): string {
  const d = new Date();
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function hidratarDispositivosPrevios(raw: unknown, prefijo: string) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const d = item as Record<string, unknown>;
    const codigo = typeof d.codigo === 'string' ? d.codigo.trim() : '';
    const ubicacion = typeof d.ubicacion === 'string' ? d.ubicacion.trim() : '';
    const estado = typeof d.estado === 'string' ? d.estado.trim() : '';
    if (!codigo && !ubicacion && !estado) return [];
    return [{
      id: `${prefijo}-${Date.now().toString(36)}-${idx}`,
      codigo,
      ubicacion,
      estado,
      capturas: undefined,
    }];
  });
}

function hidratarDetalleDesdeUltimaVisita(
  tipoServicio: TipoServicio,
  raw: Record<string, unknown> | undefined,
): DetalleServicio | undefined {
  const base = detalleServicioVacio(tipoServicio);
  if (!base || !raw || raw.tipo !== tipoServicio) return base;
  const textos = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : [];
  switch (base.tipo) {
    case 'DSS':
      return {
        ...base,
        insectosObjetivo: textos(raw.insectosObjetivo),
        insectoOtro: typeof raw.insectoOtro === 'string' ? raw.insectoOtro.trim() : '',
        trampasLuz: hidratarDispositivosPrevios(raw.trampasLuz, 'tl-prev'),
        estacionesInsectos: hidratarDispositivosPrevios(raw.estacionesInsectos, 'ei-prev'),
      };
    case 'DSF':
      return {
        ...base,
        objetivos: textos(raw.objetivos),
        objetivoOtro: typeof raw.objetivoOtro === 'string' ? raw.objetivoOtro.trim() : '',
      };
    case 'LRA':
      return {
        ...base,
        tipoReservorio: typeof raw.tipoReservorio === 'string' ? raw.tipoReservorio.trim() : '',
        ubicacion: typeof raw.ubicacion === 'string' ? raw.ubicacion.trim() : '',
        piso: typeof raw.piso === 'string' ? raw.piso.trim() : '',
        ...(typeof raw.capacidadM3 === 'number' && Number.isFinite(raw.capacidadM3) ? { capacidadM3: raw.capacidadM3 } : {}),
        epp: textos(raw.epp),
        herramientas: textos(raw.herramientas),
      };
    case 'LTG':
      return {
        ...base,
        ...(typeof raw.capacidadL === 'number' && Number.isFinite(raw.capacidadL) ? { capacidadL: raw.capacidadL } : {}),
        epp: textos(raw.epp),
        herramientas: textos(raw.herramientas),
      };
  }
}

/**
 * Pre-carga el formulario de campo por bloques (§4, §8.2) con:
 * - Identificación (Cliente, Sede, Servicio)
 * - Insumos químicos autorizados con dosis referencial
 * - Equipos autorizados asignados
 * - Técnico que inicia la labor
 */
export function crearFormularioCampo({
  cliente,
  sede,
  servicio,
  fecha,
  horaInicio,
  horaFin,
  tecnicoId,
  tecnicoNombre,
  personalPorDefecto,
}: CrearFormularioCampoArgs): FormularioCampo {
  const fechaEfectiva = fecha || hoyFechaIso();
  const horaInicioEfectiva = horaInicio || ahoraHoraIso();
  const horaFinEfectiva = horaFin || '';

  // Determinar TipoServicio respetando tipoServicio explícito o infiriendo con prioridad DRT
  const tipoServicio: TipoServicio = clasificarTipoServicio(servicio.tipo, servicio.tipoServicio);

  // Resolver insumos autorizados precargados con dosis referencial
  const insumosConfig = servicio.insumosAutorizados || [];
  const insumosAplicados: InsumoAplicado[] = [];

  // Solo se listan los insumos que el servicio tiene autorizados. La dosis real no se copia de la referencia ni se
  // inventa la cantidad: el técnico declara cuánto aplicó. El lote se propone del inventario (el que vence primero) o, sin
  // inventario descargado, el de la última visita (D2a-2).
  const lotesPrevios = new Map((servicio.ultimaVisita?.insumos ?? []).map((i) => [i.insumoId, i]));
  for (const item of insumosConfig) {
    const insumoId = typeof item === 'string' ? item : item.insumoId;
    const catalogoItem = INSUMOS_CATALOGO_SEMILLA.find((i) => i.id === insumoId);
    const nombreComercial =
      typeof item === 'object' && item.nombreComercial
        ? item.nombreComercial
        : catalogoItem?.nombreComercial || `Insumo ${insumoId.slice(0, 8)}`;
    const principioActivo =
      typeof item === 'object' && item.principioActivo
        ? item.principioActivo
        : catalogoItem?.principioActivo || '';
    const dosisRef =
      (servicio.dosisReferencial && servicio.dosisReferencial[insumoId]) ||
      (typeof item === 'object' && item.dosisReferencial) ||
      catalogoItem?.dosisReferencial ||
      undefined;

    const registroDigesa = typeof item === 'object' ? item.registroDigesa?.trim() : undefined;
    const concentracion = typeof item === 'object' ? item.concentracion?.trim() : undefined;
    const lotesDisponibles = typeof item === 'object' ? item.lotesDisponibles : undefined;
    const unidadConfigurada = typeof item === 'object' ? item.unidadMedida : undefined;
    // En DRT el lote del raticida sale del cebo de la visita y se propaga al insumo: aquí no se adelanta.
    const lote = tipoServicio === 'DRT' ? undefined : loteSugerido(lotesDisponibles, lotesPrevios.get(insumoId), fechaEfectiva);
    insumosAplicados.push({
      insumoId,
      nombreComercial,
      principioActivo,
      dosisReferencial: dosisRef,
      ...(registroDigesa ? { registroDigesa } : {}),
      ...(concentracion ? { concentracion } : {}),
      // Una lista vacía (sin stock) se conserva: no es lo mismo que no haber descargado el inventario.
      ...(lotesDisponibles ? { lotesDisponibles } : {}),
      dosisReal: '',
      aplicado: false,
      lote: lote?.lote ?? '',
      vencimiento: lote?.vencimiento ?? '',
      cantidad: '',
      unidad: (catalogoItem?.unidadMedida || unidadConfigurada)?.toLowerCase() || '',
      unidadFija: Boolean(catalogoItem?.unidadMedida || unidadConfigurada),
      zonas: '',
    });
  }

  // Resolver equipos autorizados (conservando metadatos de equipos fuera de la semilla)
  const equiposConfig = servicio.equiposAutorizados || [];
  const equiposIds: string[] = [];
  const equiposCatalogo: EquipoCatalogoItem[] = [];
  if (equiposConfig.length > 0) {
    for (const eq of equiposConfig) {
      if (typeof eq === 'string') {
        equiposIds.push(eq);
        const enSemilla = EQUIPOS_CATALOGO_SEMILLA.find((s) => s.id === eq);
        if (enSemilla) {
          equiposCatalogo.push(enSemilla);
        } else {
          equiposCatalogo.push({
            id: eq,
            codigoInterno: eq.slice(0, 8).toUpperCase(),
            nombre: `Equipo autorizado (${eq.slice(0, 8)})`,
            tipo: 'AUTORIZADO',
          });
        }
      } else {
        equiposIds.push(eq.id);
        equiposCatalogo.push(eq);
      }
    }
  }
  // Sin equipos autorizados la lista queda vacía: no se asigna ninguno por defecto.

  const { ultimaVisita } = servicio;
  const areas = ultimaVisita?.areas?.trim();
  const metodosPrevios = [...new Set((ultimaVisita?.metodos ?? []).map((metodo) => metodo.trim()).filter(Boolean))];
  const equiposPrevios = new Set(ultimaVisita?.equipos);
  const equiposSugeridos = equiposIds.filter((id) => equiposPrevios.has(id));

  const personalInicial: string[] = [];
  if (tecnicoNombre || tecnicoId) {
    personalInicial.push(tecnicoNombre || tecnicoId || 'Técnico Operador');
  }

  const detalleInicial = hidratarDetalleDesdeUltimaVisita(tipoServicio, ultimaVisita?.detalleServicio);
  const diagnostico = ultimaVisita?.diagnostico;
  const contacto = ultimaVisita?.contacto ?? servicio.contactoSede ?? undefined;

  // D2a-8: con un solo insumo autorizado viene marcado «Aplicado» (en DRT lo decide el cebo de la visita).
  const insumosIniciales = tipoServicio !== 'DRT' && insumosAplicados.length === 1
    ? completarZonasInsumos(insumosAplicados.map((i) => ({ ...i, aplicado: true })), areas)
    : insumosAplicados;

  return {
    id: `${cliente.id || 'cli'}__${sede.id || 'sede'}__${servicio.id}__${fechaEfectiva}`,
    clienteId: cliente.id,
    clienteCodigo: cliente.codigo,
    clienteRazon: cliente.razonSocial,
    proyectoId: sede.id,
    proyectoNombre: sede.nombre,
    ...(sede.direccion?.trim() ? { sedeDireccion: sede.direccion.trim() } : {}),
    servicioId: servicio.id,
    servicioEtiqueta: servicio.tipo,
    tipoServicio,
    requiereCertificado: Boolean(servicio.requiereCertificado),
    fecha: fechaEfectiva,
    horaInicio: horaInicioEfectiva,
    horaFin: horaFinEfectiva,
    ...(areas ? { areas } : {}),
    ...(ultimaVisita ? { prellenadoDesdeFecha: ultimaVisita.fecha } : {}),
    personal: personalInicial,
    personalDetalle: personalInicial.map((nombre) => ({
      nombre,
      cargo: personalPorDefecto?.cargo ?? '',
      dni: personalPorDefecto?.dni ?? '',
    })),
    equipos: equiposSugeridos.length ? equiposSugeridos : equiposIds,
    equiposCatalogo: equiposCatalogo.length > 0 ? equiposCatalogo : undefined,
    insumos: insumosIniciales,
    metodos: metodosPrevios.length ? metodosPrevios : [metodoPorDefectoParaServicio(tipoServicio)],
    ...(detalleInicial ? { detalleServicio: detalleInicial } : {}),
    temperatura: '',
    humedad: '',
    viento: '',
    // §8.2: diagnóstico, acciones, observaciones y recomendaciones casi no cambian entre visitas; todo es editable.
    // El nivel de infestación sí cambia: no se copia.
    estadoGeneral: diagnostico?.estadoGeneral ?? '',
    nivelInfestacion: '',
    ...(diagnostico?.tipoInfestacion ? { tipoInfestacion: diagnostico.tipoInfestacion } : {}),
    hallazgos: [...(diagnostico?.hallazgos ?? [])],
    hallazgosDetalle: diagnostico?.hallazgosDetalle ?? '',
    acciones: [...(diagnostico?.acciones ?? [])],
    observaciones: [...(diagnostico?.observaciones ?? [])],
    observacionesLibre: diagnostico?.observacionesLibre ?? '',
    recomendaciones: [...(diagnostico?.recomendaciones ?? [])],
    observacionesCliente: '',
    fotos: [],
    firma: null,
    // El contacto del cliente se propone; la firma siempre se vuelve a pedir.
    firmanteNombre: contacto?.nombre ?? '',
    firmanteCargo: contacto?.cargo ?? '',
    responsableNoDisponible: false,
    estado: 'BORRADOR',
    guardados: [],
  };
}

/** Las zonas tratadas de cada insumo aplicado sin zonas son las áreas atendidas (D2a-8). Lo escrito no se toca. */
export function completarZonasInsumos(insumos: InsumoAplicado[], areas: string | undefined): InsumoAplicado[] {
  const zonas = areas?.trim();
  if (!zonas) return insumos;
  return insumos.map((i) => (i.aplicado && vacio(i.zonas) ? { ...i, zonas } : i));
}

/** D2b: «Sin aplicación en esta visita». Al marcarla se desmarcan los insumos (sus datos quedan por si se corrige). */
export function marcarSinAplicacion<F extends Pick<FormularioCampo, 'insumos' | 'sinAplicacion'>>(f: F, sinAplicacion: boolean): F {
  return {
    ...f,
    sinAplicacion,
    insumos: sinAplicacion ? f.insumos.map((i) => (i.aplicado ? { ...i, aplicado: false } : i)) : f.insumos,
  };
}

/** Cambia las áreas atendidas: las zonas de insumos que repetían las áreas anteriores (o vacías) las siguen. */
export function cambiarAreasAtendidas<F extends Pick<FormularioCampo, 'areas' | 'insumos'>>(f: F, areas: string): F {
  const anteriores = f.areas?.trim() ?? '';
  const insumos = f.insumos.map((i) =>
    i.aplicado && anteriores && i.zonas.trim() === anteriores ? { ...i, zonas: '' } : i,
  );
  return { ...f, areas, insumos: completarZonasInsumos(insumos, areas) };
}

/** Aviso en el bloque de equipos cuando el servicio no tiene ninguno autorizado en el servidor. */
export const MENSAJE_SIN_EQUIPOS_AUTORIZADOS = 'Este servicio no tiene equipos autorizados. Avise a su supervisor.';

/**
 * El servicio no trae equipos autorizados (y no hay ninguno marcado): no hay qué elegir, así que no se exige uno para
 * cerrar. Solo se ofrecen los equipos autorizados del servicio, nunca los de ejemplo.
 */
export function sinEquiposAutorizados(f: Pick<FormularioCampo, 'equipos' | 'equiposCatalogo'>): boolean {
  return (f.equiposCatalogo?.length ?? 0) === 0 && f.equipos.length === 0;
}

/** Aviso en el bloque de insumos cuando el servicio no tiene insumos químicos asignados. */
export const MENSAJE_SIN_INSUMOS_AUTORIZADOS = 'Este servicio no tiene insumos químicos asignados.';

/** El servicio no trae insumos químicos asignados: se permite cerrar sin exigir un insumo aplicado. */
export function sinInsumosAutorizados(f: Pick<FormularioCampo, 'insumos'>): boolean {
  return f.insumos.length === 0;
}

/** Método inicial coherente para la primera visita de cada tipo de servicio. */
export function metodoPorDefectoParaServicio(tipo: TipoServicio): string {
  switch (tipo) {
    case 'DRT':
      return 'Cebado';
    case 'LRA':
    case 'LAM':
      return 'Lavado y cepillado';
    case 'LTG':
    case 'LTS':
      return 'Extracción y limpieza manual';
    default:
      return 'Aspersión';
  }
}

/** Los servicios de limpieza (LRA, LTG, LTS, LAM) no exigen nivel de infestación. */
export function requiereNivelInfestacion(tipo: TipoServicio): boolean {
  return tipo === 'DRT' || tipo === 'DSS';
}

/** Same rule and wording as the DRT record, which validates its own hours (ActaServicioDrtSchema). */
export function errorHorario(f: Pick<FormularioCampo, 'tipoServicio' | 'horaInicio' | 'horaFin'>): string | null {
  if (f.tipoServicio === 'DRT' || !f.horaInicio?.trim() || !f.horaFin?.trim()) return null;
  return f.horaFin <= f.horaInicio ? 'La hora de término debe ser posterior a la de inicio' : null;
}

/**
 * Valida los bloques obligatorios requeridos para cerrar una inspección (§4, §8.2).
 * El borrador parcial puede guardarse sin validar; el cierre es estricto.
 */
export function validarCierre(f: FormularioCampo): Partial<Record<BloqueCierre, string>> {
  const errores: Partial<Record<BloqueCierre, string>> = {};

  // Bloque 1: Personal
  if (f.personal.length === 0) {
    errores.personal = 'Debe registrar al menos un técnico que intervino en el servicio.';
  } else {
    const problema = problemaDePersonal(integrantesDe(f));
    if (problema) errores.personal = problema;
  }
  const horario = errorHorario(f);
  if (horario) errores.personal ??= horario;

  // Bloque 2: Herramientas y equipos
  if (f.equipos.length === 0 && !sinEquiposAutorizados(f)) {
    errores.equipos = 'Marque al menos un equipo o herramienta utilizado en campo.';
  }

  // Bloque 3: Insumos químicos
  const aplicados = f.insumos.filter((i) => i.aplicado);
  if (f.sinAplicacion && aplicados.length > 0) {
    errores.insumos = 'Marcó «Sin aplicación en esta visita» y también un insumo aplicado: deje solo una de las dos.';
  } else if (aplicados.length === 0 && !sinInsumosAutorizados(f) && !f.sinAplicacion) {
    errores.insumos = 'Marque al menos un insumo aplicado o «Sin aplicación en esta visita».';
  } else if (aplicados.length > 0) {
    const tieneCamposIncompletos = aplicados.some(
      (i) =>
        vacio(i.lote) ||
        vacio(i.vencimiento) ||
        !cantidadPositiva(i.cantidad) ||
        vacio(i.zonas),
    );
    if (tieneCamposIncompletos) {
      errores.insumos =
        'Complete lote, fecha de vencimiento, cantidad mayor a 0 y zonas tratadas de cada insumo aplicado.';
    } else if (aplicados.some((i) => !esFechaIsoValida(i.vencimiento))) {
      errores.insumos =
        'La fecha de vencimiento de cada insumo aplicado debe ser una fecha válida. Elija la fecha con el selector.';
    } else {
      const incompletos = aplicados.flatMap((i) => (i.lotesAdicionales ?? []).filter(faltaEnLoteAdicional));
      if (incompletos.length > 0) {
        errores.insumos = `Complete la cantidad y el vencimiento de cada lote de cebo usado. Revise: ${incompletos.map((l) => l.lote || 'lote sin número').join(', ')}.`;
      }
    }
  }

  // Bloque 4: Métodos de aplicación
  if (f.metodos.length === 0) {
    errores.metodos = 'Seleccione al menos un método de aplicación empleado.';
  }

  // Detalle propio del servicio (DSS, DSF, LRA, LTG)
  const errorDetalle = errorDetalleCierre(f.tipoServicio, f.detalleServicio);
  if (errorDetalle) errores.detalle = errorDetalle;

  // Bloque 5: Condiciones ambientales (opcionales: lo que se escribe debe estar en rango)
  if (
    (!vacio(f.temperatura) && !numeroEntre(f.temperatura, -20, 60)) ||
    (!vacio(f.humedad) && !numeroEntre(f.humedad, 0, 100)) ||
    (!vacio(f.viento) && !numeroEntre(f.viento, 0, 200))
  ) {
    errores.condiciones =
      'Revise las condiciones ambientales: temperatura (-20 a 60 °C), humedad (0 a 100 %) y viento (0 a 200 km/h).';
  }

  // Bloque 6: Diagnóstico y hallazgos
  const faltaEstadoGeneral = vacio(f.estadoGeneral);
  const faltaNivelInfestacion = requiereNivelInfestacion(f.tipoServicio) && vacio(f.nivelInfestacion);
  if (faltaEstadoGeneral && faltaNivelInfestacion) {
    errores.diagnostico = 'Indique el estado general y el nivel de infestación.';
  } else if (faltaEstadoGeneral) {
    errores.diagnostico = 'Indique el estado general.';
  } else if (faltaNivelInfestacion) {
    errores.diagnostico = 'Indique el nivel de infestación.';
  }

  // §4.5: campos obligatorios que agregó el Administrador, en el paso de su bloque (después de los propios del paso).
  const personalizados = erroresCamposPersonalizados(f.camposPersonalizados).porBloque;

  // Bloque 7: Conformidad del cliente
  if (!f.responsableNoDisponible) {
    if (vacio(f.firmanteNombre) || vacio(f.firmanteCargo)) {
      errores.conformidad =
        'Ingrese nombre y cargo del contacto responsable del cliente, o marque "Responsable no disponible".';
    } else if (!esFirmaDataUriValida(f.firma)) {
      errores.conformidad =
        'Debe registrar una firma de conformidad válida o marcar que el responsable no estuvo disponible.';
    }
  }

  // Bloque 7 (cont.): firmas del técnico responsable (obligatoria) y del supervisor de campo (opcional).
  if (!esFirmaDataUriValida(f.firmaTecnico)) {
    errores.conformidad ??= 'Falta la firma del técnico responsable.';
  }
  if (f.firmaSupervisor && !esFirmaDataUriValida(f.firmaSupervisor)) {
    errores.conformidad ??= 'La firma del supervisor de campo no es válida. Vuelva a capturarla.';
  }

  // Bloque 7 (cont.): ¿se entregó el certificado? Se responde en Conformidad y firma.
  if (f.requiereCertificado && typeof f.certificadoEntregado !== 'boolean') {
    errores.conformidad ??= 'Indique si se entregó el certificado (Sí o No).';
  }

  // El número, la emisión y el vencimiento del certificado los asigna el servidor (requisito 19).

  for (const [bloque, mensaje] of Object.entries(personalizados) as Array<[BloqueCierre, string]>) {
    errores[bloque] ??= mensaje;
  }

  return errores;
}

/**
 * Validación granular por campo exacto para resaltar en vivo cada control faltante
 * o fuera de rango en todos los pasos del formulario de campo.
 */
export function validarCamposCierre(f: FormularioCampo): Record<string, string> {
  const campos: Record<string, string> = {};

  if (f.personal.length === 0) {
    campos.personal = 'Agregue al menos un técnico responsable.';
  } else {
    integrantesDe(f).forEach((i, idx) => {
      if (!i.cargo.trim()) campos[`personal.${idx}.cargo`] = 'Elija o escriba el cargo.';
      if (!esDniValido(i.dni)) campos[`personal.${idx}.dni`] = 'El DNI debe tener 8 dígitos.';
    });
  }
  const horario = errorHorario(f);
  if (horario) campos.horaFin = horario;

  if (f.equipos.length === 0 && !sinEquiposAutorizados(f)) {
    campos.equipos = 'Seleccione al menos un equipo o herramienta.';
  }

  const aplicados = f.insumos.filter((i) => i.aplicado);
  if (f.sinAplicacion && aplicados.length > 0) {
    campos.insumos = 'Deje solo «Sin aplicación en esta visita» o los insumos aplicados.';
  } else if (aplicados.length === 0 && !sinInsumosAutorizados(f) && !f.sinAplicacion) {
    campos.insumos = 'Marque al menos un insumo aplicado o «Sin aplicación en esta visita».';
  } else if (aplicados.length > 0) {
    for (const ins of aplicados) {
      if (vacio(ins.lote)) {
        campos[`insumos.${ins.insumoId}.lote`] = 'Falta el número de lote.';
      }
      if (vacio(ins.vencimiento)) {
        campos[`insumos.${ins.insumoId}.vencimiento`] = 'Elija la fecha de vencimiento.';
      } else if (!esFechaIsoValida(ins.vencimiento)) {
        campos[`insumos.${ins.insumoId}.vencimiento`] = 'Elija una fecha válida con el selector.';
      }
      if (!cantidadPositiva(ins.cantidad)) {
        campos[`insumos.${ins.insumoId}.cantidad`] = 'Ingrese una cantidad mayor a 0.';
      }
      if (vacio(ins.zonas)) {
        campos[`insumos.${ins.insumoId}.zonas`] = 'Indique las zonas tratadas.';
      }
      for (const l of ins.lotesAdicionales ?? []) {
        const falta = faltaEnLoteAdicional(l);
        if (falta) campos[`insumos.${ins.insumoId}.lotes.${l.lote}`] = falta;
      }
    }
  }

  if (f.metodos.length === 0) {
    campos.metodos = 'Seleccione al menos un método de aplicación.';
  }

  Object.assign(campos, validarDetalleCampos(f.tipoServicio, f.detalleServicio));

  // Condiciones ambientales opcionales: solo se marca lo escrito fuera de rango.
  if (!vacio(f.temperatura) && !numeroEntre(f.temperatura, -20, 60)) {
    campos['condiciones.temperatura'] = 'Debe estar entre -20 y 60 °C.';
  }
  if (!vacio(f.humedad) && !numeroEntre(f.humedad, 0, 100)) {
    campos['condiciones.humedad'] = 'Debe estar entre 0 y 100 %.';
  }
  if (!vacio(f.viento) && !numeroEntre(f.viento, 0, 200)) {
    campos['condiciones.viento'] = 'Debe estar entre 0 y 200 km/h.';
  }

  if (vacio(f.estadoGeneral)) {
    campos['diagnostico.estadoGeneral'] = 'Seleccione el estado general del área.';
  }
  if (requiereNivelInfestacion(f.tipoServicio) && vacio(f.nivelInfestacion)) {
    campos['diagnostico.nivelInfestacion'] = 'Seleccione el nivel de infestación.';
  }

  if (!f.responsableNoDisponible) {
    if (vacio(f.firmanteNombre)) {
      campos['conformidad.firmanteNombre'] = 'Ingrese el nombre del contacto.';
    }
    if (vacio(f.firmanteCargo)) {
      campos['conformidad.firmanteCargo'] = 'Ingrese el cargo del contacto.';
    }
    if (!esFirmaDataUriValida(f.firma)) {
      campos['conformidad.firma'] = 'Capture la firma del cliente o marque "Responsable no disponible".';
    }
  }

  if (!esFirmaDataUriValida(f.firmaTecnico)) {
    campos['conformidad.firmaTecnico'] = 'Capture la firma del técnico responsable.';
  }
  if (f.firmaSupervisor && !esFirmaDataUriValida(f.firmaSupervisor)) {
    campos['conformidad.firmaSupervisor'] = 'La firma del supervisor no es válida. Vuelva a capturarla.';
  }

  if (f.requiereCertificado && typeof f.certificadoEntregado !== 'boolean') {
    campos['conformidad.certificadoEntregado'] = 'Indique si se entregó el certificado (Sí o No).';
  }

  Object.assign(campos, erroresCamposPersonalizados(f.camposPersonalizados).porCampo);

  return campos;
}

/**
 * Registra un evento de guardado parcial en el historial del borrador.
 */
export function registrarGuardado(
  f: FormularioCampo,
  usuario: string,
  fechaHora: string,
): FormularioCampo {
  return {
    ...f,
    guardados: [
      ...f.guardados,
      { usuario, fechaHora, accion: 'Guardado parcial' },
    ],
  };
}

/** Los números escritos con coma («2,5») se envían con punto, que es lo que leen el servidor y la web. */
export function conNumerosNormalizados<F extends Pick<FormularioCampo, 'temperatura' | 'humedad' | 'viento' | 'insumos'>>(f: F): F {
  return {
    ...f,
    temperatura: textoConPuntoDecimal(f.temperatura),
    humedad: textoConPuntoDecimal(f.humedad),
    viento: textoConPuntoDecimal(f.viento),
    insumos: f.insumos.map((i) => ({
      ...i,
      cantidad: textoConPuntoDecimal(i.cantidad),
      ...(i.lotesAdicionales
        ? { lotesAdicionales: i.lotesAdicionales.map((l) => ({ ...l, cantidad: textoConPuntoDecimal(l.cantidad) })) }
        : {}),
    })),
  };
}

/**
 * Cierra la inspección: valida todos los bloques obligatorios, pasa a ENVIADO_A_REVISION
 * y registra los eventos de cierre.
 */
export function cerrarFormulario(
  f: FormularioCampo,
  usuario: string,
  fechaHora: string,
): FormularioCampo {
  const errores = validarCierre(f);
  if (Object.keys(errores).length > 0) {
    const primerError = Object.values(errores)[0];
    throw new Error(`El formulario no está completo para cerrarse: ${primerError}`);
  }

  // Los datos locales de la visita DRT no viajan en el cierre.
  const { drtLocal: _soloLocal, ...paraEnviar } = conNumerosNormalizados(f);
  return {
    ...paraEnviar,
    estado: 'ENVIADO_A_REVISION',
    guardados: [
      ...f.guardados,
      { usuario, fechaHora, accion: 'Cierre de inspección' },
      { usuario, fechaHora, accion: 'Enviado a revisión' },
    ],
  };
}

type LineaConsumo = Pick<InsumoAplicado, 'lote' | 'vencimiento' | 'cantidad' | 'unidad'>;

/** Lotes de un insumo aplicado, uno por línea; el mismo lote en la misma unidad se suma en una sola. */
function lineasPorLote(insumo: InsumoAplicado): Array<Omit<LineaConsumo, 'cantidad'> & { cantidad: number }> {
  const lineas = new Map<string, Omit<LineaConsumo, 'cantidad'> & { cantidad: number }>();
  for (const l of [insumo, ...(insumo.lotesAdicionales ?? [])] as LineaConsumo[]) {
    if (!cantidadPositiva(l.cantidad)) continue;
    const cantidad = numeroOVacio(l.cantidad)!;
    const clave = `${claveLote(l.lote)}|${l.unidad?.trim().toLowerCase() ?? ''}`;
    const previa = lineas.get(clave);
    if (previa) previa.cantidad = Number((previa.cantidad + cantidad).toPrecision(12));
    else lineas.set(clave, { lote: l.lote, vencimiento: l.vencimiento, unidad: l.unidad, cantidad });
  }
  return [...lineas.values()];
}

/**
 * Mapea el formulario de campo al contrato estándar CerrarInspeccion de @gafer/contracts.
 */
export function aCerrarInspeccionPayload(f: FormularioCampo): CerrarInspeccion {
  const consumos: ConsumoInsumo[] = f.insumos
    .filter((i) => i.aplicado)
    .flatMap((i) => lineasPorLote(i).map((l) => ({
      insumoId: i.insumoId,
      dosisAplicada: i.dosisReal || i.dosisReferencial || 'Dosis aplicada en campo',
      lote: l.lote,
      cantidadUtilizada: l.cantidad,
      // Lo registrado en campo que el informe muestra (GAF-108); un campo vacío no se envía.
      ...(FechaSchema.safeParse(l.vencimiento).success ? { vencimiento: l.vencimiento } : {}),
      ...(l.unidad?.trim() ? { unidad: l.unidad.trim() } : {}),
      ...(i.zonas?.trim() ? { zonas: i.zonas.trim() } : {}),
    })));

  const personalDetalle = personalDelCierre(f);
  const sinAplicacion = Boolean(f.sinAplicacion) && consumos.length === 0;
  return {
    ...(sinAplicacion ? { sinAplicacion: true } : {}),
    consumos,
    equiposIds: f.equipos,
    personalIds: undefined,
    ...(personalDetalle.length > 0 ? { personalDetalle } : {}),
  };
}

/** Rol en el servicio según el cargo escrito: supervisor de campo, supervisor u operador técnico. */
function rolDeCargo(cargo: string): PersonalCierre['rol'] {
  if (!esCargoSupervisor(cargo)) return 'OPERADOR_TECNICO';
  return /campo/i.test(cargo) ? 'SUPERVISOR_CAMPO' : 'SUPERVISOR';
}

/** Personal registrado (nombre, cargo, DNI válido y rol) para que el servidor lo congele al cerrar (requisito 17). */
function personalDelCierre(f: FormularioCampo): PersonalCierre[] {
  return integrantesDe(f)
    .filter((i) => i.nombre.trim())
    .map((i) => ({
      nombre: i.nombre.trim(),
      cargo: i.cargo.trim(),
      ...(esDniValido(i.dni) ? { dni: i.dni.trim() } : {}),
      rol: rolDeCargo(i.cargo),
    }));
}

export const AVISO_INSUMOS_NO_REGISTRADOS = 'Insumos o equipos no registrados en el servidor; avise a la oficina.';

/**
 * Deja en el cierre solo los insumos y equipos cuyos ids vinieron del servidor (la configuración del servicio que
 * llegó con la agenda o las sedes). Un id del catálogo local de ejemplo haría que el servidor rechace el cierre (400).
 * Sin configuración del servidor no se envía ninguno. `omitidos` cuenta lo que se dejó fuera.
 */
export function datosCierreConIdsDelServidor(
  datos: CerrarInspeccion,
  config?: ConfigServicioBorrador,
): { datos: CerrarInspeccion; omitidos: number } {
  const insumosServidor = new Set(
    (config?.insumosAutorizados ?? []).map((i) => (typeof i === 'string' ? i : i.insumoId)),
  );
  const equiposServidor = new Set(
    (config?.equiposAutorizados ?? []).map((e) => (typeof e === 'string' ? e : e.id)),
  );
  const consumos = (datos.consumos ?? []).filter((c) => insumosServidor.has(c.insumoId));
  const equiposIds = (datos.equiposIds ?? []).filter((id) => equiposServidor.has(id));
  const omitidos =
    (datos.consumos?.length ?? 0) - consumos.length + (datos.equiposIds?.length ?? 0) - equiposIds.length;
  return { datos: { ...datos, consumos, equiposIds }, omitidos };
}

/**
 * Tipo de documento que genera el servicio: DRT genera Reporte de Inspección; el resto, Informe de Servicio (§2).
 */
export function tipoDocumentoDe(tipo: TipoServicio): TipoDocumento {
  return tipo === 'DRT' ? 'REPORTE' : 'INFORME';
}
