import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Kysely, Selectable, sql } from 'kysely';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase, ServiciosContratadosTable } from '../../../database/types';
import {
  ACCIONES_REGISTRO_SERVICIO,
  anexosDesdeSnapshot,
  ClavesAnexo,
  contenidoDeRegistros,
  firmantesInternosDesdeRegistro,
  equiposDesdeSnapshot,
  insumosDeCatalogoSinRepetir,
  insumosDesdeSnapshot,
  insumosSinAnexosCongelados,
  insumosSinFichaCongelada,
  personalDesdeInspeccion,
  RegistroSincronizado,
} from '../../domain/contenido-pdf-inspeccion';
import { interpretarFirma, esImagenFirma } from '../../domain/firma-imagen';
import { imagenesDelReporteRoedores } from '../../domain/imagenes-reporte-roedores';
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
  FirmanteInterno,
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

/** El PDF lleva hasta 20 fotografías (sección 7). */
const MAX_FOTOS_PDF = 20;

/** Fecha y hora de captura en la hora de Perú (UTC-5, sin horario de verano), como se muestran en el PDF. */
function fechaHoraLima(capturada: Date): { fecha: string; hora: string } {
  const lima = new Date(capturada.getTime() - 5 * 60 * 60 * 1000).toISOString();
  return { fecha: lima.slice(0, 10), hora: lima.slice(11, 16) };
}

/** Datos de GAFER que aún no tienen columnas propias viven en `configuracion_sistema.parametros.empresa`. */
function empresaDe(parametros: Record<string, unknown> | undefined, resolucionSanitaria?: string | null): EmpresaPdf {
  const crudo = (parametros?.empresa ?? {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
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
  const logo = ((parametros?.empresa ?? {}) as Record<string, unknown>).logo;
  return typeof logo === 'string' && logo.trim() !== '' ? logo.trim() : null;
}

interface ContenidoPdf {
  servicios: ServicioPdf[];
  insumos: InsumoPdf[];
  personal: PersonalPdf[];
  anexos: AnexosPdf;
}

/** Columnas JSONB: el driver las entrega ya interpretadas, pero se aceptan también como texto. */
function jsonDe<T>(valor: unknown, porDefecto: T): T {
  if (typeof valor === 'string') {
    try {
      return JSON.parse(valor) as T;
    } catch {
      return porDefecto;
    }
  }
  return (valor ?? porDefecto) as T;
}

function datosServicio(s: Selectable<ServiciosContratadosTable>): Omit<ServicioPdf, 'equipos'> {
  return {
    tipoServicio: s.tipo_servicio,
    frecuencia: s.frecuencia,
    areaTotalM2: Number(s.area_total_m2),
    areaTratarM2: Number(s.area_tratar_m2),
  };
}

@Injectable()
export class KyselyDocumentoPdfDatos implements DocumentoPdfDatosPort {
  private readonly logger = new Logger(KyselyDocumentoPdfDatos.name);

  constructor(
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    @Inject(ALMACEN_PDF) private readonly almacen: AlmacenPdfPort,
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
      .where('c.informe_id', '=', informeId)
      .executeTakeFirst();
    if (!fila) return null;
    return { codigo: fila.codigo, vigenteHasta: fila.vigente_hasta, storageKey: fila.pdf_estado === 'GENERADO' ? fila.pdf_storage_key : null };
  }

  /**
   * Convierte el valor guardado (data URL o clave de almacenamiento) en bytes PNG/JPEG. Sin firma utilizable
   * devuelve `null`: el PDF muestra la marca de ausencia en vez de dibujar algo que no existe. También resuelve el logo
   * de la empresa (mismo formato).
   */
  private async resolverFirma(valor: string | null | undefined, origen: string, que = 'La firma'): Promise<Buffer | null> {
    const firma = interpretarFirma(valor);
    if (!firma) {
      if (valor?.trim()) this.logger.warn(`${que} (${origen}) no es una imagen PNG/JPEG válida: se omite`);
      return null;
    }
    if (firma.tipo === 'imagen') return firma.bytes;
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
      .select(['storage_key', 'mime_type', 'capturada_en'])
      .where('inspeccion_id', '=', inspeccionId)
      .where('tipo', '=', tipo)
      .orderBy('capturada_en')
      .orderBy('id')
      .execute();
  }

  /**
   * Firma del responsable del cliente: la guardada en el documento; si no hay, la última firma capturada en la
   * inspección del documento (sincronizada desde la app).
   */
  private async valorFirmaCliente(firmaDocumento: string | null, inspeccionId: string | null): Promise<string | null> {
    if (firmaDocumento?.trim()) return firmaDocumento;
    const firmas = await this.evidencias(inspeccionId, 'SIGNATURE');
    return firmas.length > 0 ? firmas[firmas.length - 1].storage_key : null;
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
    return { campo, ...contenidoDeRegistros(campo, drt) };
  }

  /** Firma del técnico encargado o del supervisor de campo, resuelta a imagen (requisito 18). */
  private async firmaInterna(firmante: FirmanteInterno | null, origen: string): Promise<FirmaInternaPdf | null> {
    if (!firmante) return null;
    return { firma: await this.resolverFirma(firmante.firma, origen), nombre: firmante.nombre, cargo: firmante.cargo };
  }

  /**
   * Fotos de la inspección del documento. Una foto que no sea PNG/JPEG se omite; una cuyo archivo aún no llegó al
   * almacenamiento se cuenta como pendiente (GAF-39).
   */
  private async fotos(inspeccionId: string | null): Promise<{ fotos: FotoPdf[]; pendientes: number }> {
    const fotos: FotoPdf[] = [];
    let pendientes = 0;
    for (const evidencia of await this.evidencias(inspeccionId, 'PHOTO')) {
      if (fotos.length >= MAX_FOTOS_PDF) break;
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
    return { fotos, pendientes };
  }

  /**
   * Documento vinculado a una inspección: insumos, equipos y personal tal como quedaron congelados al cierre y lo
   * registrado en campo (GAF-107, GAF-108). El catálogo actual solo completa la ficha de seguridad de snapshots
   * cerrados antes de que se congelara.
   */
  private async contenidoDeInspeccion(
    filasServicio: Selectable<ServiciosContratadosTable>[],
    inspeccion: { snapshot_catalogos: unknown; tecnicos_participantes: unknown },
  ): Promise<ContenidoPdf> {
    const snapshot = jsonDe<Record<string, unknown>>(inspeccion.snapshot_catalogos, {});
    const tecnicos = jsonDe<Array<{ nombre: string }>>(inspeccion.tecnicos_participantes, []);
    const sinFicha = insumosSinFichaCongelada(snapshot);
    const sinAnexos = insumosSinAnexosCongelados(snapshot);
    const delCatalogo = [...new Set([...sinFicha, ...sinAnexos])];
    const fichas = delCatalogo.length
      ? await this.db
          .selectFrom('insumos')
          .select(['id', 'categoria_toxicologica', 'antidoto', 'periodo_reingreso', 'ficha_tecnica_key', 'hoja_msds_key', 'resolucion_key'])
          .where('id', 'in', delCatalogo)
          .execute()
      : [];
    const fichasPorId = new Map(
      fichas.map((f) => [f.id, { categoriaToxicologica: f.categoria_toxicologica, antidoto: f.antidoto, periodoReingreso: f.periodo_reingreso }]),
    );
    // Snapshots cerrados antes de GAF-50: las claves de los anexos salen del catálogo actual.
    const clavesPorId = new Map<string, ClavesAnexo>(
      fichas.map((f) => [f.id, { FICHA_TECNICA: f.ficha_tecnica_key, HOJA_MSDS: f.hoja_msds_key, RESOLUCION: f.resolucion_key }]),
    );
    const equipos = equiposDesdeSnapshot(snapshot);
    return {
      servicios: filasServicio.map((s) => ({ ...datosServicio(s), equipos })),
      insumos: insumosDesdeSnapshot(snapshot, fichasPorId),
      personal: personalDesdeInspeccion(snapshot, Array.isArray(tecnicos) ? tecnicos : []),
      anexos: { conInspeccion: true, insumos: anexosDesdeSnapshot(snapshot, clavesPorId) },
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
      // Sin inspección no hay insumos consumidos: no se adjuntan anexos (decisión C14).
      anexos: { conInspeccion: false, insumos: [] },
    };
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
      ])
      .where('d.id', '=', documentoId)
      .executeTakeFirst();
    if (!doc) return null;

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

    const [personalAprobador, firmaDirector, firmaCliente, fotos, registroServicio, logoEmpresa] = await Promise.all([
      aprobacion
        ? this.db.selectFrom('personal').select(['nombres', 'apellidos']).where('usuario', '=', aprobacion.actor_usuario).executeTakeFirst()
        : undefined,
      this.resolverFirma(doc.firma_director?.trim() ? doc.firma_director : config?.director_firma, 'Director Técnico'),
      this.valorFirmaCliente(doc.firma_cliente, doc.inspeccion_id).then((valor) =>
        this.resolverFirma(valor, 'responsable del cliente'),
      ),
      this.fotos(doc.inspeccion_id),
      this.registrosDelServicio(doc.inspeccion_id),
      this.resolverFirma(valorLogoEmpresa(config?.parametros), 'configuración del sistema', 'El logo de la empresa'),
    ]);
    const firmantes = firmantesInternosDesdeRegistro(registroServicio.campo?.accion ?? null, registroServicio.campo?.payload);
    const [firmaTecnico, firmaSupervisor] = await Promise.all([
      this.firmaInterna(firmantes.tecnico, 'técnico encargado'),
      this.firmaInterna(firmantes.supervisor, 'supervisor de campo'),
    ]);
    const datosAprobacion: AprobacionPdf | null = aprobacion
      ? {
          usuario: aprobacion.actor_usuario,
          nombre: personalAprobador ? `${personalAprobador.nombres} ${personalAprobador.apellidos}` : null,
          cargo: aprobacion.actor_rol,
          fecha: aprobacion.created_at.toISOString(),
        }
      : null;

    const inspeccion = doc.inspeccion_id
      ? await this.db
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
          .where('id', '=', doc.inspeccion_id)
          .executeTakeFirst()
      : undefined;

    // Servicios de la sede; si el documento viene de una inspección, solo el servicio inspeccionado.
    let consultaServicios = this.db.selectFrom('servicios_contratados').selectAll().orderBy('created_at').orderBy('id');
    if (inspeccion) consultaServicios = consultaServicios.where('id', '=', inspeccion.servicio_id);
    else if (doc.proyecto_id) consultaServicios = consultaServicios.where('proyecto_id', '=', doc.proyecto_id).where('estado', '=', 'ACTIVO');
    const filasServicio = doc.proyecto_id || inspeccion ? await consultaServicios.execute() : [];

    const { servicios, insumos, personal, anexos } = inspeccion
      ? await this.contenidoDeInspeccion(filasServicio, inspeccion)
      : await this.contenidoDeCatalogo(filasServicio);

    // GAF-63: un reporte de roedores lleva los datos del mapa congelados al crearlo, no el mapa vivo.
    const reporteRoedores = doc.tipo === 'REPORTE' && this.reportesRoedores ? await this.reportesRoedores.buscar(doc.id) : null;
    const imagenesPlanos =
      reporteRoedores && this.lector ? await imagenesDelReporteRoedores(reporteRoedores, this.lector, (m) => this.logger.warn(m)) : {};

    // Certificado de saneamiento: el CERTIFICADO lleva sus datos congelados; el INFORME, el certificado emitido sobre él.
    const certificado = doc.tipo === 'CERTIFICADO' && this.certificados ? await this.certificados.buscar(doc.id) : null;
    const certificadoAnexo = doc.tipo === 'INFORME' ? await this.certificadoDelInforme(doc.id) : null;

    const datosInspeccion: InspeccionPdf | null = inspeccion
      ? { codigo: inspeccion.codigo_inspeccion, fechaEjecucion: inspeccion.fecha_ejecucion, horaInicio: inspeccion.hora_inicio, horaFin: inspeccion.hora_fin }
      : null;

    return {
      documento: { id: doc.id, tipo: doc.tipo, codigo: doc.codigo, numeroCorrelativo: doc.numero_correlativo, estado: doc.estado, fecha: doc.fecha },
      empresa: { ...empresaDe(config?.parametros, config?.resolucion_sanitaria), logo: logoEmpresa },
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
      personal,
      observaciones: registroServicio.observaciones,
      inspeccion: datosInspeccion,
      registro: registroServicio.registro,
      aprobacion: datosAprobacion,
      firmaCliente,
      ...(firmaTecnico || firmaSupervisor ? { firmasInternas: { tecnico: firmaTecnico, supervisor: firmaSupervisor } } : {}),
      fotos: fotos.fotos,
      fotosPendientes: fotos.pendientes,
      anexos,
      reporteRoedores,
      imagenesPlanos,
      certificado,
      certificadoAnexo,
    };
  }
}
