import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Kysely, Selectable, sql } from 'kysely';
import { codigoDocumentoVisible, MAX_FOTOS_PDF_INFORME } from '@gafer/contracts';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase, ServiciosContratadosTable } from '../../../database/types';
import { priorizarFotosReporteRoedores } from '../../../mapa-murino/domain/fotos-reporte-roedores';
import {
  ACCIONES_REGISTRO_SERVICIO,
  anexosConInsumoDesdeSnapshot,
  type AnexoConInsumo,
  ClavesAnexo,
  conEtiquetasHistoricas,
  contenidoDeRegistros,
  equiposDesdeSnapshot,
  insumosDeCatalogoSinRepetir,
  insumosDesdeSnapshot,
  insumosSinAnexosCongelados,
  insumosSinFichaCongelada,
  personalDesdeInspeccion,
  RegistroSincronizado,
} from '../../domain/contenido-pdf-inspeccion';
import { codigoAsignado } from '../../domain/documento';
import { interpretarFirma, esImagenFirma } from '../../domain/firma-imagen';
import { imagenesAnterioresDelReporteRoedores, imagenesDelReporteRoedores } from '../../domain/imagenes-reporte-roedores';
import { accionesCorrectivasPendientes, textosCumplidos, type AccionCorrectivaPendiente } from '../../domain/reporte-roedores-programa';
import { informeDeLaInspeccion, inspeccionDelReporte as inspeccionCongeladaDelReporte } from './kysely-reporte-roedores';
import {
  ALMACEN_PDF,
  AlmacenPdfPort,
  AnexosPdf,
  AprobacionPdf,
  CertificadoAnexoPdf,
  DatosInformePdf,
  DocumentoPdfDatosPort,
  EmpresaPdf,
  FirmaInternaPdf,
  FotoPdf,
  InspeccionPdf,
  InsumoPdf,
  LECTOR_ANEXOS,
  LectorAnexosPort,
  PersonalPdf,
  ServicioPdf,
} from '../../domain/ports/pdf.ports';
import { REPORTE_ROEDORES_REPOSITORY, ReporteRoedoresRepository } from '../../domain/ports/reporte-roedores.port';
import { CERTIFICADO_REPOSITORY, CertificadoRepository } from '../../domain/ports/certificado.port';
import type { DatosContenidoInformePort, FirmaInformeResuelta } from '../../domain/ports/contenido-informe.port';
import { EVIDENCIAS_INSPECCION, EvidenciaRegistrada, EvidenciasInspeccionPort } from '../../domain/ports/evidencias-inspeccion.port';
import { proyectarContenidoInforme, resolverFirmasInforme } from '../../domain/contenido-informe';
import { aplicarCorrecciones, type BaseContenidoInforme, type CorreccionesContenido } from '../../domain/correccion-contenido';
import type { BaseContenidoInformePort } from '../../domain/ports/correccion-contenido.port';
import type { AnexosInformePort } from '../../domain/ports/seleccion-pdf.port';
import { aplicarSeleccionAnexos, SELECCION_POR_DEFECTO, type SeleccionPdf } from '../../domain/seleccion-pdf';
import { seleccionDeFila } from './kysely-seleccion-pdf';

/** El PDF lleva hasta 20 fotografías (panel fotográfico, Spec §6.1). */
const MAX_FOTOS_PDF = MAX_FOTOS_PDF_INFORME;
/** Spec §6.2: el Reporte de Inspección de Roedores lleva hasta 12 fotos. */
const MAX_FOTOS_REPORTE_ROEDORES = 12;

/** Fecha y hora de captura en la hora de Perú (UTC-5, sin horario de verano), como se muestran en el PDF. */
function fechaHoraLima(capturada: Date): { fecha: string; hora: string } {
  const lima = new Date(capturada.getTime() - 5 * 60 * 60 * 1000).toISOString();
  return { fecha: lima.slice(0, 10), hora: lima.slice(11, 16) };
}

function texto(valor: unknown): string | null {
  return typeof valor === 'string' ? valor.trim() || null : null;
}

/** Datos de GAFER que aún no tienen columnas propias viven en `configuracion_sistema.parametros.empresa`. */
function empresaDe(parametros: Record<string, unknown> | undefined, resolucionSanitaria?: string | null): EmpresaPdf {
  const crudo = (parametros?.empresa ?? {}) as Record<string, unknown>;
  return {
    razonSocial: texto(crudo.razonSocial),
    ruc: texto(crudo.ruc),
    direccion: texto(crudo.direccion),
    telefono: texto(crudo.telefono),
    resolucionSanitaria: texto(resolucionSanitaria),
  };
}

/** Logo propio configurado en `parametros.empresa.logo` (data URL PNG/JPEG o clave de almacenamiento), si hay. */
function valorLogoEmpresa(parametros: Record<string, unknown> | undefined): string | null {
  return texto((parametros?.empresa as Record<string, unknown> | undefined)?.logo);
}

interface ContenidoPdf {
  servicios: ServicioPdf[];
  insumos: InsumoPdf[];
  personal: PersonalPdf[];
  anexos: AnexosPdf;
}

function firmaInterna(resuelta: FirmaInformeResuelta | undefined): FirmaInternaPdf | null {
  if (!resuelta?.firmante) return null;
  return { firma: resuelta.bytes, nombre: resuelta.firmante.nombre, cargo: resuelta.firmante.cargo };
}

/** Columnas JSONB: el driver las entrega ya interpretadas, pero se aceptan también como texto. */
function jsonDe<T>(valor: unknown, porDefecto: T): T {
  if (typeof valor === 'string') {
    try {
      return (JSON.parse(valor) ?? porDefecto) as T;
    } catch {
      return porDefecto;
    }
  }
  return (valor ?? porDefecto) as T;
}

/** Las descripciones de las fotos se sincronizan en el formulario de campo y en el acta DRT. */
function textosDeFotos(...registros: Array<RegistroSincronizado | null>): Map<string, string[]> {
  const porId = new Map<string, string[]>();
  for (const registro of registros) {
    const fotos = (registro?.payload as { fotos?: unknown } | null | undefined)?.fotos;
    if (!Array.isArray(fotos)) continue;
    for (const foto of fotos) {
      if (typeof foto?.id !== 'string') continue;
      const textos = [texto(foto.descripcion), texto(foto.nombre)].filter((valor): valor is string => valor !== null);
      porId.set(foto.id, [...(porId.get(foto.id) ?? []), ...textos]);
    }
  }
  return porId;
}

function datosServicio(s: Selectable<ServiciosContratadosTable>): Omit<ServicioPdf, 'equipos'> {
  return {
    tipoServicio: s.tipo_servicio,
    frecuencia: s.frecuencia,
    areaTotalM2: s.area_total_m2 == null ? null : Number(s.area_total_m2),
    areaTratarM2: s.area_tratar_m2 == null ? null : Number(s.area_tratar_m2),
  };
}

function datosInspeccionDe(fila: {
  codigo_inspeccion: string;
  fecha_ejecucion: string;
  hora_inicio: string | null;
  hora_fin: string | null;
}): InspeccionPdf {
  return { codigo: fila.codigo_inspeccion, fechaEjecucion: fila.fecha_ejecucion, horaInicio: fila.hora_inicio, horaFin: fila.hora_fin };
}

@Injectable()
export class KyselyDocumentoPdfDatos implements DocumentoPdfDatosPort, DatosContenidoInformePort, BaseContenidoInformePort, AnexosInformePort {
  private readonly logger = new Logger(KyselyDocumentoPdfDatos.name);

  constructor(
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    @Inject(ALMACEN_PDF) private readonly almacen: AlmacenPdfPort,
    @Inject(EVIDENCIAS_INSPECCION) private readonly evidenciasInspeccion: EvidenciasInspeccionPort,
    @Optional() @Inject(REPORTE_ROEDORES_REPOSITORY) private readonly reportesRoedores?: ReporteRoedoresRepository,
    // GAF-101: la imagen de fondo de los planos del reporte de roedores se lee con el mismo tope por partes que los anexos.
    @Optional() @Inject(LECTOR_ANEXOS) private readonly lector?: LectorAnexosPort,
    @Optional() @Inject(CERTIFICADO_REPOSITORY) private readonly certificados?: CertificadoRepository,
  ) {}

  /** Certificado de saneamiento emitido sobre el informe, con la clave de su PDF si ya está emitido. */
  private async certificadoDelInforme(informeId: string): Promise<CertificadoAnexoPdf | null> {
    const fila = await this.db
      .selectFrom('certificados_saneamiento as c')
      .innerJoin('documentos as d', 'd.id', 'c.documento_id')
      .select(['d.codigo', 'd.pdf_estado', 'd.pdf_storage_key', sql<string>`to_char(c.vigente_hasta, 'YYYY-MM-DD')`.as('vigente_hasta')])
      .where('d.informe_certificado_id', '=', informeId)
      .where('d.estado', '!=', 'ANULADO')
      .executeTakeFirst();
    if (!fila) return null;
    return { codigo: codigoAsignado(fila.codigo, informeId), vigenteHasta: fila.vigente_hasta, storageKey: fila.pdf_estado === 'GENERADO' ? fila.pdf_storage_key : null };
  }

  /**
   * Convierte el valor guardado (data URL o clave de almacenamiento) en bytes PNG/JPEG. Sin firma utilizable
   * devuelve `null`: el PDF muestra la marca de ausencia en vez de dibujar algo que no existe. También resuelve el logo
   * de la empresa (mismo formato).
   */
  private async resolverFirma(
    valor: string | null | undefined,
    origen: string,
    que = 'La firma',
    permiteClave?: (clave: string) => boolean,
  ): Promise<Buffer | null> {
    const firma = interpretarFirma(valor);
    if (!firma) {
      if (valor?.trim()) this.logger.warn(`${que} (${origen}) no es una imagen PNG/JPEG válida: se omite`);
      return null;
    }
    if (firma.tipo === 'imagen') return firma.bytes;
    if (permiteClave && !permiteClave(firma.clave)) return null;
    const bytes = await this.almacen.obtener(firma.clave);
    if (!bytes || !esImagenFirma(bytes)) {
      this.logger.warn(`${que} (${origen}) ${bytes ? 'no es una imagen PNG/JPEG válida' : 'no existe en el almacenamiento'}: se omite`);
      return null;
    }
    return bytes;
  }

  /** Evidencias de la inspección del documento, de la más antigua a la más reciente. */
  private async evidencias(inspeccionId: string | null, tipo: 'PHOTO' | 'SIGNATURE') {
    if (!inspeccionId) return [];
    return this.db
      .selectFrom('inspecciones_evidencias')
      .select(['id', 'storage_key', 'mime_type', 'capturada_en'])
      .where('inspeccion_id', '=', inspeccionId)
      .where('tipo', '=', tipo)
      .orderBy('capturada_en')
      .orderBy('id')
      .execute();
  }

  /**
   * Último registro del servicio sincronizado (acta DRT o formulario de campo). La auditoría de la inspección es la
   * fuente de verdad de lo que llegó desde la app; el catálogo de textos no se consulta. De él salen la sección 6
   * (GAF-109) y lo registrado en campo (método, condiciones, diagnóstico, acciones, conformidad).
   */
  private async ultimoRegistro(
    inspeccionId: string | null,
    accion: (typeof ACCIONES_REGISTRO_SERVICIO)[number],
  ): Promise<RegistroSincronizado | null> {
    if (!inspeccionId) return null;
    const ultimo = await this.db
      .selectFrom('inspecciones_auditoria')
      .select(['accion', 'payload_nuevo'])
      .where('inspeccion_id', '=', inspeccionId)
      .where('accion', '=', accion)
      // Manda la marca del dispositivo: un reintento de un acta vieja llega después, pero no la reemplaza.
      .orderBy(sql`payload_nuevo->>'clienteTimestamp' DESC NULLS LAST`)
      .orderBy('server_received_at', 'desc')
      .limit(1)
      .executeTakeFirst();
    return ultimo ? { accion: ultimo.accion, payload: jsonDe<unknown>(ultimo.payload_nuevo, null) } : null;
  }

  /** Último formulario de campo y última acta DRT sincronizados (un servicio DRT envía ambos). */
  private async registrosDelServicio(inspeccionId: string | null) {
    const [campo, drt] = await Promise.all([
      this.ultimoRegistro(inspeccionId, 'REGISTRO_SERVICIO_CAMPO'),
      this.ultimoRegistro(inspeccionId, 'REGISTRO_SERVICIO_DRT'),
    ]);
    return { campo, drt, ...contenidoDeRegistros(campo, drt) };
  }

  private async inspeccionParaInforme(inspeccionId: string) {
    return this.db
      .selectFrom('inspecciones')
      .select([
        'codigo_inspeccion',
        'hora_inicio',
        'hora_fin',
        'tecnicos_participantes',
        'snapshot_catalogos',
        'servicio_id',
        sql<string>`to_char(fecha_ejecucion, 'YYYY-MM-DD')`.as('fecha_ejecucion'),
      ])
      .where('id', '=', inspeccionId)
      .executeTakeFirst();
  }

  /** Correcciones del Administrador o el Supervisor sobre lo registrado en campo (Spec §4); `{}` si no hay. */
  private async correccionesDe(documentoId: string): Promise<CorreccionesContenido> {
    const fila = await this.db
      .selectFrom('documentos_contenido_corregido')
      .select('correcciones')
      .where('documento_id', '=', documentoId)
      .executeTakeFirst();
    return jsonDe<CorreccionesContenido>(fila?.correcciones, {});
  }

  /** Anexos y fotografías elegidos para el PDF (Spec §4, §6.1, §9); sin fila, lo de siempre. */
  private async seleccionDe(documentoId: string): Promise<SeleccionPdf> {
    const fila = await this.db
      .selectFrom('documentos_seleccion_pdf')
      .select(['anexos_excluidos', 'fotos', 'incluir_licencia_sanitaria'])
      .where('documento_id', '=', documentoId)
      .executeTakeFirst();
    return seleccionDeFila(fila);
  }

  /**
   * Anexos de los insumos que imprimiría el PDF: los del snapshot con las correcciones del contenido aplicadas. Un
   * snapshot anterior a GAF-50 toma las claves del catálogo actual.
   */
  async anexosDelInforme(documentoId: string, inspeccionId: string): Promise<AnexoConInsumo[]> {
    const [inspeccion, correcciones] = await Promise.all([this.inspeccionParaInforme(inspeccionId), this.correccionesDe(documentoId)]);
    const { snapshot } = aplicarCorrecciones({
      snapshot: jsonDe<Record<string, unknown>>(inspeccion?.snapshot_catalogos, {}),
      registro: null,
      observaciones: { observaciones: [], recomendaciones: [] },
      tecnicos: [],
    }, correcciones);
    const { clavesPorId } = await this.fichasDelCatalogo(snapshot);
    return anexosConInsumoDesdeSnapshot(snapshot, clavesPorId);
  }

  /** Ficha de seguridad y claves de anexos del catálogo actual, solo para insumos de snapshots que no las congelaron. */
  private async fichasDelCatalogo(snapshot: Record<string, unknown>) {
    const delCatalogo = [...new Set([...insumosSinFichaCongelada(snapshot), ...insumosSinAnexosCongelados(snapshot)])];
    const fichas = delCatalogo.length
      ? await this.db
          .selectFrom('insumos')
          .select(['id', 'categoria_toxicologica', 'antidoto', 'periodo_reingreso', 'ficha_tecnica_key', 'hoja_msds_key', 'resolucion_key'])
          .where('id', 'in', delCatalogo)
          .execute()
      : [];
    return {
      fichasPorId: new Map(
        fichas.map((f) => [f.id, { categoriaToxicologica: f.categoria_toxicologica, antidoto: f.antidoto, periodoReingreso: f.periodo_reingreso }]),
      ),
      // Snapshots cerrados antes de GAF-50: las claves de los anexos salen del catálogo actual.
      clavesPorId: new Map<string, ClavesAnexo>(
        fichas.map((f) => [f.id, { FICHA_TECNICA: f.ficha_tecnica_key, HOJA_MSDS: f.hoja_msds_key, RESOLUCION: f.resolucion_key }]),
      ),
    };
  }

  /** Lo registrado en campo de la inspección, sin correcciones. */
  async baseContenido(inspeccionId: string): Promise<BaseContenidoInforme> {
    const [inspeccion, { registro, observaciones }] = await Promise.all([
      this.inspeccionParaInforme(inspeccionId),
      this.registrosDelServicio(inspeccionId),
    ]);
    const tecnicos = jsonDe<Array<{ id?: string; nombre: string }>>(inspeccion?.tecnicos_participantes, []);
    return {
      snapshot: jsonDe<Record<string, unknown>>(inspeccion?.snapshot_catalogos, {}),
      registro,
      observaciones,
      tecnicos: Array.isArray(tecnicos) ? tecnicos : [],
    };
  }

  async documentoParaContenido(id: string) {
    return this.db.selectFrom('documentos').select(['inspeccion_id', 'firma_cliente']).where('id', '=', id).executeTakeFirst();
  }

  async reporteParaContenido(id: string) {
    const reporte = (await this.reportesRoedores?.buscar(id)) ?? null;
    if (!reporte) return null;
    const { inspeccionId, documentoCorregido } = await this.inspeccionDelReporte(reporte);
    return { reporte, inspeccionId, informeId: documentoCorregido };
  }

  async accionesDelReporte(id: string, inspeccionId: string, recomendaciones: readonly string[]) {
    const fila = await this.db
      .selectFrom('documentos as d')
      .innerJoin('clientes as c', 'c.id', 'd.cliente_id')
      .select(sql<unknown>`c.campos_extra -> 'recomendacionesCumplidas'`.as('cumplidas'))
      .where('d.id', '=', id)
      .executeTakeFirst();
    return this.accionesPendientes(inspeccionId, recomendaciones, fila?.cumplidas);
  }

  async cargarContenido(inspeccionId: string, firmaCliente: string | null, evidencias: readonly EvidenciaRegistrada[], documentoId?: string) {
    const [inspeccion, registros, correcciones] = await Promise.all([
      this.inspeccionParaInforme(inspeccionId),
      this.registrosDelServicio(inspeccionId),
      documentoId ? this.correccionesDe(documentoId) : {},
    ]);
    const { campo, drt } = registros;
    const tecnicos = jsonDe<Array<{ nombre: string }>>(inspeccion?.tecnicos_participantes, []);
    const { snapshot, registro, observaciones } = aplicarCorrecciones({
      snapshot: jsonDe<Record<string, unknown>>(inspeccion?.snapshot_catalogos, {}),
      registro: registros.registro,
      observaciones: registros.observaciones,
      tecnicos,
    }, correcciones);
    const servicio = inspeccion
      ? await this.db.selectFrom('servicios_contratados').selectAll().where('id', '=', inspeccion.servicio_id).executeTakeFirst()
      : undefined;
    const [planos, registrosEstacion, firmas] = await Promise.all([
      drt && servicio
        ? this.db.selectFrom('planos').select(['id', 'nombre']).where('proyecto_id', '=', servicio.proyecto_id).execute()
        : [],
      drt ? this.db.selectFrom('inspecciones_auditoria').select('payload_nuevo')
        .where('inspeccion_id', '=', inspeccionId).where('accion', 'in', ['REGISTRO_ESTACION', 'ACTUALIZACION_ESTACION'])
        .orderBy('server_received_at', 'desc').orderBy('id', 'desc').execute() : [],
      this.resolverFirmas(inspeccionId, firmaCliente, campo, registro?.conformidad.responsableNoDisponible === true, evidencias),
    ]);
    return {
      contenido: proyectarContenidoInforme(
        inspeccion ? datosInspeccionDe(inspeccion) : null,
        servicio ? datosServicio(servicio) : null,
        snapshot,
        tecnicos,
        registro,
        observaciones,
        drt?.payload,
        {
          planos: new Map(planos.map(({ id, nombre }) => [id, nombre])),
          registrosEstacion: registrosEstacion.map((r) => jsonDe(r.payload_nuevo, null)),
        },
      ),
      firmas,
    };
  }

  async firmasParaContenido(inspeccionId: string, firmaCliente: string | null, evidencias: readonly EvidenciaRegistrada[]) {
    const { campo, registro } = await this.registrosDelServicio(inspeccionId);
    return this.resolverFirmas(inspeccionId, firmaCliente, campo, registro?.conformidad.responsableNoDisponible === true, evidencias);
  }

  private resolverFirmas(
    inspeccionId: string | null,
    firmaCliente: string | null,
    campo: RegistroSincronizado | null,
    responsableNoDisponible: boolean,
    evidencias: readonly EvidenciaRegistrada[],
  ) {
    return resolverFirmasInforme(inspeccionId, firmaCliente, campo, responsableNoDisponible, evidencias,
      (valor, origen, permiteClave) => this.resolverFirma(valor, origen, 'La firma', permiteClave));
  }

  /**
   * Fotos del panel fotográfico. Con selección (Spec §6.1), las elegidas en su orden; sin ella, las primeras 20 por orden
   * de captura. El reporte de roedores prioriza las incidencias antes de limitar a 12. Una foto que no sea PNG/JPEG
   * se omite; una cuyo archivo aún no llegó al almacenamiento se cuenta como
   * pendiente (GAF-39).
   */
  private async fotos(
    inspeccionId: string | null,
    seleccion: SeleccionPdf,
    textosReporte?: ReadonlyMap<string, readonly string[]>,
  ): Promise<{ fotos: FotoPdf[]; pendientes: number; registradas: number }> {
    const maximo = textosReporte ? MAX_FOTOS_REPORTE_ROEDORES : MAX_FOTOS_PDF;
    const fotos: FotoPdf[] = [];
    let pendientes = 0;
    const registradas = await this.evidencias(inspeccionId, 'PHOTO');
    const candidatas = seleccion.fotos === null
      ? registradas
      : seleccion.fotos.flatMap((id) => registradas.filter((e) => e.id === id)).slice(0, maximo);
    const elegidas = textosReporte
      ? priorizarFotosReporteRoedores(candidatas, (foto) => textosReporte.get(foto.id) ?? [])
      : candidatas;
    for (const evidencia of elegidas) {
      if (fotos.length >= maximo) break;
      const imagen = await this.almacen.obtener(evidencia.storage_key);
      if (!imagen) {
        this.logger.warn(`La foto ${evidencia.storage_key} aún no llegó al almacenamiento: queda pendiente`);
        pendientes++;
        continue;
      }
      if (!esImagenFirma(imagen)) {
        this.logger.warn(`La foto ${evidencia.storage_key} no es una imagen PNG/JPEG válida: se omite`);
        continue;
      }
      fotos.push({ imagen, ...fechaHoraLima(new Date(evidencia.capturada_en)) });
    }
    return { fotos, pendientes, registradas: registradas.length };
  }

  /**
   * Documento vinculado a una inspección: insumos, equipos y personal tal como quedaron congelados al cierre y lo
   * registrado en campo (GAF-107, GAF-108). El catálogo actual completa la ficha de seguridad y las claves
   * de anexos que faltan en snapshots antiguos.
   */
  private async contenidoDeInspeccion(
    filasServicio: Selectable<ServiciosContratadosTable>[],
    inspeccion: { snapshot_catalogos: unknown; tecnicos_participantes: unknown },
    seleccion: SeleccionPdf,
  ): Promise<ContenidoPdf> {
    const snapshot = jsonDe<Record<string, unknown>>(inspeccion.snapshot_catalogos, {});
    const tecnicos = jsonDe<Array<{ nombre: string }>>(inspeccion.tecnicos_participantes, []);
    const { fichasPorId, clavesPorId } = await this.fichasDelCatalogo(snapshot);
    const equipos = equiposDesdeSnapshot(snapshot);
    return {
      servicios: filasServicio.map((s) => ({ ...datosServicio(s), equipos })),
      insumos: insumosDesdeSnapshot(snapshot, fichasPorId),
      personal: personalDesdeInspeccion(snapshot, Array.isArray(tecnicos) ? tecnicos : []),
      // Spec §9: los anexos que el Administrador o el Supervisor quitó quedan marcados y no se adjuntan.
      anexos: { conInspeccion: true, insumos: aplicarSeleccionAnexos(anexosConInsumoDesdeSnapshot(snapshot, clavesPorId), seleccion) },
    };
  }

  /**
   * Documento sin inspección: lo autorizado en los servicios activos del proyecto según el catálogo actual (no hay
   * registro de campo que mostrar). Un insumo autorizado por varios servicios aparece una sola vez; sin personal.
   */
  private async contenidoDeCatalogo(filasServicio: Selectable<ServiciosContratadosTable>[]): Promise<ContenidoPdf> {
    const idsInsumo = [...new Set(filasServicio.flatMap((s) => s.insumos_autorizados))];
    const idsEquipo = [...new Set(filasServicio.flatMap((s) => s.equipos_autorizados))];
    const insumos = idsInsumo.length ? await this.db.selectFrom('insumos').selectAll().where('id', 'in', idsInsumo).execute() : [];
    const equipos = idsEquipo.length ? await this.db.selectFrom('equipos').select(['id', 'nombre', 'codigo_interno']).where('id', 'in', idsEquipo).execute() : [];
    const porServicio = filasServicio.map((s) =>
      s.insumos_autorizados.flatMap((id) => {
        const i = insumos.find((x) => x.id === id);
        return i
          ? [
              {
                id,
                producto: i.nombre_comercial,
                principioActivo: i.principio_activo,
                registroDigesa: i.registro_digesa,
                concentracion: i.concentracion,
                presentacion: i.presentacion,
                categoriaToxicologica: i.categoria_toxicologica,
                antidoto: i.antidoto,
                periodoReingreso: i.periodo_reingreso,
              },
            ]
          : [];
      }),
    );
    return {
      servicios: filasServicio.map((s) => ({
        ...datosServicio(s),
        equipos: s.equipos_autorizados.flatMap((id) => {
          const e = equipos.find((x) => x.id === id);
          return e ? [`${e.nombre} (${e.codigo_interno})`] : [];
        }),
      })),
      insumos: insumosDeCatalogoSinRepetir(porServicio).map(({ id, ...insumo }) => {
        void id;
        return insumo;
      }),
      personal: [],
      // Sin inspección no se adjuntan anexos de insumos consumidos (decisión C14).
      anexos: { conInspeccion: false, insumos: [] },
    };
  }

  /**
   * Reporte de roedores (spec §6.2): no tiene inspección propia; su contenido de campo (técnicos, hora, condiciones,
   * personal, observaciones, fotos, firma del técnico) sale de la inspección de su visita, congelada al crearlo (o, en
   * los reportes anteriores, buscada por la visita). Las correcciones de la revisión son las del informe de esa
   * inspección, para que el reporte diga lo mismo que el informe aprobado.
   */
  private async inspeccionDelReporte(reporte: NonNullable<DatosInformePdf['reporteRoedores']>) {
    const inspeccionId = await inspeccionCongeladaDelReporte(this.db, reporte);
    if (!inspeccionId) return { inspeccionId: null, documentoCorregido: null };
    const informe = await informeDeLaInspeccion(this.db, inspeccionId);
    return { inspeccionId, documentoCorregido: informe?.id ?? null };
  }

  /**
   * Acciones correctivas pendientes del cliente (§10.2): recomendaciones de la visita del reporte que ya se habían
   * dado en inspecciones anteriores del mismo servicio contratado (regla en `accionesCorrectivasPendientes`).
   */
  private async accionesPendientes(inspeccionId: string, actuales: readonly string[], marcas: unknown): Promise<AccionCorrectivaPendiente[]> {
    const actual = await this.db
      .selectFrom('inspecciones')
      .select(['servicio_id', sql<string>`to_char(fecha_ejecucion, 'YYYY-MM-DD')`.as('fecha')])
      .where('id', '=', inspeccionId)
      .executeTakeFirst();
    if (!actual || actuales.length === 0) return [];
    const { rows } = await sql<{ inspeccion_id: string; fecha: string; accion: string; payload_nuevo: unknown }>`
      SELECT DISTINCT ON (a.inspeccion_id, a.accion) a.inspeccion_id, to_char(i.fecha_ejecucion, 'YYYY-MM-DD') AS fecha, a.accion, a.payload_nuevo
        FROM inspecciones i
        JOIN inspecciones_auditoria a ON a.inspeccion_id = i.id
       WHERE i.servicio_id = ${actual.servicio_id}
         AND i.id <> ${inspeccionId}
         AND i.fecha_ejecucion < ${actual.fecha}::date
         AND i.estado IN ('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO')
         AND a.accion IN ('REGISTRO_SERVICIO_CAMPO', 'REGISTRO_SERVICIO_DRT')
       ORDER BY a.inspeccion_id, a.accion, a.payload_nuevo->>'clienteTimestamp' DESC NULLS LAST, a.server_received_at DESC
    `.execute(this.db);
    const porInspeccion = new Map<string, { fecha: string; campo: RegistroSincronizado | null; drt: RegistroSincronizado | null }>();
    for (const fila of rows) {
      const actualizada = porInspeccion.get(fila.inspeccion_id) ?? { fecha: fila.fecha, campo: null, drt: null };
      const registro = { accion: fila.accion, payload: jsonDe<unknown>(fila.payload_nuevo, null) };
      if (fila.accion === 'REGISTRO_SERVICIO_CAMPO') actualizada.campo = registro;
      else actualizada.drt = registro;
      porInspeccion.set(fila.inspeccion_id, actualizada);
    }
    const anteriores = [...porInspeccion.values()].map(({ fecha, campo, drt }) => ({
      fecha,
      recomendaciones: contenidoDeRegistros(campo, drt).observaciones.recomendaciones,
    }));
    return accionesCorrectivasPendientes(actuales, anteriores, textosCumplidos(marcas));
  }

  async cargar(documentoId: string): Promise<DatosInformePdf | null> {
    const doc = await this.db
      .selectFrom('documentos as d')
      .innerJoin('clientes as c', 'c.id', 'd.cliente_id')
      .select([
        'd.id',
        'd.tipo',
        'd.codigo',
        'd.numero_correlativo',
        'd.estado',
        'd.proyecto_id',
        'd.inspeccion_id',
        'd.firma_cliente',
        'd.firma_director',
        sql<string>`to_char(d.fecha, 'YYYY-MM-DD')`.as('fecha'),
        'c.razon_social',
        'c.ruc',
        'c.direccion_fiscal',
        'c.giro_negocio',
        'c.contacto_nombre',
        'c.contacto_cargo',
        'c.contacto_telefono',
        sql<unknown>`c.campos_extra -> 'recomendacionesCumplidas'`.as('recomendaciones_cumplidas'),
      ])
      .where('d.id', '=', documentoId)
      .executeTakeFirst();
    if (!doc) return null;

    // GAF-63: un reporte de roedores lleva los datos del mapa congelados al crearlo, no el mapa vivo.
    const reporteRoedores = doc.tipo === 'REPORTE' && this.reportesRoedores ? await this.reportesRoedores.buscar(doc.id) : null;
    // Spec §6.2: el reporte de roedores toma lo registrado en campo de la inspección de su visita.
    const delReporte = reporteRoedores ? await this.inspeccionDelReporte(reporteRoedores) : null;
    const inspeccionId = delReporte ? delReporte.inspeccionId : doc.inspeccion_id;
    const documentoCorregido = delReporte ? delReporte.documentoCorregido : doc.inspeccion_id ? doc.id : null;

    const [config, sede, aprobacion] = await Promise.all([
      this.db
        .selectFrom('configuracion_sistema')
        .select(['director_nombre', 'director_cip', 'director_firma', 'resolucion_sanitaria', 'parametros']).where('id', '=', 'global').executeTakeFirst(),
      doc.proyecto_id ? this.db.selectFrom('proyectos').selectAll().where('id', '=', doc.proyecto_id).executeTakeFirst() : undefined,
      this.db
        .selectFrom('documentos_transiciones')
        .select(['actor_usuario', 'actor_rol', 'created_at'])
        .where('documento_id', '=', documentoId)
        .where('estado_nuevo', '=', 'APROBADO')
        .orderBy('created_at', 'desc')
        .executeTakeFirst(),
    ]);

    const seleccion = doc.inspeccion_id && doc.tipo === 'INFORME' ? await this.seleccionDe(doc.id) : SELECCION_POR_DEFECTO;
    const leyendoRegistro = this.registrosDelServicio(inspeccionId);
    const [personalAprobador, firmaDirector, registradas, fotos, registroServicio, logoEmpresa] = await Promise.all([
      aprobacion
        ? this.db.selectFrom('personal').select(['nombres', 'apellidos']).where('usuario', '=', aprobacion.actor_usuario).executeTakeFirst()
        : undefined,
      this.resolverFirma(doc.firma_director?.trim() ? doc.firma_director : config?.director_firma, 'Director Técnico'),
      inspeccionId ? this.evidenciasInspeccion.listar(inspeccionId) : [],
      reporteRoedores
        ? leyendoRegistro.then(({ campo, drt }) => this.fotos(inspeccionId, seleccion, textosDeFotos(campo, drt)))
        : this.fotos(inspeccionId, seleccion),
      leyendoRegistro,
      this.resolverFirma(valorLogoEmpresa(config?.parametros), 'configuración del sistema', 'El logo de la empresa'),
    ]);
    const [cliente, tecnico, supervisor] = await this.resolverFirmas(
      inspeccionId, doc.firma_cliente, registroServicio.campo,
      registroServicio.registro?.conformidad.responsableNoDisponible === true, registradas,
    );
    const firmaTecnico = firmaInterna(tecnico);
    const firmaSupervisor = firmaInterna(supervisor);
    const datosAprobacion: AprobacionPdf | null = aprobacion
      ? {
          usuario: aprobacion.actor_usuario,
          nombre: personalAprobador ? `${personalAprobador.nombres} ${personalAprobador.apellidos}` : null,
          cargo: aprobacion.actor_rol,
          fecha: aprobacion.created_at.toISOString(),
        }
      : null;

    const inspeccionLeida = inspeccionId ? await this.inspeccionParaInforme(inspeccionId) : undefined;
    // Spec §4: el PDF imprime lo registrado en campo con las correcciones de la revisión encima.
    const corregido = aplicarCorrecciones({
      snapshot: jsonDe<Record<string, unknown>>(inspeccionLeida?.snapshot_catalogos, {}),
      registro: registroServicio.registro,
      observaciones: registroServicio.observaciones,
      tecnicos: [],
    }, documentoCorregido ? await this.correccionesDe(documentoCorregido) : {});
    const inspeccion = inspeccionLeida && { ...inspeccionLeida, snapshot_catalogos: corregido.snapshot };

    // Servicios de la sede; si el documento viene de una inspección, solo el servicio inspeccionado.
    let consultaServicios = this.db.selectFrom('servicios_contratados').selectAll().orderBy('created_at').orderBy('id');
    if (inspeccion) consultaServicios = consultaServicios.where('id', '=', inspeccion.servicio_id);
    else if (doc.proyecto_id) consultaServicios = consultaServicios.where('proyecto_id', '=', doc.proyecto_id).where('estado', '=', 'ACTIVO');
    const filasServicio = doc.proyecto_id || inspeccion ? await consultaServicios.execute() : [];

    const { servicios, insumos, personal, anexos } = inspeccion
      ? await this.contenidoDeInspeccion(filasServicio, inspeccion, seleccion)
      : await this.contenidoDeCatalogo(filasServicio);

    const avisar = (m: string) => this.logger.warn(m);
    const imagenesPlanos = reporteRoedores && this.lector ? await imagenesDelReporteRoedores(reporteRoedores, this.lector, avisar) : {};
    const imagenesPlanosAnteriores =
      reporteRoedores && this.lector ? await imagenesAnterioresDelReporteRoedores(reporteRoedores, this.lector, avisar, imagenesPlanos) : {};
    const accionesPendientes = reporteRoedores && inspeccionId ? await this.accionesPendientes(inspeccionId, corregido.observaciones.recomendaciones, doc.recomendaciones_cumplidas) : [];

    // Certificado de saneamiento: el CERTIFICADO lleva sus datos congelados; el INFORME, el certificado emitido sobre él.
    const certificado = doc.tipo === 'CERTIFICADO' && this.certificados ? await this.certificados.buscar(doc.id) : null;
    const certificadoAnexo = doc.tipo === 'INFORME' ? await this.certificadoDelInforme(doc.id) : null;

    return {
      // El PDF definitivo solo se genera aprobado, ya con número (spec §9; lo exige `GenerarPdfDocumentoUseCase`). Leer los
      // datos antes de aprobar no falla: el código dice que aún no tiene número.
      documento: { id: doc.id, tipo: doc.tipo, codigo: codigoDocumentoVisible(doc.codigo), numeroCorrelativo: doc.numero_correlativo, estado: doc.estado, fecha: doc.fecha },
      empresa: {
        // El resumen de anexos muestra la licencia si recibe su número o la clave de su archivo.
        ...empresaDe(config?.parametros, seleccion.incluirLicenciaSanitaria ? config?.resolucion_sanitaria : null),
        logo: logoEmpresa,
      },
      director: { nombre: config?.director_nombre ?? '', cip: config?.director_cip ?? '', firma: firmaDirector },
      cliente: {
        razonSocial: doc.razon_social,
        ruc: doc.ruc,
        direccionFiscal: doc.direccion_fiscal,
        giroNegocio: doc.giro_negocio,
        contactoNombre: doc.contacto_nombre,
        contactoCargo: doc.contacto_cargo,
        contactoTelefono: doc.contacto_telefono,
      },
      sede: sede
        ? {
            nombre: sede.nombre,
            direccion: sede.direccion_sede,
            distrito: sede.distrito,
            provincia: sede.provincia,
            departamento: sede.departamento,
            contactoNombre: sede.contacto_nombre,
            contactoCargo: sede.contacto_cargo,
          }
        : null,
      servicios,
      insumos,
      sinAplicacion: insumos.length === 0 && Boolean(inspeccion) && corregido.snapshot.sinAplicacion === true,
      personal,
      observaciones: corregido.observaciones,
      inspeccion: inspeccion ? datosInspeccionDe(inspeccion) : null,
      // §13: el tipo de cebo con el texto congelado al cerrar, no con la etiqueta editada después.
      registro: conEtiquetasHistoricas(corregido.registro, corregido.snapshot),
      aprobacion: datosAprobacion,
      firmaCliente: cliente?.bytes ?? null,
      ...(firmaTecnico || firmaSupervisor ? { firmasInternas: { tecnico: firmaTecnico, supervisor: firmaSupervisor } } : {}),
      fotos: fotos.fotos,
      fotosPendientes: fotos.pendientes,
      origenFotos: seleccion.fotos === null ? 'CAPTURA' : 'SELECCION',
      fotosRegistradas: fotos.registradas,
      anexos: {
        ...anexos,
        resolucionSanitariaKey: seleccion.incluirLicenciaSanitaria
          ? texto((config?.parametros?.empresa as Record<string, unknown> | undefined)?.resolucionSanitariaKey)
          : null,
      },
      reporteRoedores,
      imagenesPlanos,
      ...(reporteRoedores ? { imagenesPlanosAnteriores, accionesPendientes } : {}),
      certificado,
      certificadoAnexo,
    };
  }
}
