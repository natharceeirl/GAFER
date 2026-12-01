import { Inject, Injectable, Logger } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { interpretarFirma, esImagenFirma } from '../../domain/firma-imagen';
import {
  ALMACEN_PDF,
  AlmacenPdfPort,
  AprobacionPdf,
  DatosInformePdf,
  DocumentoPdfDatosPort,
  EmpresaPdf,
  FotoPdf,
  InspeccionPdf,
  PersonalPdf,
  ServicioPdf,
} from '../../domain/ports/pdf.ports';

/** El PDF lleva hasta 20 fotografías (sección 7). */
const MAX_FOTOS_PDF = 20;

/** Fecha y hora de captura en la hora de Perú (UTC-5, sin horario de verano), como se muestran en el PDF. */
function fechaHoraLima(capturada: Date): { fecha: string; hora: string } {
  const lima = new Date(capturada.getTime() - 5 * 60 * 60 * 1000).toISOString();
  return { fecha: lima.slice(0, 10), hora: lima.slice(11, 16) };
}

/** Datos de GAFER que aún no tienen columnas propias viven en `configuracion_sistema.parametros.empresa`. */
function empresaDe(parametros: Record<string, unknown> | undefined): EmpresaPdf {
  const crudo = (parametros?.empresa ?? {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
  return {
    razonSocial: texto(crudo.razonSocial),
    ruc: texto(crudo.ruc),
    direccion: texto(crudo.direccion),
    telefono: texto(crudo.telefono),
  };
}

@Injectable()
export class KyselyDocumentoPdfDatos implements DocumentoPdfDatosPort {
  private readonly logger = new Logger(KyselyDocumentoPdfDatos.name);

  constructor(
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    @Inject(ALMACEN_PDF) private readonly almacen: AlmacenPdfPort,
  ) {}

  /**
   * Convierte el valor guardado (data URL o clave de almacenamiento) en bytes PNG/JPEG. Sin firma utilizable
   * devuelve `null`: el PDF muestra la marca de ausencia en vez de dibujar algo que no existe.
   */
  private async resolverFirma(valor: string | null | undefined, origen: string): Promise<Buffer | null> {
    const firma = interpretarFirma(valor);
    if (!firma) {
      if (valor?.trim()) this.logger.warn(`La firma (${origen}) no es una imagen PNG/JPEG válida: se omite`);
      return null;
    }
    if (firma.tipo === 'imagen') return firma.bytes;
    const bytes = await this.almacen.obtener(firma.clave);
    if (!bytes || !esImagenFirma(bytes)) {
      this.logger.warn(`La firma (${origen}) ${bytes ? 'no es una imagen PNG/JPEG válida' : 'no existe en el almacenamiento'}: se omite`);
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

  /** Fotos de la inspección del documento. Una foto ausente en el almacenamiento o que no sea PNG/JPEG se omite. */
  private async fotos(inspeccionId: string | null): Promise<FotoPdf[]> {
    const fotos: FotoPdf[] = [];
    for (const evidencia of await this.evidencias(inspeccionId, 'PHOTO')) {
      if (fotos.length >= MAX_FOTOS_PDF) break;
      const imagen = await this.almacen.obtener(evidencia.storage_key);
      if (!imagen || !esImagenFirma(imagen)) {
        this.logger.warn(`La foto ${evidencia.storage_key} ${imagen ? 'no es una imagen PNG/JPEG válida' : 'no existe en el almacenamiento'}: se omite`);
        continue;
      }
      fotos.push({ imagen, ...fechaHoraLima(new Date(evidencia.capturada_en)) });
    }
    return fotos;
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
      this.db.selectFrom('configuracion_sistema').select(['director_nombre', 'director_cip', 'director_firma', 'parametros']).where('id', '=', 'global').executeTakeFirst(),
      doc.proyecto_id ? this.db.selectFrom('proyectos').selectAll().where('id', '=', doc.proyecto_id).executeTakeFirst() : undefined,
      this.db
        .selectFrom('documentos_transiciones')
        .select(['actor_usuario', 'actor_rol', 'created_at'])
        .where('documento_id', '=', documentoId)
        .where('estado_nuevo', '=', 'APROBADO')
        .orderBy('created_at', 'desc')
        .executeTakeFirst(),
    ]);

    const [personalAprobador, firmaDirector, firmaCliente, fotos] = await Promise.all([
      aprobacion
        ? this.db.selectFrom('personal').select(['nombres', 'apellidos']).where('usuario', '=', aprobacion.actor_usuario).executeTakeFirst()
        : undefined,
      this.resolverFirma(doc.firma_director?.trim() ? doc.firma_director : config?.director_firma, 'Director Técnico'),
      this.valorFirmaCliente(doc.firma_cliente, doc.inspeccion_id).then((valor) =>
        this.resolverFirma(valor, 'responsable del cliente'),
      ),
      this.fotos(doc.inspeccion_id),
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

    const idsInsumo = [...new Set(filasServicio.flatMap((s) => s.insumos_autorizados))];
    const idsEquipo = [...new Set(filasServicio.flatMap((s) => s.equipos_autorizados))];
    const insumos = idsInsumo.length ? await this.db.selectFrom('insumos').selectAll().where('id', 'in', idsInsumo).execute() : [];
    const equipos = idsEquipo.length ? await this.db.selectFrom('equipos').select(['id', 'nombre', 'codigo_interno']).where('id', 'in', idsEquipo).execute() : [];

    const servicios: ServicioPdf[] = filasServicio.map((s) => ({
      tipoServicio: s.tipo_servicio,
      frecuencia: s.frecuencia,
      areaTotalM2: Number(s.area_total_m2),
      areaTratarM2: Number(s.area_tratar_m2),
      insumos: s.insumos_autorizados.flatMap((id) => {
        const i = insumos.find((x) => x.id === id);
        return i
          ? [
              {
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
      equipos: s.equipos_autorizados.flatMap((id) => {
        const e = equipos.find((x) => x.id === id);
        return e ? [`${e.nombre} (${e.codigo_interno})`] : [];
      }),
    }));

    const personal: PersonalPdf[] = (inspeccion?.tecnicos_participantes ?? []).map((t) => ({ nombre: t.nombre, cargo: 'Técnico Operador' }));
    const datosInspeccion: InspeccionPdf | null = inspeccion
      ? { codigo: inspeccion.codigo_inspeccion, fechaEjecucion: inspeccion.fecha_ejecucion, horaInicio: inspeccion.hora_inicio, horaFin: inspeccion.hora_fin }
      : null;

    return {
      documento: { id: doc.id, tipo: doc.tipo, codigo: doc.codigo, numeroCorrelativo: doc.numero_correlativo, estado: doc.estado, fecha: doc.fecha },
      empresa: empresaDe(config?.parametros),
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
      personal,
      inspeccion: datosInspeccion,
      aprobacion: datosAprobacion,
      firmaCliente,
      fotos,
    };
  }
}
