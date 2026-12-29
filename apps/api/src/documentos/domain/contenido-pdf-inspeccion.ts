/**
 * Contenido del PDF que sale de la inspección vinculada al documento (GAF-107, GAF-108).
 * El PDF refleja lo congelado al cierre (`snapshot_catalogos`) y lo registrado en campo.
 * El catálogo actual completa la ficha de seguridad y las claves de anexos que faltan en snapshots antiguos.
 */
import type {
  AnexoInsumoPdf,
  ControlRoedoresPdf,
  DetalleServicioPdf,
  DispositivosInsectosPdf,
  FirmanteInterno,
  InsumoPdf,
  PersonalPdf,
  RegistroServicioPdf,
  TipoAnexoInsumo,
} from './ports/pdf.ports';

import {
  BloqueFormularioSchema,
  etiquetaHistorica,
  nombreUnidadMedida,
  textoValorCampo,
  type EtiquetasCongeladas,
  type ValorCampo,
} from '@gafer/contracts';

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

function medidaDe(insumo: Registro): { cantidad: number | null; unidad: string | null } {
  const cantidad = insumo.cantidadUtilizada;
  return {
    cantidad: typeof cantidad === 'number' && Number.isFinite(cantidad) ? cantidad : null,
    unidad: texto(insumo.unidad) ?? texto(insumo.unidadMedida),
  };
}

/** Datos del consumo congelado comunes al PDF y a la revisión. */
export function consumosDesdeSnapshot(snapshot: unknown) {
  return lista(esRegistro(snapshot) ? snapshot.insumos : null).map((insumo) => ({
    insumo,
    nombre: texto(insumo.nombreHistorico),
    principioActivo: texto(insumo.principioActivo),
    registroDigesa: texto(insumo.registroDigesa),
    concentracion: texto(insumo.concentracion),
    lote: texto(insumo.lote),
    dosis: texto(insumo.dosisAplicada),
    vencimiento: texto(insumo.vencimiento),
    zonas: texto(insumo.zonas),
    ...medidaDe(insumo),
  }));
}

/** Insumos aplicados en la inspección, uno por consumo registrado. */
export function insumosDesdeSnapshot(snapshot: Registro, fichasCatalogo?: ReadonlyMap<string, FichaSeguridadInsumo>): InsumoPdf[] {
  return consumosDesdeSnapshot(snapshot).map(({ insumo, nombre, principioActivo, registroDigesa, concentracion, cantidad, unidad, ...datos }) => {
    const fichaCatalogo = typeof insumo.insumoId === 'string' ? fichasCatalogo?.get(insumo.insumoId) : undefined;
    const ficha = Object.fromEntries(
      CAMPOS_FICHA.map((campo) => [campo, campo in insumo ? texto(insumo[campo]) : (fichaCatalogo?.[campo] ?? null)]),
    ) as unknown as FichaSeguridadInsumo;
    return {
      producto: nombre ?? '',
      principioActivo: principioActivo ?? '',
      registroDigesa: registroDigesa ?? '',
      concentracion: concentracion ?? '',
      presentacion: texto(insumo.presentacion) ?? '',
      ...ficha,
      ...datos,
      cantidad: cantidad === null ? null : unidad === null ? String(cantidad) : `${cantidad} ${nombreUnidadMedida(unidad, cantidad)}`,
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

/** Anexos de un insumo consumido y el id del insumo (`null` en registros antiguos sin id). */
export interface AnexoConInsumo {
  insumoId: string | null;
  anexo: AnexoInsumoPdf;
}

/**
 * Anexos de los insumos consumidos en la inspección (decisión C14): cada insumo una sola vez, en el orden del primer
 * consumo, con las claves congeladas al cierre. Un snapshot anterior a GAF-50 toma las claves del catálogo actual.
 */
export function anexosConInsumoDesdeSnapshot(snapshot: Registro, clavesCatalogo?: ReadonlyMap<string, ClavesAnexo>): AnexoConInsumo[] {
  const vistos = new Set<string>();
  const anexos: AnexoConInsumo[] = [];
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
    anexos.push({ insumoId: id, anexo: { producto: texto(insumo.nombreHistorico) ?? '', registroDigesa: texto(insumo.registroDigesa) ?? '', claves } });
  }
  return anexos;
}

/** Los anexos de `anexosConInsumoDesdeSnapshot`, sin el id del insumo. */
export function anexosDesdeSnapshot(snapshot: Registro, clavesCatalogo?: ReadonlyMap<string, ClavesAnexo>): AnexoInsumoPdf[] {
  return anexosConInsumoDesdeSnapshot(snapshot, clavesCatalogo).map(({ anexo }) => anexo);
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

/**
 * Personal congelado al cierre (con su cargo, y DNI y rol si se registraron en campo); si no se congeló, los técnicos
 * participantes de la inspección.
 */
export function personalDesdeInspeccion(snapshot: Registro, tecnicos: ReadonlyArray<{ id?: string; nombre: string }>): PersonalPdf[] {
  const congelado = lista(snapshot.personal).flatMap((p): PersonalPdf[] => {
    const nombre = texto(p.nombreCompleto) ?? [texto(p.nombres), texto(p.apellidos)].filter(Boolean).join(' ');
    if (!nombre) return [];
    const dni = texto(p.dni);
    const rol = texto(p.rol);
    return [{ nombre, cargo: texto(p.cargo) ?? 'TECNICO_OPERADOR', ...(dni ? { dni } : {}), ...(rol ? { rol } : {}) }];
  });
  if (congelado.length > 0) return congelado;
  return lista(tecnicos).flatMap((t) => {
    const nombre = texto(t.nombre);
    return nombre ? [{ nombre, cargo: 'TECNICO_OPERADOR' }] : [];
  });
}

/** Planilla del mismo envío del acta DRT que aporta los totales del informe. */
export function estacionesDesdeActa(
  acta: unknown,
  planos?: ReadonlyMap<string, string>,
  registros: readonly unknown[] = [],
) {
  const porNumero = new Map<number, Registro[]>();
  for (const registro of lista(registros)) {
    const numero = conteo(registro.numeroEstacion);
    if (numero === null) continue;
    const candidatos = porNumero.get(numero) ?? [];
    candidatos.push(registro);
    porNumero.set(numero, candidatos);
  }
  return lista(esRegistro(acta) ? acta.planillaEstaciones : null).map((estacion) => {
    const numero = conteo(estacion.numero);
    const planoActa = texto(estacion.planoId);
    const id = texto(estacion.estacionId);
    const candidatos = numero === null ? [] : porNumero.get(numero) ?? [];
    const registro = id ? candidatos.find((r) => r.estacionId === id && (!planoActa || r.planoId === planoActa))
      : planoActa ? candidatos.find((r) => r.planoId === planoActa)
      : ubicacionUnivoca(candidatos);
    const planoId = planoActa ?? texto(registro?.planoId);
    return {
      numero,
      plano: texto(estacion.planoNombre ?? estacion.nombrePlano ?? estacion.plano)
        ?? texto(registro?.planoNombre ?? registro?.nombrePlano ?? registro?.plano)
        ?? (planoId ? texto(planos?.get(planoId)) : null),
      zona: texto(estacion.zona) ?? texto(registro?.zona),
      tipo: texto(estacion.tipoDispositivo) ?? texto(estacion.tipoEstacion) ?? texto(estacion.tipoCebo),
      estado: texto(estacion.estado) ?? texto(estacion.estadoFisico),
      consumoGramos: conteo(estacion.consumoGramos),
      repuestoGramos: conteo(estacion.cantidadReposicion) ?? conteo(estacion.repuestoGramos),
      observacion: texto(estacion.observaciones) ?? texto(estacion.observacion),
    };
  });
}

/** Los registros vienen del más reciente al más antiguo. Un número ambiguo no identifica un plano. */
function ubicacionUnivoca(registros: Registro[]): Registro | undefined {
  const ubicados = registros.filter((r) => texto(r.planoId) ?? texto(r.planoNombre ?? r.nombrePlano ?? r.plano) ?? texto(r.zona));
  const ubicaciones = new Set(ubicados.map((r) => texto(r.planoId) ?? texto(r.planoNombre ?? r.nombrePlano ?? r.plano) ?? texto(r.zona)));
  return ubicaciones.size === 1 ? ubicados[0] : undefined;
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
  /** Observaciones del cliente escritas en Conformidad (requisito 15). Ausente si no hay. */
  observacionesCliente?: string;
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
    const delCliente = texto(payload.observacionesCliente);
    return {
      observaciones: textos(payload.observaciones, payload.observacionesLibre),
      recomendaciones: textos(payload.recomendaciones),
      ...(delCliente ? { observacionesCliente: delCliente } : {}),
    };
  }
  return { observaciones: [], recomendaciones: [] };
}

/** Fecha-hora ISO válida; otro valor = no consta. */
function fechaHora(valor: unknown): string | null {
  const t = texto(valor);
  return t && !Number.isNaN(Date.parse(t)) && /^\d{4}-\d{2}-\d{2}T/.test(t) ? t : null;
}

function lotesDe(valor: unknown): Array<{ lote: string; vencimiento: string | null }> {
  return lista(valor).flatMap((l) => {
    const lote = texto(l.lote);
    return lote ? [{ lote, vencimiento: texto(l.vencimiento) }] : [];
  });
}

function capturasDe(valor: unknown): Array<{ especie: string; cantidad: number }> {
  return lista(valor).flatMap((c) => {
    const especie = texto(c.especie);
    const cantidad = conteo(c.cantidad);
    return especie && cantidad !== null ? [{ especie, cantidad }] : [];
  });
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
    ...opcional('tipoCeboOtro', texto(acta.tipoCeboOtro)),
    ...opcional('componenteActivo', texto(acta.componenteActivo)),
    ...opcionalLista('lotes', lotesDe(acta.lotes)),
    ...opcionalLista('capturas', capturasDe(acta.capturasPorEspecie)),
  };
}

/** `{ [clave]: valor }` solo si el valor consta: los informes anteriores no cambian de forma. */
function opcional<K extends string, V>(clave: K, valor: V | null): Partial<Record<K, V>> {
  return valor === null ? {} : ({ [clave]: valor } as Record<K, V>);
}

function opcionalLista<K extends string, V>(clave: K, valor: V[]): Partial<Record<K, V[]>> {
  return valor.length === 0 ? {} : ({ [clave]: valor } as Record<K, V[]>);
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
        ...opcional('tipoInfestacion', texto(payload.tipoInfestacion)),
        hallazgos: textos(payload.hallazgos),
        ...opcionalLista('hallazgosZona', hallazgosZonaDe(payload.hallazgosZona, textos(payload.hallazgos))),
        detalle: texto(payload.hallazgosDetalle),
      },
      acciones: textos(payload.acciones),
      ...opcionalLista('camposPersonalizados', camposPersonalizadosDe(payload.camposPersonalizados)),
      conformidad: {
        nombre: texto(payload.firmanteNombre),
        cargo: texto(payload.firmanteCargo),
        responsableNoDisponible: payload.responsableNoDisponible === true,
        motivo: texto(payload.motivoNoDisponible),
        ...opcional('firmadoEn', fechaHora(payload.firmaClienteEn)),
      },
      ...opcional('areas', texto(payload.areas)),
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
        ...opcional('firmadoEn', fechaHora(firmas.firmadoEn)),
      },
      ...opcional('areas', texto(payload.areas)),
    };
  }
  return null;
}

/** §4.12 — zona de cada hallazgo marcado; los hallazgos ya desmarcados y las zonas en blanco no se imprimen. */
function hallazgosZonaDe(valor: unknown, marcados: string[]): Array<{ hallazgo: string; zona: string }> {
  return lista(valor).flatMap((h) => {
    const hallazgo = texto(h.hallazgo);
    const zona = texto(h.zona);
    return hallazgo && zona && marcados.includes(hallazgo) ? [{ hallazgo, zona }] : [];
  });
}

/**
 * §4.5 — valores de los campos que agregó el Administrador, con la etiqueta congelada en el registro: cambiar la
 * definición después no altera este informe. Un campo sin respuesta no se imprime.
 */
function camposPersonalizadosDe(valor: unknown): NonNullable<RegistroServicioPdf['camposPersonalizados']> {
  return lista(valor).flatMap((c) => {
    const bloque = BloqueFormularioSchema.safeParse(c.bloque);
    const etiqueta = texto(c.etiqueta);
    const crudo = c.valor;
    const valido = ['string', 'number', 'boolean'].includes(typeof crudo) || crudo === null;
    const redactado = valido ? textoValorCampo(crudo as ValorCampo) : '';
    return bloque.success && etiqueta && redactado ? [{ bloque: bloque.data, etiqueta, valor: redactado }] : [];
  });
}

/**
 * §13 — completa los textos de códigos fijos (tipo de cebo) con la etiqueta congelada en el snapshot al cerrar. Una
 * inspección cerrada antes de congelarlas usa la etiqueta de fábrica, que es la que se mostraba entonces: editar la
 * etiqueta en Mantenimiento nunca cambia un documento ya registrado.
 */
export function conEtiquetasHistoricas(registro: RegistroServicioPdf | null, snapshot: Registro): RegistroServicioPdf | null {
  const control = registro?.controlRoedores;
  if (!registro || !control?.tipoCebo) return registro;
  const congeladas = (esRegistro(snapshot.etiquetas) ? snapshot.etiquetas : null) as EtiquetasCongeladas | null;
  return {
    ...registro,
    controlRoedores: { ...control, tipoCeboEtiqueta: etiquetaHistorica(congeladas, 'tipos-cebo', control.tipoCebo) },
  };
}

/** Último registro sincronizado de un tipo (acción y payload). */
export interface RegistroSincronizado {
  accion: string | null;
  payload: unknown;
}

/**
 * Un servicio DRT sincroniza el formulario de campo y el acta DRT. El informe toma lo general (método, diagnóstico,
 * conformidad, observaciones del catálogo) del formulario de campo y el control de roedores y el área tratada del acta,
 * para que ninguno de los dos se pierda según cuál llegó último. Con un solo registro, se usa ese.
 */
export function contenidoDeRegistros(
  campo: RegistroSincronizado | null,
  drt: RegistroSincronizado | null,
): { observaciones: ObservacionesInforme; registro: RegistroServicioPdf | null } {
  const deCampo = campo ? registroDesdeServicio(campo.accion, campo.payload) : null;
  const deDrt = drt ? registroDesdeServicio(drt.accion, drt.payload) : null;
  if (!deCampo || !deDrt || !campo) {
    const unico = deCampo ? campo : deDrt ? drt : null;
    return {
      observaciones: unico ? observacionesDesdeRegistro(unico.accion, unico.payload) : { observaciones: [], recomendaciones: [] },
      registro: deCampo ?? deDrt,
    };
  }
  const observaciones = observacionesDesdeRegistro(campo.accion, campo.payload);
  const delClienteActa = esRegistro(drt?.payload) ? texto(drt.payload.observacionesCliente) : null;
  const observacionesCliente = observaciones.observacionesCliente ?? delClienteActa;
  const firmadoEn = deCampo.conformidad.firmadoEn ?? deDrt.conformidad.firmadoEn;
  const areas = deCampo.areas ?? deDrt.areas;
  return {
    observaciones: { ...observaciones, ...opcional('observacionesCliente', observacionesCliente ?? null) },
    registro: {
      ...deCampo,
      areaTratadaM2: deDrt.areaTratadaM2,
      controlRoedores: deDrt.controlRoedores,
      conformidad: {
        ...deCampo.conformidad,
        motivo: deCampo.conformidad.motivo ?? deDrt.conformidad.motivo,
        ...opcional('firmadoEn', firmadoEn ?? null),
      },
      ...opcional('areas', areas ?? null),
    },
  };
}

function esCargoSupervisorCampo(cargo: string | null): boolean {
  return (cargo ?? '').toLowerCase().startsWith('supervisor');
}

/**
 * Técnico encargado y supervisor de campo con su firma, del registro del formulario de campo (requisito 18). El nombre
 * sale del personal registrado: el primer integrante con cargo Técnico (o el primero) y el primero con cargo Supervisor.
 */
export function firmantesInternosDesdeRegistro(
  accion: string | null,
  payload: unknown,
): { tecnico: FirmanteInterno | null; supervisor: FirmanteInterno | null } {
  if (accion !== 'REGISTRO_SERVICIO_CAMPO' || !esRegistro(payload)) return { tecnico: null, supervisor: null };
  const detalle = lista(payload.personalDetalle).map((p) => ({ nombre: texto(p.nombre), cargo: texto(p.cargo) }));
  const integrantes = detalle.length > 0 ? detalle : textos(payload.personal).map((nombre) => ({ nombre, cargo: null }));
  const tecnico = integrantes.find((i) => i.cargo === 'Técnico') ?? integrantes.find((i) => !esCargoSupervisorCampo(i.cargo)) ?? integrantes[0];
  const supervisor = integrantes.find((i) => esCargoSupervisorCampo(i.cargo));
  const firmaTecnico = texto(payload.firmaTecnico);
  const firmaSupervisor = texto(payload.firmaSupervisor);
  return {
    tecnico: firmaTecnico || tecnico ? { firma: firmaTecnico, nombre: tecnico?.nombre ?? null, cargo: tecnico?.cargo ?? null } : null,
    supervisor: firmaSupervisor || supervisor ? { firma: firmaSupervisor, nombre: supervisor?.nombre ?? null, cargo: supervisor?.cargo ?? null } : null,
  };
}
