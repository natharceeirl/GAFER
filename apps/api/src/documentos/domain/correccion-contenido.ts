/**
 * Corrección del contenido de un informe antes de aprobarlo (Spec §4, §8.3, §12): el Administrador o el Supervisor
 * complementa o corrige lo registrado en campo. Nada de lo registrado se modifica: ni la inspección y su snapshot
 * congelado, ni la auditoría de la sincronización, ni los catálogos. Las correcciones se guardan aparte, por sección, y
 * se aplican encima de lo registrado al armar la vista de revisión y el PDF. Lo que se elige del catálogo (un insumo,
 * equipo o integrante nuevo) se congela en la corrección, como al cerrar la inspección (Spec §7.7, §13).
 */
import {
  ESTADOS_DOCUMENTO_CORREGIBLES,
  type CambiosContenidoInforme,
  type CatalogoTextoId,
  type ContenidoEditableInforme,
} from '@gafer/contracts';
import { consumosDesdeSnapshot, type ObservacionesInforme } from './contenido-pdf-inspeccion';
import type { EstadoDocumento } from './documento';
import type { TipoDocumento } from './ports/numerador-correlativo.port';
import type { RegistroServicioPdf } from './ports/pdf.ports';

type Registro = Record<string, unknown>;

/** Correcciones guardadas: solo las secciones que difieren de lo registrado en campo. */
export interface CorreccionesContenido {
  areas?: string | null;
  metodos?: string[];
  condicionesAmbientales?: RegistroServicioPdf['condiciones'];
  diagnostico?: RegistroServicioPdf['diagnostico'];
  accionesCorrectivas?: string[];
  observaciones?: string[];
  recomendaciones?: string[];
  /** Con la forma del snapshot de la inspección (`snapshot_catalogos`). */
  insumos?: Registro[];
  equipos?: Registro[];
  personal?: Registro[];
}

/** Lo registrado en campo que alimenta el informe, antes o después de aplicar las correcciones. */
export interface BaseContenidoInforme {
  snapshot: Registro;
  registro: RegistroServicioPdf | null;
  observaciones: ObservacionesInforme;
  /** Técnicos participantes: el personal del informe si no se congeló otro. */
  tecnicos: ReadonlyArray<{ id?: string; nombre: string }>;
}

/** Opción del catálogo vigente, con los datos que se congelan si se elige. */
export interface OpcionCatalogoCorreccion {
  id: string;
  nombre: string;
  unidad?: string | null;
  concentracion?: string | null;
  cargo?: string | null;
  congelado: Registro;
}

/** Insumos y equipos autorizados del servicio, y el personal activo. */
export interface CatalogoCorreccion {
  insumos: OpcionCatalogoCorreccion[];
  equipos: OpcionCatalogoCorreccion[];
  personal: OpcionCatalogoCorreccion[];
  /**
   * Catálogos de texto vigentes (§13). Sin ellos no se valida la opción elegida (lo que se elige de un catálogo de texto
   * se guarda como texto, igual que en campo).
   */
  textos?: Partial<Record<CatalogoTextoId, string[]>>;
}

/** Un campo cambiado: lo que había, lo nuevo y lo que registró el técnico. */
export interface DiferenciaContenido {
  campo: string;
  anterior: unknown;
  nuevo: unknown;
  original: unknown;
}

/** El documento no admite correcciones en su estado o tipo actual (409). */
export class CorreccionNoPermitidaError extends Error {}
/** Quien corrige no es Administrador ni Supervisor (403). */
export class RolSinCorreccionError extends Error {}
/** Se eligió un insumo, equipo o integrante que no está autorizado ni registrado (400). */
export class ReferenciaCatalogoInvalidaError extends Error {}

const ROLES_CORRECCION = ['ADMINISTRADOR', 'SUPERVISOR'];

/** Motivo por el que no se puede corregir el documento, o `null` si se puede. */
export function motivoNoCorregible(documento: { tipo: TipoDocumento; estado: EstadoDocumento }): string | null {
  if (documento.tipo !== 'INFORME') return 'Solo se corrige el contenido de un informe';
  if (!(ESTADOS_DOCUMENTO_CORREGIBLES as readonly string[]).includes(documento.estado)) {
    return documento.estado === 'APROBADO' || documento.estado === 'ENVIADO'
      ? 'El informe está aprobado: para modificarlo, el Administrador debe reabrirlo'
      : `El contenido no se puede corregir en el estado ${documento.estado}`;
  }
  return null;
}

export function exigirCorreccionPermitida(
  documento: { tipo: TipoDocumento; estado: EstadoDocumento; inspeccionId: string | null },
  rol: string,
): void {
  if (!ROLES_CORRECCION.includes(rol)) {
    throw new RolSinCorreccionError('Solo el Administrador o el Supervisor pueden corregir el contenido del informe');
  }
  const motivo = motivoNoCorregible(documento);
  if (motivo) throw new CorreccionNoPermitidaError(motivo);
}

function esRegistro(valor: unknown): valor is Registro {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function lista(valor: unknown): Registro[] {
  return Array.isArray(valor) ? valor.filter(esRegistro) : [];
}

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null;
}

function registroVacio(): RegistroServicioPdf {
  return {
    origen: 'CAMPO',
    metodos: [],
    condiciones: { temperatura: null, humedad: null, viento: null },
    diagnostico: { estadoGeneral: null, nivelInfestacion: null, hallazgos: [], detalle: null },
    acciones: [],
    areaTratadaM2: null,
    controlRoedores: null,
    conformidad: { nombre: null, cargo: null, responsableNoDisponible: false, motivo: null },
    certificado: { numero: null, vencimiento: null, entregado: null },
    detalle: null,
  };
}

const SECCIONES_REGISTRO = ['areas', 'metodos', 'condicionesAmbientales', 'diagnostico', 'accionesCorrectivas'] as const;

/** Personal vigente con la forma del snapshot: el congelado o, si no hay, los técnicos participantes. */
function personalVigente(base: BaseContenidoInforme): Registro[] {
  const congelado = lista(base.snapshot.personal).filter((p) => nombrePersona(p) !== null);
  if (congelado.length > 0) return congelado;
  return base.tecnicos.flatMap((t) => {
    const nombre = texto(t.nombre);
    return nombre ? [{ ...(t.id ? { personalId: t.id } : {}), nombreCompleto: nombre, cargo: 'TECNICO_OPERADOR' }] : [];
  });
}

function nombrePersona(p: Registro): string | null {
  return texto(p.nombreCompleto) ?? ([texto(p.nombres), texto(p.apellidos)].filter(Boolean).join(' ') || null);
}

/** Lo registrado con las correcciones aplicadas encima. Sin correcciones devuelve lo mismo. */
export function aplicarCorrecciones(base: BaseContenidoInforme, c: CorreccionesContenido): BaseContenidoInforme {
  const snapshot = { ...base.snapshot };
  if (c.insumos) snapshot.insumos = c.insumos;
  if (c.equipos) snapshot.equipos = c.equipos;
  if (c.personal) snapshot.personal = c.personal;
  let registro = base.registro;
  if (SECCIONES_REGISTRO.some((s) => s in c)) {
    const nuevo: RegistroServicioPdf = { ...(registro ?? registroVacio()) };
    if ('areas' in c) {
      if (c.areas) nuevo.areas = c.areas;
      else delete nuevo.areas;
    }
    if (c.metodos) nuevo.metodos = c.metodos;
    if (c.condicionesAmbientales) nuevo.condiciones = c.condicionesAmbientales;
    if (c.diagnostico) nuevo.diagnostico = c.diagnostico;
    if (c.accionesCorrectivas) nuevo.acciones = c.accionesCorrectivas;
    registro = nuevo;
  }
  const observaciones = {
    ...base.observaciones,
    ...(c.observaciones ? { observaciones: c.observaciones } : {}),
    ...(c.recomendaciones ? { recomendaciones: c.recomendaciones } : {}),
  };
  return { ...base, snapshot, registro, observaciones };
}

/** Valores que se pueden corregir, como los ve el formulario de edición. El DNI no sale. */
export function contenidoEditable(base: BaseContenidoInforme): ContenidoEditableInforme {
  const r = base.registro;
  return {
    areas: r?.areas ?? null,
    metodos: r?.metodos ?? [],
    condicionesAmbientales: r?.condiciones ?? { temperatura: null, humedad: null, viento: null },
    diagnostico: diagnosticoEditable(r?.diagnostico),
    accionesCorrectivas: r?.acciones ?? [],
    observaciones: base.observaciones.observaciones,
    recomendaciones: base.observaciones.recomendaciones,
    insumos: consumosDesdeSnapshot(base.snapshot).map(({ insumo, nombre, lote, vencimiento, cantidad, unidad, concentracion, dosis, zonas }) => ({
      insumoId: texto(insumo.insumoId), nombre, lote, vencimiento, cantidad, unidad, concentracion, dosis, zonas,
    })),
    equipos: lista(base.snapshot.equipos).flatMap((e) => {
      const nombre = texto(e.nombre);
      if (!nombre) return [];
      const codigo = texto(e.codigoInterno);
      return [{ equipoId: texto(e.equipoId), nombre: codigo ? `${nombre} (${codigo})` : nombre }];
    }),
    personal: personalVigente(base).map((p) => ({
      personalId: texto(p.personalId),
      nombre: nombrePersona(p) ?? '',
      cargo: texto(p.cargo),
    })),
  };
}

function iguales(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Correcciones que resultan de aplicar los cambios pedidos sobre las ya guardadas. Una sección que vuelve a quedar como
 * la registró el técnico se descarta. Lo nuevo del catálogo se congela con `fecha`.
 */
export function construirCorrecciones(
  base: BaseContenidoInforme,
  actuales: CorreccionesContenido,
  cambios: CambiosContenidoInforme,
  catalogo: CatalogoCorreccion,
  fecha: Date,
): CorreccionesContenido {
  const vigente = aplicarCorrecciones(base, actuales);
  const congeladoEn = fecha.toISOString();
  const propuestas: CorreccionesContenido = {};
  if (cambios.areas !== undefined) propuestas.areas = cambios.areas;
  const registrado = vigente.registro;
  if (cambios.metodos) {
    for (const metodo of cambios.metodos) {
      exigirOpcion(catalogo, 'metodos-aplicacion', metodo, registrado?.metodos ?? [], 'El método de aplicación');
    }
    propuestas.metodos = cambios.metodos;
  }
  if (cambios.condicionesAmbientales) propuestas.condicionesAmbientales = cambios.condicionesAmbientales;
  if (cambios.diagnostico) propuestas.diagnostico = diagnosticoCorregido(cambios.diagnostico, registrado?.diagnostico, catalogo);
  if (cambios.accionesCorrectivas) propuestas.accionesCorrectivas = cambios.accionesCorrectivas;
  if (cambios.observaciones) propuestas.observaciones = cambios.observaciones;
  if (cambios.recomendaciones) propuestas.recomendaciones = cambios.recomendaciones;

  if (cambios.insumos) {
    const registrados = lista(vigente.snapshot.insumos);
    propuestas.insumos = cambios.insumos.map((item, i) => {
      const previo = registrados[i]?.insumoId === item.insumoId ? registrados[i] : registrados.find((r) => r.insumoId === item.insumoId);
      const opcion = catalogo.insumos.find((o) => o.id === item.insumoId);
      if (!previo && !opcion) throw new ReferenciaCatalogoInvalidaError('El insumo elegido no está autorizado para el servicio');
      const deCatalogo = opcion ? { ...opcion.congelado, unidad: opcion.unidad ?? null, congeladoEn } : {};
      return {
        ...(previo ?? deCatalogo),
        lote: item.lote,
        vencimiento: item.vencimiento,
        cantidadUtilizada: item.cantidad,
        concentracion: item.concentracion,
        dosisAplicada: item.dosis,
        zonas: item.zonas,
      };
    });
  }
  if (cambios.equipos) {
    const registrados = lista(vigente.snapshot.equipos);
    propuestas.equipos = cambios.equipos.map(({ equipoId }) => {
      const previo = registrados.find((r) => r.equipoId === equipoId);
      if (previo) return previo;
      const opcion = catalogo.equipos.find((o) => o.id === equipoId);
      if (!opcion) throw new ReferenciaCatalogoInvalidaError('El equipo elegido no está asignado al servicio');
      return { ...opcion.congelado, congeladoEn };
    });
  }
  if (cambios.personal) {
    const registrados = personalVigente(vigente);
    propuestas.personal = cambios.personal.map((item) => {
      if ('actual' in item) {
        const previo = registrados[item.actual];
        if (!previo) throw new ReferenciaCatalogoInvalidaError('El integrante indicado no figura en el informe');
        return previo;
      }
      const previo = registrados.find((r) => r.personalId === item.personalId);
      if (previo) return previo;
      const opcion = catalogo.personal.find((o) => o.id === item.personalId);
      if (!opcion) throw new ReferenciaCatalogoInvalidaError('La persona elegida no está activa en el personal');
      return { ...opcion.congelado, congeladoEn };
    });
  }

  // Cada sección se compara con lo registrado: igual al original, deja de ser una corrección.
  const original = contenidoEditable(base);
  const resultado: CorreccionesContenido = { ...actuales, ...propuestas };
  const conPropuesta = contenidoEditable(aplicarCorrecciones(base, resultado));
  const vistaDe: Record<keyof CorreccionesContenido, keyof ContenidoEditableInforme> = {
    areas: 'areas', metodos: 'metodos', condicionesAmbientales: 'condicionesAmbientales', diagnostico: 'diagnostico',
    accionesCorrectivas: 'accionesCorrectivas', observaciones: 'observaciones', recomendaciones: 'recomendaciones',
    insumos: 'insumos', equipos: 'equipos', personal: 'personal',
  };
  for (const seccion of Object.keys(resultado) as Array<keyof CorreccionesContenido>) {
    if (iguales(conPropuesta[vistaDe[seccion]], original[vistaDe[seccion]])) delete resultado[seccion];
  }
  return resultado;
}

/**
 * Lo elegido de un catálogo de texto debe existir en el catálogo vigente, salvo que sea lo ya registrado: un valor quitado
 * del catálogo después sigue siendo válido en los informes que lo tienen (§13).
 */
function exigirOpcion(
  catalogo: CatalogoCorreccion,
  id: CatalogoTextoId,
  valor: string | null | undefined,
  registrados: ReadonlyArray<string | null | undefined>,
  nombre: string,
): void {
  const opciones = catalogo.textos?.[id];
  if (!opciones || valor === null || valor === undefined) return;
  if (!opciones.includes(valor) && !registrados.includes(valor)) {
    throw new ReferenciaCatalogoInvalidaError(`${nombre} '${valor}' no está en el catálogo vigente`);
  }
}

type Diagnostico = RegistroServicioPdf['diagnostico'];

/**
 * El diagnóstico corregido. El tipo de infestación que no se envía se conserva (un formulario anterior no lo conoce) y
 * las zonas de los hallazgos (§4.12), que no se corrigen aquí, siguen con los hallazgos que quedan.
 */
function diagnosticoCorregido(
  cambio: NonNullable<CambiosContenidoInforme['diagnostico']>,
  previo: Diagnostico | undefined,
  catalogo: CatalogoCorreccion,
): Diagnostico {
  exigirOpcion(catalogo, 'estados-generales', cambio.estadoGeneral, [previo?.estadoGeneral], 'El estado general');
  exigirOpcion(catalogo, 'niveles-infestacion', cambio.nivelInfestacion, [previo?.nivelInfestacion], 'El nivel de infestación');
  exigirOpcion(catalogo, 'tipos-infestacion', cambio.tipoInfestacion, [previo?.tipoInfestacion], 'El tipo de infestación');
  const tipoInfestacion = cambio.tipoInfestacion !== undefined ? cambio.tipoInfestacion : previo?.tipoInfestacion;
  const zonas = (previo?.hallazgosZona ?? []).filter((z) => cambio.hallazgos.includes(z.hallazgo));
  return {
    estadoGeneral: cambio.estadoGeneral,
    nivelInfestacion: cambio.nivelInfestacion,
    ...(tipoInfestacion !== undefined ? { tipoInfestacion } : {}),
    hallazgos: cambio.hallazgos,
    ...(zonas.length > 0 ? { hallazgosZona: zonas } : {}),
    detalle: cambio.detalle,
  };
}

/** Vista editable del diagnóstico: siempre las mismas claves, en el mismo orden (las zonas no se editan aquí). */
function diagnosticoEditable(d: Diagnostico | undefined): ContenidoEditableInforme['diagnostico'] {
  return {
    estadoGeneral: d?.estadoGeneral ?? null,
    nivelInfestacion: d?.nivelInfestacion ?? null,
    tipoInfestacion: d?.tipoInfestacion ?? null,
    hallazgos: d?.hallazgos ?? [],
    detalle: d?.detalle ?? null,
  };
}

type Insumo = ContenidoEditableInforme['insumos'][number];
const CAMPOS_INSUMO = ['lote', 'vencimiento', 'cantidad', 'concentracion', 'dosis', 'zonas'] as const;

/** Valor de un campo (`diagnostico.detalle`, `insumos[0].lote`, `insumos[1]`) en la vista editable. */
function valorEn(vista: ContenidoEditableInforme, campo: string): unknown {
  let actual: unknown = vista;
  for (const parte of campo.replace(/\[(\d+)\]/g, '.$1').split('.')) {
    if (actual === null || typeof actual !== 'object') return null;
    actual = (actual as Record<string, unknown>)[parte];
  }
  return actual === undefined ? null : actual;
}

/**
 * Campos cambiados entre dos versiones del contenido, en el orden del informe. Las listas de textos, los equipos y el
 * personal se registran completos; cada insumo, campo por campo si sigue siendo el mismo producto, o entero si cambia de
 * producto, se agrega o se quita.
 */
export function diferencias(
  antes: ContenidoEditableInforme,
  despues: ContenidoEditableInforme,
  original: ContenidoEditableInforme,
): DiferenciaContenido[] {
  const campos: string[] = [
    'areas',
    'metodos',
    'condicionesAmbientales.temperatura',
    'condicionesAmbientales.humedad',
    'condicionesAmbientales.viento',
    'diagnostico.estadoGeneral',
    'diagnostico.nivelInfestacion',
    'diagnostico.tipoInfestacion',
    'diagnostico.hallazgos',
    'diagnostico.detalle',
    'accionesCorrectivas',
    'observaciones',
    'recomendaciones',
  ];
  const total = Math.max(antes.insumos.length, despues.insumos.length);
  for (let i = 0; i < total; i++) {
    const a: Insumo | undefined = antes.insumos[i];
    const d: Insumo | undefined = despues.insumos[i];
    if (a && d && a.insumoId === d.insumoId) campos.push(...CAMPOS_INSUMO.map((c) => `insumos[${i}].${c}`));
    else campos.push(`insumos[${i}]`);
  }
  campos.push('equipos', 'personal');
  return campos.flatMap((campo) => {
    const anterior = valorEn(antes, campo);
    const nuevo = valorEn(despues, campo);
    return iguales(anterior, nuevo) ? [] : [{ campo, anterior, nuevo, original: valorEn(original, campo) }];
  });
}
