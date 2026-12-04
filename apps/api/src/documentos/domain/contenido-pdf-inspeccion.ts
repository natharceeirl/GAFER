/**
 * Contenido del PDF que sale de la inspección vinculada al documento (GAF-107, GAF-108).
 * El PDF refleja lo congelado al cierre (`snapshot_catalogos`) y lo registrado en campo; nunca el catálogo actual,
 * para que renombrar un insumo después del cierre no cambie un informe ya emitido.
 */
import type {
  AnexoInsumoPdf,
  ControlRoedoresPdf,
  DetalleServicioPdf,
  DispositivosInsectosPdf,
  InsumoPdf,   PersonalPdf,
  RegistroServicioPdf,
  TipoAnexoInsumo,
} from './ports/pdf.ports';

type Registro = Record<string, unknown>;

/** Ficha de seguridad del catálogo, solo para snapshots cerrados antes de que se congelara (GAF-107). */
export interface FichaSeguridadInsumo {
  categoriaToxicologica: string | null;
  antidoto: string | null;
  periodoReingreso: string | null;
}

const CAMPOS_FICHA = ['categoriaToxicologica', 'antidoto', 'periodoReingreso'] as const;

function esRegistro(valor: unknown): valor is Registro {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function lista(valor: unknown): Registro[] {
  return Array.isArray(valor) ? valor.filter(esRegistro) : [];
}

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null;
}

function cantidadDe(insumo: Registro): string | null {
  const cantidad = insumo.cantidadUtilizada;
  if (typeof cantidad !== 'number' || !Number.isFinite(cantidad)) return null;
  const unidad = texto(insumo.unidad) ?? texto(insumo.unidadMedida);
  return unidad ? `${cantidad} ${unidad}` : String(cantidad);
}

/** Insumos aplicados en la inspección, uno por consumo registrado. */
export function insumosDesdeSnapshot(snapshot: Registro, fichasCatalogo?: ReadonlyMap<string, FichaSeguridadInsumo>): InsumoPdf[] {
  return lista(snapshot.insumos).map((insumo) => {
    const fichaCatalogo = typeof insumo.insumoId === 'string' ? fichasCatalogo?.get(insumo.insumoId) : undefined;
    const ficha = Object.fromEntries(
      CAMPOS_FICHA.map((campo) => [campo, campo in insumo ? texto(insumo[campo]) : (fichaCatalogo?.[campo] ?? null)]),
    ) as unknown as FichaSeguridadInsumo;
    return {
      producto: texto(insumo.nombreHistorico) ?? '',
      principioActivo: texto(insumo.principioActivo) ?? '',
      registroDigesa: texto(insumo.registroDigesa) ?? '',
      concentracion: texto(insumo.concentracion) ?? '',
      presentacion: texto(insumo.presentacion) ?? '',
      ...ficha,
      lote: texto(insumo.lote),
      dosis: texto(insumo.dosisAplicada),
      vencimiento: texto(insumo.vencimiento),
      cantidad: cantidadDe(insumo),
      zonas: texto(insumo.zonas),
    };
  });
}

/** Ids de insumos congelados sin ficha de seguridad (snapshots anteriores a GAF-107). */
export function insumosSinFichaCongelada(snapshot: Registro): string[] {
  return lista(snapshot.insumos)
    .filter((insumo) => CAMPOS_FICHA.some((campo) => !(campo in insumo)))
    .map((insumo) => insumo.insumoId)
    .filter((id): id is string => typeof id === 'string');
}

/** Campo del snapshot donde se congela la clave de cada tipo de anexo (GAF-50). */
const CAMPOS_ANEXO: Record<TipoAnexoInsumo, string> = {
  FICHA_TECNICA: 'fichaTecnicaKey',
  HOJA_MSDS: 'hojaMsdsKey',
  RESOLUCION: 'resolucionKey',
};

export type ClavesAnexo = AnexoInsumoPdf['claves'];

/** Ids de insumos congelados sin las claves de sus anexos (snapshots cerrados antes de GAF-50). */
export function insumosSinAnexosCongelados(snapshot: Registro): string[] {
  return lista(snapshot.insumos)
    .filter((insumo) => Object.values(CAMPOS_ANEXO).some((campo) => !(campo in insumo)))
    .map((insumo) => insumo.insumoId)
    .filter((id): id is string => typeof id === 'string');
}

/**
 * Anexos de los insumos consumidos en la inspección (decisión C14): cada insumo una sola vez, en el orden del primer
 * consumo, con las claves congeladas al cierre. Un snapshot anterior a GAF-50 toma las claves del catálogo actual.
 */
export function anexosDesdeSnapshot(snapshot: Registro, clavesCatalogo?: ReadonlyMap<string, ClavesAnexo>): AnexoInsumoPdf[] {
  const vistos = new Set<string>();
  const anexos: AnexoInsumoPdf[] = [];
  for (const insumo of lista(snapshot.insumos)) {
    const id = typeof insumo.insumoId === 'string' ? insumo.insumoId : null;
    if (id) {
      if (vistos.has(id)) continue;
      vistos.add(id);
    }
    const catalogo = id ? clavesCatalogo?.get(id) : undefined;
    const claves = Object.fromEntries(
      (Object.entries(CAMPOS_ANEXO) as Array<[TipoAnexoInsumo, string]>).map(([tipo, campo]) => [
        tipo,
        campo in insumo ? texto(insumo[campo]) : (catalogo?.[tipo] ?? null),
      ]),
    ) as ClavesAnexo;
    anexos.push({ producto: texto(insumo.nombreHistorico) ?? '', registroDigesa: texto(insumo.registroDigesa) ?? '', claves });
  }
  return anexos;
}

/** Equipos usados en la inspección, con el nombre y código congelados al cierre. */
export function equiposDesdeSnapshot(snapshot: Registro): string[] {
  return lista(snapshot.equipos).flatMap((equipo) => {
    const nombre = texto(equipo.nombre);
    if (!nombre) return [];
    const codigo = texto(equipo.codigoInterno);
    return [codigo ? `${nombre} (${codigo})` : nombre];
  });
}

/** Personal congelado al cierre (con su cargo); si no se congeló, los técnicos participantes de la inspección. */
export function personalDesdeInspeccion(snapshot: Registro, tecnicos: ReadonlyArray<{ id?: string; nombre: string }>): PersonalPdf[] {
  const congelado = lista(snapshot.personal).flatMap((p) => {
    const nombre = texto(p.nombreCompleto) ?? [texto(p.nombres), texto(p.apellidos)].filter(Boolean).join(' ');
    return nombre ? [{ nombre, cargo: texto(p.cargo) ?? 'TECNICO_OPERADOR' }] : [];
  });
  if (congelado.length > 0) return congelado;
  return tecnicos.filter((t) => texto(t.nombre)).map((t) => ({ nombre: t.nombre.trim(), cargo: 'TECNICO_OPERADOR' }));
}

/** Documento sin inspección: insumos autorizados de varios servicios, cada uno una sola vez (por id, en orden). */
export function insumosDeCatalogoSinRepetir<T extends { id: string }>(porServicio: ReadonlyArray<ReadonlyArray<T>>): T[] {
  const vistos = new Set<string>();
  const resultado: T[] = [];
  for (const insumo of porServicio.flat()) {
    if (vistos.has(insumo.id)) continue;
    vistos.add(insumo.id);
    resultado.push(insumo);
  }
  return resultado;
}

/** Sección 6 del PDF: los textos tal como quedaron registrados en la inspección (GAF-109). */
export interface ObservacionesInforme {
  observaciones: string[];
  recomendaciones: string[];
}

/** Operaciones de sincronización que llevan el registro completo del servicio. */
export const ACCIONES_REGISTRO_SERVICIO = ['REGISTRO_SERVICIO_DRT', 'REGISTRO_SERVICIO_CAMPO'] as const;

/** Acepta una lista de textos o un texto libre; descarta lo vacío. */
function textos(...valores: unknown[]): string[] {
  return valores
    .flatMap((valor) => (Array.isArray(valor) ? valor : [valor]))
    .flatMap((v) => {
      const t = texto(v);
      return t ? [t] : [];
    });
}

/**
 * Observaciones y recomendaciones del último registro del servicio sincronizado (acta DRT o formulario de campo).
 * Los textos del catálogo se copian por valor al registrarse: editar el catálogo después no cambia el informe.
 */
export function observacionesDesdeRegistro(accion: string | null, payload: unknown): ObservacionesInforme {
  if (!esRegistro(payload)) return { observaciones: [], recomendaciones: [] };
  if (accion === 'REGISTRO_SERVICIO_DRT') {
    return { observaciones: textos(payload.observacionesCliente), recomendaciones: textos(payload.resultadosRecomendaciones) };
  }
  if (accion === 'REGISTRO_SERVICIO_CAMPO') {
    return { observaciones: textos(payload.observaciones, payload.observacionesLibre), recomendaciones: textos(payload.recomendaciones) };
  }
  return { observaciones: [], recomendaciones: [] };
}

/** Un conteo registrado (entero o decimal no negativo); otro valor = no consta. */
function conteo(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : null;
}

function controlRoedoresDe(acta: Registro): ControlRoedoresPdf {
  return {
    actividad: texto(acta.actividad),
    tipoCebo: texto(acta.tipoCebo),
    cebosInstalados: conteo(acta.cebosInstalados),
    cebosConsumidos: conteo(acta.cebosConsumidos),
    cebosRepuestos: conteo(acta.cebosRepuestos),
    tipoTrampa: texto(acta.tipoTrampa),
    trampasInstaladas: conteo(acta.trampasInstaladas),
    trampasActivadas: conteo(acta.trampasActivadas),
    especies: Array.isArray(acta.roedoresDetectados) ? textos(acta.roedoresDetectados) : [],
  };
}

function conUnidad(valor: unknown, unidad: string): string | null {
  const n = conteo(valor);
  return n === null ? null : `${n} ${unidad}`;
}

/** Marcadas de una lista; "Otros" se sustituye por el detalle escrito ("Otros: Pulgas") cuando consta. */
function opciones(valor: unknown, otro: unknown): string | null {
  const marcadas = Array.isArray(valor) ? textos(valor) : [];
  const detalle = texto(otro);
  const lista = marcadas.map((m) => (m === 'Otros' && detalle ? `Otros: ${detalle}` : m));
  return lista.length ? lista.join(', ') : null;
}

function dispositivosDe(titulo: string, valor: unknown): DispositivosInsectosPdf {
  return {
    titulo,
    filas: lista(valor).map((d) => ({
      codigo: texto(d.codigo),
      ubicacion: texto(d.ubicacion),
      estado: texto(d.estado),
      capturas: conteo(d.capturas),
    })),
  };
}

/**
 * Detalle propio del servicio (`detalleServicio` del formulario de campo: DSS, DSF, LRA, LTG). Solo lo registrado;
 * sin nada registrado devuelve `null`. Los nombres de campo son los de la app móvil.
 */
export function detalleServicioDesdePayload(valor: unknown): DetalleServicioPdf | null {
  if (!esRegistro(valor)) return null;
  const tipo = valor.tipo;
  let campos: Array<[string, string | null]>;
  let dispositivos: DispositivosInsectosPdf[] = [];
  switch (tipo) {
    case 'DSS':
      campos = [
        ['Volumen de solución', conUnidad(valor.volumenSolucionL, 'L')],
        ['Insecto objetivo', opciones(valor.insectosObjetivo, valor.insectoOtro)],
      ];
      dispositivos = [
        dispositivosDe('Trampas de luz', valor.trampasLuz),
        dispositivosDe('Estaciones de control de insectos', valor.estacionesInsectos),
      ].filter((d) => d.filas.length > 0);
      break;
    case 'DSF':
      campos = [
        ['Volumen de solución', conUnidad(valor.volumenSolucionL, 'L')],
        ['Objetivo de la desinfección', opciones(valor.objetivos, valor.objetivoOtro)],
      ];
      break;
    case 'LRA':
      campos = [
        ['Tipo de reservorio', texto(valor.tipoReservorio)],
        ['Ubicación', [texto(valor.ubicacion), texto(valor.piso) ? `piso ${texto(valor.piso)}` : null].filter(Boolean).join(', ') || null],
        ['Capacidad', conUnidad(valor.capacidadM3, 'm³')],
        ['EPP utilizado', opciones(valor.epp, null)],
        ['Herramientas y equipos', opciones(valor.herramientas, null)],
      ];
      break;
    case 'LTG':
      campos = [
        ['Capacidad de la trampa', conUnidad(valor.capacidadL, 'L')],
        ['EPP utilizado', opciones(valor.epp, null)],
        ['Herramientas', opciones(valor.herramientas, null)],
      ];
      break;
    default:
      return null;
  }
  const registrados = campos.flatMap(([etiqueta, v]) => (v ? [{ etiqueta, valor: v }] : []));
  if (registrados.length === 0 && dispositivos.length === 0) return null;
  return { tipo, campos: registrados, dispositivos };
}

/**
 * Registro del servicio para el informe (método, condiciones, diagnóstico, acciones, conformidad y certificado), del
 * último registro sincronizado de la inspección. Se copia por valor: lo que no se registró llega nulo o vacío.
 */
export function registroDesdeServicio(accion: string | null, payload: unknown): RegistroServicioPdf | null {
  if (!esRegistro(payload)) return null;
  const vacio = {
    metodos: [] as string[],
    condiciones: { temperatura: null, humedad: null, viento: null },
    diagnostico: { estadoGeneral: null, nivelInfestacion: null, hallazgos: [] as string[], detalle: null },
    acciones: [] as string[],
    areaTratadaM2: null,
    controlRoedores: null,
    certificado: { numero: null, vencimiento: null, entregado: null },
    detalle: null,
  };
  if (accion === 'REGISTRO_SERVICIO_CAMPO') {
    return {
      ...vacio,
      origen: 'CAMPO',
      metodos: textos(payload.metodos),
      condiciones: { temperatura: texto(payload.temperatura), humedad: texto(payload.humedad), viento: texto(payload.viento) },
      diagnostico: {
        estadoGeneral: texto(payload.estadoGeneral),
        nivelInfestacion: texto(payload.nivelInfestacion),
        hallazgos: textos(payload.hallazgos),
        detalle: texto(payload.hallazgosDetalle),
      },
      acciones: textos(payload.acciones),
      conformidad: {
        nombre: texto(payload.firmanteNombre),
        cargo: texto(payload.firmanteCargo),
        responsableNoDisponible: payload.responsableNoDisponible === true,
        motivo: null,
      },
      certificado: {
        numero: texto(payload.certificadoNumero),
        vencimiento: texto(payload.certificadoVencimiento),
        entregado: typeof payload.certificadoEntregado === 'boolean' ? payload.certificadoEntregado : null,
      },
      detalle: detalleServicioDesdePayload(payload.detalleServicio),
    };
  }
  if (accion === 'REGISTRO_SERVICIO_DRT') {
    const firmas = esRegistro(payload.firmas) ? payload.firmas : {};
    return {
      ...vacio,
      origen: 'DRT',
      areaTratadaM2: conteo(payload.areaTratadaM2),
      controlRoedores: controlRoedoresDe(payload),
      conformidad: {
        nombre: texto(firmas.clienteConformidadNombre),
        cargo: texto(firmas.clienteConformidadCargo),
        responsableNoDisponible: firmas.responsableNoDisponible === true,
        motivo: texto(firmas.motivoNoDisponible),
      },
    };
  }
  return null;
}
