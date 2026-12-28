import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { DatosInformePdf as DatosInformePdfApi, FotoPdf, InsumoPdf, RegistroServicioPdf } from '@gafer/api';
import { ETIQUETAS_CATEGORIA_TOXICOLOGICA, type CategoriaToxicologica } from '@gafer/contracts';
import { anexoCertificado, certificadoDeConformidad, certificadoEntregadoTexto } from './anexo-certificado';
import { abrirLogo, cargarLogoGafer, dibujarLogo, type LogoAbierto } from './logo-gafer';

type Doc = InstanceType<typeof PDFDocument>;
type ServicioPdf = DatosInformePdfApi['servicios'][number];
type DatosInformePdf = Omit<DatosInformePdfApi, 'servicios'> & {
  servicios: Array<Omit<ServicioPdf, 'areaTotalM2' | 'areaTratarM2'> & {
    areaTotalM2?: number | null;
    areaTratarM2?: number | null;
  }>;
};

const ANCHO_PAGINA = 595.28;
const ALTO_PAGINA = 841.89;
const MARGEN = 48;
/** Espacio reservado arriba para el membrete que se repite en cada hoja. */
const MARGEN_SUPERIOR = 98;
const ANCHO_UTIL = ANCHO_PAGINA - MARGEN * 2;
const BAJO_MARGEN = ALTO_PAGINA - 62;
const COLOR_TEXTO = '#1f2933';
const COLOR_SUAVE = '#5f6b7a';
const COLOR_LINEA = '#b8c2cc';
const COLOR_FONDO = '#eef2f6';
const COLOR_ACENTO = '#1f4e5f';
const NO_CONFIGURADO = 'No configurado';
const SIN_DATO = '—';
const FOTOS_POR_HOJA = 4;
const MAX_FOTOS = 20;

const TITULOS: Record<string, string> = {
  INFORME: 'INFORME DE SERVICIO',
  REPORTE: 'REPORTE DE INSPECCIÓN',
  CERTIFICADO: 'CERTIFICADO',
};

/** Servicios en el orden del modelo de GAFER: desinfección, desinsectación, desratización. */
const SERVICIOS: Array<{ codigo: string; nombre: string }> = [
  { codigo: 'DSF', nombre: 'Desinfección' },
  { codigo: 'DSS', nombre: 'Desinsectación' },
  { codigo: 'DRT', nombre: 'Desratización' },
];

/** Catálogo completo de los 7 tipos de servicio para portada, resumen y tabla de trabajos. */
const TODOS_LOS_SERVICIOS: Array<{ codigo: string; nombre: string }> = [
  ...SERVICIOS,
  { codigo: 'LRA', nombre: 'Limpieza de reservorios de agua potable' },
  { codigo: 'LTG', nombre: 'Limpieza de trampas de grasa' },
  { codigo: 'LTS', nombre: 'Limpieza de tanques sépticos' },
  { codigo: 'LAM', nombre: 'Limpieza de ambientes' },
];

const FRECUENCIAS: Record<string, string> = {
  DIARIA: 'Diaria',
  PUNTUAL: 'Puntual',
  SEMANAL: 'Semanal',
  DECADAL: 'Cada 10 días',
  QUINCENAL: 'Quincenal',
  MENSUAL: 'Mensual',
  BIMESTRAL: 'Bimestral',
  TRIMESTRAL: 'Trimestral',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
};

const CARGOS: Record<string, string> = {
  SUPERVISOR: 'Supervisor de Operaciones',
  ADMINISTRADOR: 'Administrador',
  TECNICO_OPERADOR: 'Técnico Operador',
};

const ACTIVIDADES_DRT: Record<string, string> = {
  EVALUACION: 'Evaluación',
  INSTALACION: 'Instalación',
  MONITOREO: 'Monitoreo',
  EMERGENCIA: 'Emergencia',
};

const CEBOS_DRT: Record<string, string> = {
  BLOQUE_5G: 'Bloque de 5 g',
  BLOQUE_10G: 'Bloque de 10 g',
  PELLETS: 'Pellets',
  PASTA: 'Pasta',
  LIQUIDO: 'Líquido',
  NINGUNO: 'Ninguno',
  OTRO: 'Otro',
};

/** Rol del integrante en el servicio (requisito 17). */
const ROLES_PERSONAL: Record<string, string> = {
  OPERADOR_TECNICO: 'Operador técnico',
  SUPERVISOR_CAMPO: 'Supervisor de campo',
  SUPERVISOR: 'Supervisor',
};

const TRAMPAS_DRT: Record<string, string> = {
  MECANICA: 'Mecánica',
  PEGATINA: 'Pegante',
  JAULA: 'Jaula',
  NINGUNA: 'Ninguna',
};

const ESPECIES_DRT: Record<string, string> = {
  R_RATTUS: 'Rattus rattus (rata negra)',
  R_NORVEGICUS: 'Rattus norvegicus (rata parda)',
  MUS_MUSCULUS: 'Mus musculus (ratón doméstico)',
};

/**
 * Motor de PDF: pdfkit (PoC GAF-41). Solo Node, sin navegador ni binarios; entiende tildes y ñ con las fuentes
 * estándar del PDF (WinAnsi).
 *
 * Estructura del Informe de Servicio según el formato de informe de GAFER conciliado con la sección 6.1: membrete en
 * cada hoja (razón social, RUC, resolución sanitaria, título, código y "Página X de Y"), datos del cliente y del
 * servicio, y luego diagnóstico, trabajos realizados, productos, equipos y método, condiciones ambientales, acciones
 * correctivas, observaciones y recomendaciones, personal, panel fotográfico (4 por hoja), conformidad y firmas, e índice
 * de anexos. Lo que no tiene fuente de datos queda como marca visible, nunca como dato inventado. Los anexos de insumos
 * los une `InformeConAnexosRenderer` (GAF-50).
 */
/** Numeración del informe cuando se le unen hojas al final (ver `InformeConAnexosRenderer`). */
export interface PaginacionInforme {
  paginasPosteriores?: number;
}

@Injectable()
export class PdfkitInformeRenderer {
  /** `logoPorDefecto`: el logo empaquetado de GAFER; `null` = membrete solo con texto (si la empresa no tiene logo propio). */
  constructor(private readonly logoPorDefecto: Buffer | null = cargarLogoGafer()) {}

  /**
   * `paginacion.paginasPosteriores`: hojas que se unen después del informe (índice y anexos, GAF-50). Spec §6.1: el
   * "Página X de Y" del membrete cuenta el PDF completo, no solo el cuerpo del informe.
   */
  renderizar(datos: DatosInformePdf, paginacion: PaginacionInforme = {}): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: MARGEN_SUPERIOR, bottom: ALTO_PAGINA - BAJO_MARGEN, left: MARGEN, right: MARGEN },
        bufferPages: true,
        info: { Title: `${tituloDe(datos)} ${datos.documento.codigo}`, Author: datos.empresa.razonSocial ?? 'GAFER', Producer: 'GAFER' },
      });
      const partes: Buffer[] = [];
      doc.on('data', (p: Buffer) => partes.push(p));
      doc.on('end', () => resolve(Buffer.concat(partes)));
      doc.on('error', reject);

      try {
        const logo = abrirLogo(doc, datos, this.logoPorDefecto);
        dibujar(doc, datos, logo);
        membreteYPie(doc, datos, logo, paginacion.paginasPosteriores ?? 0);
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }
}

function tituloDe(d: DatosInformePdf): string {
  return TITULOS[d.documento.tipo] ?? 'DOCUMENTO';
}

function dibujar(doc: Doc, d: DatosInformePdf, logo: LogoAbierto | null): void {
  const r = d.registro ?? null;
  portada(doc, d);
  datosCliente(doc, d);
  datosServicio(doc, d, r);
  camposDelBloque(doc, r, 'IDENTIFICACION');

  seccion(doc, '1. Diagnóstico');
  diagnostico(doc, r);

  seccion(doc, '2. Trabajos realizados');
  trabajosRealizados(doc, d, r);

  seccion(doc, '3. Productos utilizados');
  // D2b: «sin aplicación» solo si el técnico lo declaró al cerrar. La lista también queda vacía cuando se aplicó producto
  // pero el servidor no pudo registrarlo, y en informes anteriores: ahí no se afirma nada.
  if (d.insumos.length > 0) tablaProductos(doc, d.insumos);
  else if (d.sinAplicacion) sinAplicacion(doc);
  else vacio(doc);
  camposDelBloque(doc, r, 'INSUMOS');

  seccion(doc, '4. Equipos y método de aplicación');
  equiposYMetodo(doc, d, r);
  detalleServicio(doc, r);
  camposDelBloque(doc, r, 'EQUIPOS', 'METODOS');

  seccion(doc, '5. Condiciones ambientales');
  condiciones(doc, r);
  camposDelBloque(doc, r, 'CONDICIONES');

  seccion(doc, '6. Acciones correctivas');
  if (r && r.acciones.length > 0) vinetas(doc, r.acciones);
  else if (camposDe(r, 'ACCIONES').length === 0) vacio(doc);
  camposDelBloque(doc, r, 'ACCIONES');

  seccion(doc, '7. Observaciones y recomendaciones');
  observacionesYRecomendaciones(doc, d.observaciones);
  camposDelBloque(doc, r, 'OBSERVACIONES', 'RECOMENDACIONES');

  seccion(doc, '8. Personal que intervino');
  if (d.personal.length === 0) vacio(doc, 'Nombre y cargo de cada persona que intervino.');
  else if (d.personal.some((p) => p.dni || p.rol))
    // Registrado en campo: con DNI y rol (operador técnico, supervisor de campo o supervisor).
    tabla(
      doc,
      [
        { titulo: 'N°', ancho: 0.06 },
        { titulo: 'Nombre', ancho: 0.38 },
        { titulo: 'Cargo', ancho: 0.2 },
        { titulo: 'DNI', ancho: 0.14 },
        { titulo: 'Rol', ancho: 0.22 },
      ],
      d.personal.map((p, i) => [
        String(i + 1),
        p.nombre,
        CARGOS[p.cargo] ?? p.cargo,
        p.dni ?? SIN_DATO,
        p.rol ? (ROLES_PERSONAL[p.rol] ?? p.rol) : SIN_DATO,
      ]),
    );
  else
    tabla(
      doc,
      [
        { titulo: 'N°', ancho: 0.08 },
        { titulo: 'Nombre', ancho: 0.56 },
        { titulo: 'Cargo', ancho: 0.36 },
      ],
      d.personal.map((p, i) => [String(i + 1), p.nombre, CARGOS[p.cargo] ?? p.cargo]),
    );

  camposDelBloque(doc, r, 'PERSONAL');

  panelFotografico(doc, d, logo);
  conformidadYFirmas(doc, d, r);
  camposDelBloque(doc, r, 'CONFORMIDAD', 'CERTIFICADO');
  anexos(doc, d);
}

type BloqueCampo = NonNullable<RegistroServicioPdf['camposPersonalizados']>[number]['bloque'];

function camposDe(r: RegistroServicioPdf | null, ...bloques: BloqueCampo[]) {
  return (r?.camposPersonalizados ?? []).filter((c) => bloques.includes(c.bloque));
}

/**
 * §4.5 — campos que agregó el Administrador, en la sección de su bloque, como pares etiqueta/valor. La etiqueta es la
 * congelada al registrar: editar la definición después no cambia este informe.
 */
function camposDelBloque(doc: Doc, r: RegistroServicioPdf | null, ...bloques: BloqueCampo[]): void {
  const campos = camposDe(r, ...bloques);
  if (campos.length > 0) filaDatos(doc, campos.map((c) => [c.etiqueta, c.valor]));
}

/* ------------------------------------------------------------------ Portada y datos generales */

function portada(doc: Doc, d: DatosInformePdf): void {
  const tipos = TODOS_LOS_SERVICIOS.filter((s) => d.servicios.some((x) => x.tipoServicio === s.codigo)).map((s) => s.nombre.toUpperCase());
  doc.font('Helvetica-Bold').fontSize(16).fillColor(COLOR_ACENTO).text(tituloDe(d), MARGEN, doc.y, { width: ANCHO_UTIL, align: 'center' });
  doc.font('Helvetica').fontSize(9.5).fillColor(COLOR_SUAVE).text('Servicio de saneamiento ambiental', { width: ANCHO_UTIL, align: 'center' });
  if (tipos.length > 0) {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COLOR_TEXTO).text(`“${unirConY(tipos)}”`, { width: ANCHO_UTIL, align: 'center' });
  }
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(COLOR_TEXTO).text(`N° ${d.documento.codigo}`, { width: ANCHO_UTIL, align: 'center' });
  doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_SUAVE).text(`Fecha de emisión: ${fechaCorta(d.documento.fecha)}`, { width: ANCHO_UTIL, align: 'center' });
  doc.x = MARGEN;
  doc.moveDown(0.4);
}

function datosCliente(doc: Doc, d: DatosInformePdf): void {
  seccion(doc, 'Datos del cliente');
  const pares: Array<[string, string]> = [
    ['Usuario', d.cliente.razonSocial],
    ['RUC', d.cliente.ruc],
    ['Giro', d.cliente.giroNegocio],
    ['Dirección fiscal', d.cliente.direccionFiscal],
  ];
  if (d.sede) {
    pares.push(
      ['Sede', d.sede.nombre],
      ['Dirección de la sede', [d.sede.direccion, d.sede.distrito, d.sede.provincia, d.sede.departamento].filter(Boolean).join(', ')],
      ['Contacto en sede', `${d.sede.contactoNombre} (${d.sede.contactoCargo})`],
    );
  } else {
    pares.push(['Contacto', `${d.cliente.contactoNombre} (${d.cliente.contactoCargo}) · ${d.cliente.contactoTelefono}`]);
  }
  grilla(doc, pares);
}

function datosServicio(doc: Doc, d: DatosInformePdf, r: RegistroServicioPdf | null): void {
  seccion(doc, 'Datos del servicio');
  const tipos = d.servicios.map((s) => TODOS_LOS_SERVICIOS.find((x) => x.codigo === s.tipoServicio)?.nombre ?? s.tipoServicio);
  const pares: Array<[string, string]> = [
    ['Inspección', d.inspeccion?.codigo ?? 'Sin inspección vinculada'],
    ['Tipo de servicio', tipos.length ? tipos.join(', ') : SIN_DATO],
    ['Fecha de ejecución', d.inspeccion ? fechaCorta(d.inspeccion.fechaEjecucion) : SIN_DATO],
    ['Frecuencia', d.servicios.length ? [...new Set(d.servicios.map((s) => FRECUENCIAS[s.frecuencia] ?? s.frecuencia))].join(', ') : SIN_DATO],
    ['Hora de inicio', d.inspeccion?.horaInicio?.slice(0, 5) ?? SIN_DATO],
    ['Hora de término', d.inspeccion?.horaFin?.slice(0, 5) ?? SIN_DATO],
    ['Área total', metrosContratados(maximoContratado(d.servicios.map((s) => s.areaTotalM2)))],
    ['Área tratada', areaTratada(d, r)],
    ...(r?.areas ? [['Áreas atendidas', r.areas] as [string, string]] : []),
  ];
  grilla(doc, pares);
}

/** El área declarada en el acta si existe; si no, la contratada a tratar. */
function areaTratada(d: DatosInformePdf, r: RegistroServicioPdf | null): string {
  if (r?.areaTratadaM2 !== null && r?.areaTratadaM2 !== undefined) return metros(r.areaTratadaM2);
  const contratada = maximoContratado(d.servicios.map((s) => s.areaTratarM2));
  return contratada === undefined ? SIN_DATO : `${metros(contratada)} (según contrato)`;
}

/* ------------------------------------------------------------------ Secciones numeradas */

function diagnostico(doc: Doc, r: RegistroServicioPdf | null): void {
  const dg = r?.diagnostico;
  const especies = r?.controlRoedores?.especies ?? [];
  const pares: Array<[string, string]> = [];
  if (dg?.estadoGeneral) pares.push(['Estado general de áreas', dg.estadoGeneral]);
  if (dg?.nivelInfestacion) pares.push(['Nivel de infestación', dg.nivelInfestacion]);
  if (dg?.tipoInfestacion) pares.push(['Tipo de infestación', dg.tipoInfestacion]);
  if (r?.controlRoedores) {
    pares.push(['Roedores detectados', especies.length ? especies.map((e) => ESPECIES_DRT[e] ?? e).join('; ') : 'Ninguno registrado']);
    const capturas = r.controlRoedores.capturas ?? [];
    if (capturas.length) {
      pares.push(['Roedores capturados', capturas.map((c) => `${ESPECIES_DRT[c.especie] ?? c.especie}: ${c.cantidad}`).join('; ')]);
    }
  }
  // §4.12: la zona registrada de cada hallazgo, si la hay.
  const zonas = new Map((dg?.hallazgosZona ?? []).map((z) => [z.hallazgo, z.zona]));
  const hallazgos = (dg?.hallazgos ?? []).map((h) => (zonas.get(h) ? `${h} (zona: ${zonas.get(h)})` : h));
  const extras = camposDe(r, 'DIAGNOSTICO');
  if (pares.length === 0 && hallazgos.length === 0 && !dg?.detalle && extras.length === 0) {
    vacio(doc, 'Estado general de áreas, evaluación de plagas y hallazgos del recorrido.');
    return;
  }
  if (pares.length) filaDatos(doc, pares);
  if (hallazgos.length) {
    subtitulo(doc, 'Hallazgos');
    vinetas(doc, hallazgos);
  }
  if (dg?.detalle) {
    subtitulo(doc, 'Detalle');
    parrafo(doc, dg.detalle);
  }
  camposDelBloque(doc, r, 'DIAGNOSTICO');
}

function trabajosRealizados(doc: Doc, d: DatosInformePdf, r: RegistroServicioPdf | null): void {
  // Casillas del modelo de GAFER: se marcan los servicios incluidos en el documento.
  asegurarEspacio(doc, 20);
  const extrasLimpieza = TODOS_LOS_SERVICIOS.filter(
    (s) => !SERVICIOS.some((m) => m.codigo === s.codigo) && d.servicios.some((x) => x.tipoServicio === s.codigo),
  );
  const casillas = [...SERVICIOS, ...extrasLimpieza]
    .map((s) => `${s.nombre} ( ${d.servicios.some((x) => x.tipoServicio === s.codigo) ? 'X' : '  '} )`)
    .join('        ');
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO).text(casillas, MARGEN + 4, doc.y, { width: ANCHO_UTIL - 4 });
  doc.moveDown(0.4);
  doc.x = MARGEN;

  if (d.servicios.length === 0) vacio(doc);
  else
    tabla(
      doc,
      [
        { titulo: 'Servicio', ancho: 0.34 },
        { titulo: 'Frecuencia', ancho: 0.22 },
        { titulo: 'Área total', ancho: 0.22 },
        { titulo: 'Área a tratar', ancho: 0.22 },
      ],
      d.servicios.map((s) => [
        TODOS_LOS_SERVICIOS.find((x) => x.codigo === s.tipoServicio)?.nombre ?? s.tipoServicio,
        FRECUENCIAS[s.frecuencia] ?? s.frecuencia,
        metrosContratados(s.areaTotalM2),
        metrosContratados(s.areaTratarM2),
      ]),
    );

  const c = r?.controlRoedores;
  if (c) {
    subtitulo(doc, 'Control de roedores (acta de servicio DRT)');
    filaDatos(doc, [
      ['Actividad', c.actividad ? (ACTIVIDADES_DRT[c.actividad] ?? c.actividad) : SIN_DATO],
      ['Tipo de cebo', tipoCeboTexto(c.tipoCebo, c.tipoCeboOtro, c.tipoCeboEtiqueta)],
      ...(c.componenteActivo ? [['Componente activo', c.componenteActivo] as [string, string]] : []),
      ...(c.lotes?.length
        ? [['Lotes', c.lotes.map((l) => (l.vencimiento ? `${l.lote} (vence ${fechaCorta(l.vencimiento)})` : l.lote)).join('; ')] as [string, string]]
        : []),
      ['Cebos instalados / consumidos / repuestos', [c.cebosInstalados, c.cebosConsumidos, c.cebosRepuestos].map(numeroODato).join(' / ')],
      ['Tipo de trampa', c.tipoTrampa ? (TRAMPAS_DRT[c.tipoTrampa] ?? c.tipoTrampa) : SIN_DATO],
      ['Trampas instaladas / activadas', [c.trampasInstaladas, c.trampasActivadas].map(numeroODato).join(' / ')],
    ]);
  }
}

/** §13: la etiqueta congelada al cierre manda; un informe anterior usa la de fábrica. */
function tipoCeboTexto(tipo: string | null, otro: string | undefined, congelada?: string): string {
  if (!tipo) return SIN_DATO;
  const etiqueta = congelada ?? CEBOS_DRT[tipo] ?? tipo;
  return tipo === 'OTRO' && otro ? `${etiqueta}: ${otro}` : etiqueta;
}

function sinFichasRepetidas(insumos: InsumoPdf[]): InsumoPdf[] {
  const clave = (i: InsumoPdf) => JSON.stringify([i.producto, i.registroDigesa, i.categoriaToxicologica, i.antidoto, i.periodoReingreso]);
  return [...new Map(insumos.map((i) => [clave(i), i])).values()];
}

function tablaProductos(doc: Doc, insumos: InsumoPdf[]): void {
  // Lo registrado en campo y congelado al cierre (PR #68); lo que no consta se marca con "—".
  tabla(
    doc,
    [
      { titulo: 'Producto', ancho: 0.16 },
      { titulo: 'Reg. DIGESA', ancho: 0.16 },
      { titulo: 'Concentración', ancho: 0.12 },
      { titulo: 'Dosis', ancho: 0.1 },
      { titulo: 'Lote', ancho: 0.1 },
      { titulo: 'Vencim.', ancho: 0.1 },
      { titulo: 'Cantidad', ancho: 0.1 },
      { titulo: 'Zonas', ancho: 0.16 },
    ],
    insumos.map((i) => [
      i.principioActivo && i.principioActivo !== i.producto ? `${i.producto}\n${i.principioActivo}` : i.producto,
      oGuion(i.registroDigesa),
      oGuion(i.concentracion),
      oGuion(i.dosis),
      oGuion(i.lote),
      i.vencimiento ? fechaCorta(i.vencimiento) : SIN_DATO,
      oGuion(i.cantidad),
      oGuion(i.zonas),
    ]),
    7.5,
  );
  doc.moveDown(0.5);
  subtitulo(doc, 'Ficha de seguridad de los productos');
  tabla(
    doc,
    [
      { titulo: 'Producto', ancho: 0.22 },
      { titulo: 'Reg. DIGESA', ancho: 0.2 },
      { titulo: 'Cat. toxicológica (OMS)', ancho: 0.2 },
      { titulo: 'Antídoto', ancho: 0.22 },
      { titulo: 'Período de reingreso', ancho: 0.16 },
    ],
    // Un producto aplicado con varios lotes lleva una sola ficha.
    sinFichasRepetidas(insumos).map((i) => [i.producto, oGuion(i.registroDigesa), categoriaDe(i.categoriaToxicologica), oGuion(i.antidoto), oGuion(i.periodoReingreso)]),
    7.5,
  );
}

function equiposYMetodo(doc: Doc, d: DatosInformePdf, r: RegistroServicioPdf | null): void {
  const equipos = [...new Set(d.servicios.flatMap((s) => s.equipos))];
  filaDatos(doc, [
    ['Equipos utilizados', equipos.length ? equipos.join('\n') : 'Sin equipos registrados'],
    ['Método de aplicación', r && r.metodos.length ? r.metodos.join(', ') : 'Sin información registrada'],
  ]);
}

const NOMBRE_DETALLE: Record<string, string> = {
  DSS: 'Desinsectación',
  DSF: 'Desinfección',
  LRA: 'Limpieza de reservorios de agua',
  LTG: 'Limpieza de trampas de grasa',
};

/** Datos propios del servicio de campo (DSS, DSF, LRA, LTG) tal como se registraron; sin registro no se dibuja nada. */
function detalleServicio(doc: Doc, r: RegistroServicioPdf | null): void {
  const detalle = r?.detalle;
  if (!detalle) return;
  doc.moveDown(0.3);
  subtitulo(doc, `Detalle del servicio: ${NOMBRE_DETALLE[detalle.tipo] ?? detalle.tipo}`);
  if (detalle.campos.length) filaDatos(doc, detalle.campos.map((c) => [c.etiqueta, c.valor]));
  for (const lista of detalle.dispositivos) {
    subtitulo(doc, `${lista.titulo} (${lista.filas.length})`);
    tabla(
      doc,
      [
        { titulo: 'Código', ancho: 0.2 },
        { titulo: 'Ubicación', ancho: 0.4 },
        { titulo: 'Estado', ancho: 0.24 },
        { titulo: 'Capturas', ancho: 0.16 },
      ],
      lista.filas.map((f) => [oGuion(f.codigo), oGuion(f.ubicacion), oGuion(f.estado), numeroODato(f.capturas)]),
    );
  }
}

function condiciones(doc: Doc, r: RegistroServicioPdf | null): void {
  const c = r?.condiciones;
  if (!c || (!c.temperatura && !c.humedad && !c.viento)) {
    vacio(doc, 'Temperatura, humedad y viento al momento del servicio.');
    return;
  }
  grilla(doc, [
    ['Temperatura', conUnidad(c.temperatura, '°C')],
    ['Humedad relativa', conUnidad(c.humedad, '%')],
    ['Viento', conUnidad(c.viento, 'km/h')],
  ]);
}

/** Sección 7 (GAF-109): solo lo registrado en la inspección; sin registro, la marca de ausencia, nunca relleno. */
function observacionesYRecomendaciones(doc: Doc, o: DatosInformePdf['observaciones']): void {
  if (o.observaciones.length === 0 && o.recomendaciones.length === 0 && !o.observacionesCliente) {
    vacio(doc);
    return;
  }
  if (o.observaciones.length) {
    subtitulo(doc, 'Observaciones');
    vinetas(doc, o.observaciones);
  }
  if (o.recomendaciones.length) {
    subtitulo(doc, 'Recomendaciones');
    vinetas(doc, o.recomendaciones);
  }
  if (o.observacionesCliente) {
    subtitulo(doc, 'Observaciones del cliente');
    parrafo(doc, o.observacionesCliente);
  }
}

/* ------------------------------------------------------------------ Panel fotográfico */

/**
 * Spec §6.1: de dónde salen las fotos del panel, dicho tal cual. Solo se habla de una selección si el Administrador o
 * el Supervisor eligió las fotos en la revisión del informe.
 */
function origenDeFotos(d: DatosInformePdf, impresas: number): string {
  const registradas = d.fotosRegistradas;
  if (d.origenFotos === 'SELECCION') {
    if (impresas === 0) return 'No se eligieron fotografías para este informe.';
    return registradas === undefined
      ? 'Fotografías elegidas en la revisión del informe.'
      : `Fotografías elegidas en la revisión del informe: ${impresas} de ${registradas} registradas en campo.`;
  }
  if (impresas === 0) return registradas === 0 ? 'La inspección no registró fotografías.' : 'Sin fotografías disponibles.';
  return registradas !== undefined && registradas > impresas
    ? `Las primeras ${impresas} de ${registradas} fotografías registradas en campo, por orden de captura.`
    : 'Fotografías registradas en campo, por orden de captura.';
}

function panelFotografico(doc: Doc, d: DatosInformePdf, logo: LogoAbierto | null): void {
  const fotos = d.fotos.slice(0, MAX_FOTOS);
  const origen = origenDeFotos(d, fotos.length);
  if (fotos.length === 0) {
    seccion(doc, '9. Panel fotográfico');
    fotosPendientes(doc, d.fotosPendientes ?? 0);
    vacio(doc, origen);
    return;
  }
  for (let inicio = 0; inicio < fotos.length; inicio += FOTOS_POR_HOJA) {
    doc.addPage();
    seccion(doc, inicio === 0 ? '9. Panel fotográfico' : '9. Panel fotográfico (continuación)');
    if (inicio === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_SUAVE).text(origen, MARGEN, doc.y, { width: ANCHO_UTIL });
      doc.moveDown(0.3);
      fotosPendientes(doc, d.fotosPendientes ?? 0);
    }
    hojaDeFotos(doc, fotos.slice(inicio, inicio + FOTOS_POR_HOJA), inicio, logo);
  }
  // Lo que sigue (firmas) arranca en hoja nueva: el panel ocupa sus hojas completas.
  doc.addPage();
}

/** Alto del rótulo de cada foto: logo de GAFER (la empresa, Spec §6.1), número, fecha y hora. */
const ALTO_ROTULO_FOTO = 24;

/** Cuadrícula de 2 × 2 en el espacio libre de la hoja. */
function hojaDeFotos(doc: Doc, fotos: FotoPdf[], desplazamiento: number, logo: LogoAbierto | null): void {
  const separacion = 12;
  const y0 = doc.y + 4;
  const celdaAncho = (ANCHO_UTIL - separacion) / 2;
  const celdaAlto = (BAJO_MARGEN - y0 - separacion) / 2;
  fotos.forEach((foto, i) => {
    const x = MARGEN + (i % 2) * (celdaAncho + separacion);
    const y = y0 + Math.floor(i / 2) * (celdaAlto + separacion);
    doc.save().rect(x, y, celdaAncho, celdaAlto).lineWidth(0.5).strokeColor(COLOR_LINEA).stroke().restore();
    try {
      doc.image(foto.imagen, x + 5, y + 5, { fit: [celdaAncho - 10, celdaAlto - ALTO_ROTULO_FOTO - 10], align: 'center', valign: 'center' });
    } catch {
      doc.font('Helvetica-Oblique').fontSize(8).fillColor(COLOR_SUAVE).text('(imagen no disponible)', x + 5, y + celdaAlto / 2 - 6, { width: celdaAncho - 10, align: 'center' });
    }
    const yRotulo = y + celdaAlto - ALTO_ROTULO_FOTO;
    doc.save().rect(x, yRotulo, celdaAncho, ALTO_ROTULO_FOTO).fill(COLOR_FONDO).restore();
    const anchoLogo = dibujarLogo(doc, logo, x + 5, yRotulo + 5, ALTO_ROTULO_FOTO - 10, 40);
    const xTexto = x + 6 + (anchoLogo > 0 ? anchoLogo + 5 : 0);
    const anchoTexto = x + celdaAncho - 6 - xTexto;
    const yTexto = yRotulo + ALTO_ROTULO_FOTO / 2 - 4;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLOR_TEXTO);
    doc.text(`Foto ${desplazamiento + i + 1}`, xTexto, yTexto, { width: anchoTexto / 2, lineBreak: false });
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_SUAVE);
    doc.text(`${fechaCorta(foto.fecha)} ${foto.hora}`, xTexto + anchoTexto / 2, yTexto, { width: anchoTexto / 2, align: 'right', lineBreak: false });
  });
  doc.x = MARGEN;
}

/**
 * GAF-39: fotos registradas en campo cuyo archivo aún no llegó al servidor. La aprobación se bloquea mientras haya
 * alguna, pero si un PDF se genera igual (documento aprobado antes de esa regla), lo dice en vez de omitirlas en silencio.
 */
function fotosPendientes(doc: Doc, pendientes: number): void {
  if (pendientes <= 0) return;
  const texto =
    pendientes === 1
      ? '1 foto pendiente: registrada en campo, aún no llegaba al servidor al emitir este PDF.'
      : `${pendientes} fotos pendientes: registradas en campo, aún no llegaban al servidor al emitir este PDF.`;
  doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLOR_SUAVE);
  doc.text(texto, MARGEN, doc.y, { width: ANCHO_UTIL });
  doc.moveDown(0.3);
}

/* ------------------------------------------------------------------ Conformidad y firmas */

interface Caja {
  titulo: string;
  /** Imagen de la firma; `null` si no hay una utilizable. */
  firma: Buffer | null;
  /** Marca visible cuando no hay imagen: nunca se dibuja una firma que no existe. */
  sinFirma: string;
  lineas: string[];
}

const ALTO_CAJA_FIRMA = 132;

function conformidadYFirmas(doc: Doc, d: DatosInformePdf, r: RegistroServicioPdf | null): void {
  seccion(doc, '10. Conformidad y firmas');
  // El certificado emitido por el sistema manda; sin él, lo registrado en campo.
  const certificado = certificadoDeConformidad(d, r);
  const entregado = certificadoEntregadoTexto(r);
  grilla(doc, [
    ['N° de certificado', certificado.numero ?? SIN_DATO],
    ['Vencimiento', certificado.vencimiento ? fechaCorta(certificado.vencimiento) : SIN_DATO],
    ...(entregado ? [['Entregado al cliente', entregado] as [string, string]] : []),
  ]);
  doc.moveDown(0.6);
  asegurarEspacio(doc, ALTO_CAJA_FIRMA + 10);

  const conformidad = r?.conformidad;
  const noDisponible = !d.firmaCliente || conformidad?.responsableNoDisponible === true;
  const lineasCliente = [
    conformidad?.nombre ? conformidad.nombre : `Cliente: ${d.cliente.razonSocial}`,
    ...(conformidad?.cargo ? [conformidad.cargo] : []),
    ...(noDisponible && conformidad?.motivo ? [`Motivo: ${conformidad.motivo}`] : []),
    ...(!noDisponible && conformidad?.firmadoEn ? [`Firmado el ${fechaHoraLima(conformidad.firmadoEn)}`] : []),
  ];
  const cajas: Caja[] = [
    {
      titulo: 'Director Técnico',
      firma: d.director.firma,
      sinFirma: 'Firma del Director Técnico no configurada',
      lineas: [d.director.nombre || NO_CONFIGURADO, `CIP ${d.director.cip || NO_CONFIGURADO}`],
    },
    {
      titulo: 'Supervisor de Operaciones',
      // El Supervisor no tiene imagen de firma guardada: consta quién aprobó, con qué cargo y cuándo.
      firma: null,
      sinFirma: d.aprobacion ? 'Aprobación registrada en el sistema' : 'Aprobador no registrado',
      lineas: d.aprobacion
        ? [
            d.aprobacion.nombre ? `${d.aprobacion.nombre} (${d.aprobacion.usuario})` : d.aprobacion.usuario,
            CARGOS[d.aprobacion.cargo] ?? d.aprobacion.cargo,
            `Aprobado el ${fechaHoraLima(d.aprobacion.fecha)}`,
          ]
        : [],
    },
    {
      titulo: 'Conformidad del cliente',
      firma: conformidad?.responsableNoDisponible ? null : d.firmaCliente,
      sinFirma: 'Responsable no disponible al momento del servicio',
      lineas: lineasCliente,
    },
  ];
  // Requisito 18: firmas del técnico encargado y del supervisor de campo capturadas en la app.
  const internas = d.firmasInternas;
  if (internas?.tecnico) cajas.push(cajaInterna('Técnico encargado', internas.tecnico, 'Sin firma del técnico encargado'));
  if (internas?.supervisor) cajas.push(cajaInterna('Supervisor de campo', internas.supervisor, 'Sin firma del supervisor de campo'));
  for (let inicio = 0; inicio < cajas.length; inicio += 3) {
    if (inicio > 0) asegurarEspacio(doc, ALTO_CAJA_FIRMA + 10);
    filaDeCajas(doc, cajas.slice(inicio, inicio + 3));
  }
}

function cajaInterna(titulo: string, f: NonNullable<DatosInformePdf['firmasInternas']>['tecnico'], sinFirma: string): Caja {
  return {
    titulo,
    firma: f?.firma ?? null,
    sinFirma,
    lineas: [f?.nombre ?? SIN_DATO, ...(f?.cargo ? [f.cargo] : [])],
  };
}

/** Hasta tres cajas de firma en una fila. */
function filaDeCajas(doc: Doc, cajas: Caja[]): void {
  const ancho = (ANCHO_UTIL - 20) / 3;
  const y = doc.y;
  cajas.forEach((caja, i) => {
    const x = MARGEN + i * (ancho + 10);
    doc.save().rect(x, y, ancho, ALTO_CAJA_FIRMA).lineWidth(0.5).strokeColor(COLOR_LINEA).stroke().restore();
    doc.save().rect(x, y, ancho, 16).fill(COLOR_FONDO).restore();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO).text(caja.titulo, x + 6, y + 4.5, { width: ancho - 12, align: 'center' });
    if (!caja.firma || !dibujarFirma(doc, caja.firma, x + 10, y + 22, ancho - 20, 56)) {
      doc.font('Helvetica-Oblique').fontSize(8).fillColor(COLOR_SUAVE).text(caja.sinFirma, x + 10, y + 40, { width: ancho - 20, align: 'center' });
    }
    doc.save().moveTo(x + 12, y + 84).lineTo(x + ancho - 12, y + 84).lineWidth(0.5).strokeColor(COLOR_TEXTO).stroke().restore();
    doc.font('Helvetica').fontSize(7.5).fillColor(COLOR_TEXTO).text(caja.lineas.join('\n'), x + 6, y + 88, { width: ancho - 12, align: 'center' });
  });
  doc.y = y + ALTO_CAJA_FIRMA + 8;
  doc.x = MARGEN;
}

/** `false` si la imagen no se pudo dibujar (corrupta): el llamador deja la marca de ausencia. */
function dibujarFirma(doc: Doc, imagen: Buffer, x: number, y: number, ancho: number, alto: number): boolean {
  try {
    doc.image(imagen, x, y, { fit: [ancho, alto], align: 'center', valign: 'center' });
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ Anexos */

function anexos(doc: Doc, d: DatosInformePdf): void {
  seccion(doc, '11. Anexos');
  // Biblioteca de anexos (GAF-50): el worker une estos archivos al final del PDF, después del índice de anexos.
  // Spec §9: si se quitaron anexos en la revisión, el texto lo dice; el índice detalla cuáles no se incluyeron.
  const elegidos = d.anexos.insumos.some((i) => (i.excluidos?.length ?? 0) > 0);
  const insumos = d.anexos.conInspeccion
    ? `Fichas técnicas, hojas de seguridad (MSDS) y resoluciones DIGESA de los insumos consumidos${elegidos ? ', según la selección de la revisión del informe' : ''}: se adjuntan al final, según el índice de anexos.`
    : 'Documento sin inspección vinculada: no se adjuntan anexos de insumos.';
  const filas: Array<[string, string]> = [
    ['Documentos de los productos', insumos],
    anexoCertificado(d),
  ];
  const numero = d.empresa.resolucionSanitaria;
  if (numero || d.anexos.resolucionSanitariaKey) {
    filas.push([
      numero ? `Resolución de licencia ${numero}` : 'Resolución de licencia',
      d.anexos.resolucionSanitariaKey ? 'Consulte el índice de anexos.' : 'Archivo no configurado.',
    ]);
  }
  filas.forEach(([nombre, estado], i) => {
    asegurarEspacio(doc, 28);
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(COLOR_TEXTO).text(`Anexo ${i + 1}:`, MARGEN + 4, y, { width: 52 });
    doc.font('Helvetica-Bold').fontSize(9).text(nombre, MARGEN + 58, y, { width: ANCHO_UTIL - 58 });
    doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_SUAVE).text(`—  ${estado}`, MARGEN + 58, doc.y, { width: ANCHO_UTIL - 58 });
    doc.moveDown(0.35);
  });
  doc.x = MARGEN;
}

/* ------------------------------------------------------------------ Bloques de dibujo */

function seccion(doc: Doc, titulo: string): void {
  asegurarEspacio(doc, 64);
  if (doc.y > MARGEN_SUPERIOR + 1) doc.moveDown(0.7);
  const y = doc.y;
  doc.save().rect(MARGEN, y, ANCHO_UTIL, 18).fill(COLOR_ACENTO).restore();
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff').text(titulo, MARGEN + 7, y + 4.5, { width: ANCHO_UTIL - 14, lineBreak: false });
  doc.y = y + 18 + 6;
  doc.x = MARGEN;
}

function subtitulo(doc: Doc, texto: string): void {
  asegurarEspacio(doc, 30);
  doc.moveDown(0.2);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_ACENTO).text(texto, MARGEN, doc.y, { width: ANCHO_UTIL });
  doc.moveDown(0.15);
}

function parrafo(doc: Doc, texto: string): void {
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO).text(texto, MARGEN + 4, doc.y, { width: ANCHO_UTIL - 4, align: 'justify' });
  doc.x = MARGEN;
}

function vinetas(doc: Doc, textos: string[]): void {
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO);
  for (const t of textos) {
    asegurarEspacio(doc, 14);
    doc.text(`•  ${t}`, MARGEN + 8, doc.y, { width: ANCHO_UTIL - 8 });
  }
  doc.moveDown(0.2);
  doc.x = MARGEN;
}

function sinAplicacion(doc: Doc): void {
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_SUAVE);
  doc.text('Sin aplicación de productos en esta visita.', MARGEN, doc.y, { width: ANCHO_UTIL });
  doc.x = MARGEN;
}

function vacio(doc: Doc, ayuda?: string): void {
  doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLOR_SUAVE);
  doc.text(`Sin información registrada${ayuda ? `. ${ayuda}` : '.'}`, MARGEN, doc.y, { width: ANCHO_UTIL });
  doc.x = MARGEN;
}

/** Clave y valor, una fila por par, con borde inferior suave. */
function filaDatos(doc: Doc, filas: Array<[string, string]>): void {
  const anchoClave = 150;
  for (const [clave, valor] of filas) {
    const alto = Math.max(altoDe(doc, valor || SIN_DATO, 'Helvetica', 9, ANCHO_UTIL - anchoClave - 8), altoDe(doc, clave, 'Helvetica-Bold', 8.5, anchoClave - 8), 11) + 6;
    asegurarEspacio(doc, alto);
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_SUAVE).text(clave, MARGEN + 4, y + 3, { width: anchoClave - 8 });
    doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO).text(valor || SIN_DATO, MARGEN + anchoClave, y + 3, { width: ANCHO_UTIL - anchoClave - 8 });
    doc.save().moveTo(MARGEN, y + alto).lineTo(MARGEN + ANCHO_UTIL, y + alto).lineWidth(0.3).strokeColor(COLOR_LINEA).stroke().restore();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
}

/** Pares clave-valor en dos columnas, como la ficha técnica del modelo de GAFER. */
function grilla(doc: Doc, pares: Array<[string, string]>): void {
  const columna = ANCHO_UTIL / 2;
  const anchoClave = 92;
  for (let i = 0; i < pares.length; i += 2) {
    const fila = pares.slice(i, i + 2);
    const alto =
      Math.max(
        ...fila.map(([, v]) => altoDe(doc, v || SIN_DATO, 'Helvetica', 9, columna - anchoClave - 10)),
        ...fila.map(([k]) => altoDe(doc, k, 'Helvetica-Bold', 8.5, anchoClave - 6)),
        11,
      ) + 6;
    asegurarEspacio(doc, alto);
    const y = doc.y;
    fila.forEach(([clave, valor], j) => {
      const x = MARGEN + j * columna;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_SUAVE).text(clave, x + 4, y + 3, { width: anchoClave - 6 });
      doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO).text(valor || SIN_DATO, x + anchoClave, y + 3, { width: columna - anchoClave - 10 });
    });
    doc.save().moveTo(MARGEN, y + alto).lineTo(MARGEN + ANCHO_UTIL, y + alto).lineWidth(0.3).strokeColor(COLOR_LINEA).stroke().restore();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
}

interface Columna {
  titulo: string;
  /** Fracción del ancho útil. */
  ancho: number;
}

function tabla(doc: Doc, columnas: Columna[], filas: string[][], tamano = 8): void {
  const anchos = columnas.map((c) => c.ancho * ANCHO_UTIL);
  const cabecera = () => {
    const altoCabecera = Math.max(...columnas.map((c, i) => altoDe(doc, c.titulo, 'Helvetica-Bold', tamano, anchos[i] - 6))) + 9;
    asegurarEspacio(doc, altoCabecera + 18);
    const y = doc.y;
    doc.save().rect(MARGEN, y, ANCHO_UTIL, altoCabecera).fill(COLOR_FONDO).restore();
    let x = MARGEN;
    doc.font('Helvetica-Bold').fontSize(tamano).fillColor(COLOR_TEXTO);
    columnas.forEach((c, i) => {
      doc.text(c.titulo, x + 3, y + 4.5, { width: anchos[i] - 6 });
      x += anchos[i];
    });
    doc.y = y + altoCabecera;
  };
  cabecera();
  doc.font('Helvetica').fontSize(tamano);
  for (const fila of filas) {
    const alto = Math.max(...fila.map((celda, i) => doc.heightOfString(celda, { width: anchos[i] - 6 }))) + 7;
    if (doc.y + alto > BAJO_MARGEN) {
      doc.addPage();
      cabecera();
      doc.font('Helvetica').fontSize(tamano);
    }
    const y = doc.y;
    let x = MARGEN;
    doc.fillColor(COLOR_TEXTO);
    fila.forEach((celda, i) => {
      doc.text(celda, x + 3, y + 3.5, { width: anchos[i] - 6 });
      x += anchos[i];
    });
    doc.save().moveTo(MARGEN, y + alto).lineTo(MARGEN + ANCHO_UTIL, y + alto).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
}

/** Alto que ocupa un texto con esa fuente y ancho. */
function altoDe(doc: Doc, texto: string, fuente: string, tamano: number, ancho: number): number {
  return doc.font(fuente).fontSize(tamano).heightOfString(texto, { width: ancho });
}

function asegurarEspacio(doc: Doc, alto: number): void {
  if (doc.y + alto > BAJO_MARGEN) doc.addPage();
}

/* ------------------------------------------------------------------ Membrete y pie */

/**
 * Membrete en cada hoja (razón social, RUC y resolución sanitaria de GAFER, nombre y CIP del Director Técnico; título y
 * código del documento) y pie con
 * el código y "Página X de Y". Lo no configurado se marca, no se inventa.
 */
/** Alto del logo en el membrete; el texto de la empresa empieza a su derecha. */
const ALTO_LOGO_MEMBRETE = 38;

/** Una sola línea en `ancho`: si no entra, achica la letra (hasta 6 pt) en vez de partirla o invadir la columna vecina. */
function lineaAjustada(doc: Doc, texto: string, x: number, y: number, ancho: number, tamano: number): void {
  let t = tamano;
  while (t > 6 && doc.fontSize(t).widthOfString(texto) > ancho) t -= 0.25;
  doc.fontSize(t).text(texto, x, y, { width: ancho, lineBreak: false });
}

function membreteYPie(doc: Doc, d: DatosInformePdf, logo: LogoAbierto | null, paginasPosteriores: number): void {
  const rango = doc.bufferedPageRange();
  const total = rango.count + paginasPosteriores;
  const e = d.empresa;
  const lineaEmpresa = `RUC: ${e.ruc ?? NO_CONFIGURADO}   ·   Resolución sanitaria: ${e.resolucionSanitaria ?? NO_CONFIGURADO}`;
  const lineaDirector = `Director Técnico: ${d.director.nombre || NO_CONFIGURADO} · CIP ${d.director.cip || NO_CONFIGURADO}`;
  const contacto = [e.direccion ? `Dirección: ${e.direccion}` : null, e.telefono ? `Teléfono: ${e.telefono}` : null].filter(Boolean).join('   ·   ');
  for (let i = 0; i < rango.count; i++) {
    doc.switchToPage(rango.start + i);
    // Se bajan los márgenes a 0: escribir en el membrete o el pie no debe disparar un salto de página.
    const margenes = { ...doc.page.margins };
    doc.page.margins.top = 0;
    doc.page.margins.bottom = 0;

    const y = 34;
    const anchoIzq = ANCHO_UTIL * 0.7;
    const anchoLogo = dibujarLogo(doc, logo, MARGEN, y - 3, ALTO_LOGO_MEMBRETE, 90);
    const xTexto = anchoLogo > 0 ? MARGEN + anchoLogo + 10 : MARGEN;
    const anchoTexto = MARGEN + anchoIzq - xTexto - 8;
    doc.font('Helvetica-Bold').fillColor(COLOR_ACENTO);
    lineaAjustada(doc, e.razonSocial ?? `Razón social: ${NO_CONFIGURADO}`, xTexto, y, anchoTexto, 10);
    doc.font('Helvetica').fillColor(COLOR_SUAVE);
    lineaAjustada(doc, lineaEmpresa, xTexto, y + 14, anchoTexto, 7.5);
    if (contacto) lineaAjustada(doc, contacto, xTexto, y + 24, anchoTexto, 7.5);
    // Spec §6.1: el encabezado lleva el nombre y el CIP del Director Técnico (la firma sigue en la sección 10).
    doc.font('Helvetica-Bold').fillColor(COLOR_TEXTO);
    lineaAjustada(doc, lineaDirector, xTexto, contacto ? y + 34 : y + 24, anchoTexto, 7.5);

    const xDer = MARGEN + anchoIzq;
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COLOR_TEXTO);
    doc.text(tituloDe(d), xDer, y, { width: ANCHO_UTIL - anchoIzq, align: 'right', lineBreak: false });
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_TEXTO);
    doc.text(`N° ${d.documento.codigo}`, xDer, y + 14, { width: ANCHO_UTIL - anchoIzq, align: 'right', lineBreak: false });
    doc.fillColor(COLOR_SUAVE).text(`Página ${i + 1} de ${total}`, xDer, y + 24, { width: ANCHO_UTIL - anchoIzq, align: 'right', lineBreak: false });
    doc.save().moveTo(MARGEN, y + 46).lineTo(MARGEN + ANCHO_UTIL, y + 46).lineWidth(1.2).strokeColor(COLOR_ACENTO).stroke().restore();

    const yPie = ALTO_PAGINA - 40;
    doc.save().moveTo(MARGEN, yPie - 6).lineTo(MARGEN + ANCHO_UTIL, yPie - 6).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
    doc.font('Helvetica').fontSize(7.5).fillColor(COLOR_SUAVE);
    doc.text(d.documento.codigo, MARGEN, yPie, { width: ANCHO_UTIL / 2, align: 'left', lineBreak: false });
    doc.text(`Fecha de emisión: ${fechaCorta(d.documento.fecha)}`, MARGEN + ANCHO_UTIL / 2, yPie, { width: ANCHO_UTIL / 2, align: 'right', lineBreak: false });

    doc.page.margins.top = margenes.top;
    doc.page.margins.bottom = margenes.bottom;
  }
}

/* ------------------------------------------------------------------ Formatos */

function oGuion(valor: string | null | undefined): string {
  return valor?.trim() || SIN_DATO;
}

function numeroODato(valor: number | null): string {
  return valor === null ? SIN_DATO : String(valor);
}

function categoriaDe(codigo: string | null | undefined): string {
  if (!codigo) return SIN_DATO;
  return ETIQUETAS_CATEGORIA_TOXICOLOGICA[codigo as CategoriaToxicologica] ?? codigo;
}

function metros(valor: number): string {
  return `${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(valor)} m²`;
}

function tieneMedicionContratada(valor: number | null | undefined): valor is number {
  // El adaptador de PDF de la API puede convertir un área contratada nula en 0.
  return valor != null && valor !== 0;
}

function maximoContratado(valores: Array<number | null | undefined>): number | undefined {
  const medidos = valores.filter(tieneMedicionContratada);
  return medidos.length > 0 ? Math.max(...medidos) : undefined;
}

function metrosContratados(valor: number | null | undefined): string {
  return tieneMedicionContratada(valor) ? metros(valor) : SIN_DATO;
}

/** "22" → "22 °C"; un valor que ya trae texto se deja como se registró. */
function conUnidad(valor: string | null, unidad: string): string {
  if (!valor) return SIN_DATO;
  return /^\d+([.,]\d+)?$/.test(valor) ? `${valor} ${unidad}` : valor;
}

function unirConY(partes: string[]): string {
  return partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} Y ${partes[partes.length - 1]}`;
}

/** AAAA-MM-DD → dd/mm/aaaa; otro formato se deja tal cual. */
function fechaCorta(fecha: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : fecha;
}

/** dd/mm/aaaa HH:mm en hora de Lima (UTC-5, sin horario de verano). */
function fechaHoraLima(iso: string): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`;
}
