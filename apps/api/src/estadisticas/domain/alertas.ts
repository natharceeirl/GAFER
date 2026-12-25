import { codigoEnFrase, REGLAS_ALERTAS } from '@gafer/contracts';
import type { Alerta, SeveridadAlerta } from '@gafer/contracts';
import { estadoDelMapa, type VisitaMapa } from '../../mapa-murino/domain/mapa';
import { fechaHoyLima } from '../../shared/fecha-hoy';

/**
 * GAF-74: reglas de las alertas del panel de control. Lógica pura: recibe los hechos ya leídos de la base y decide
 * qué alertas hay hoy. Las definiciones están documentadas en @gafer/contracts (alertas.ts).
 */

/** Servicio activo con certificado obligatorio y vigencia, y la fecha en que vence su último certificado. */
export interface CertificadoServicio {
  servicioId: string;
  tipoServicio: string;
  proyectoNombre: string;
  clienteId: string;
  codigoCorto: string;
  /** Última inspección cerrada del servicio + vigencia_dias (AAAA-MM-DD). */
  vence: string;
  /** Valor crudo de `camposExtra.anticipacionAlertaDias` del cliente; puede faltar o ser inválido. */
  anticipacionCliente: unknown;
  /** Certificado de saneamiento emitido para la última inspección del servicio (la que vence), si se emitió. */
  certificadoId?: string | null;
}

export interface DocumentoEnRevision {
  documentoId: string;
  /** `null`: en revisión el documento aún no tiene número (se asigna al aprobar, spec §2). */
  codigo: string | null;
  clienteId: string;
  codigoCorto: string;
  /** Momento de la última transición a ENVIADO_A_REVISION. */
  enviadoEn: Date;
}

export interface SolicitudCorreccionInforme {
  documentoId: string;
  /** `null` si el informe aún no se aprobó. */
  codigo: string | null;
  clienteId: string;
  codigoCorto: string;
  solicitadoPor: string;
  motivo: string;
  solicitadaEn: Date;
  ultimaDevolucion: Date | null;
}

export interface ClienteUltimoServicio {
  clienteId: string;
  codigoCorto: string;
  /** Última inspección cerrada del cliente (AAAA-MM-DD); null si nunca recibió servicio. */
  ultimoServicio: string | null;
  /** Fecha de alta del cliente (AAAA-MM-DD). */
  alta: string;
}

export interface PlanoConHistorial {
  planoId: string;
  planoNombre: string;
  proyectoId: string;
  proyectoNombre: string;
  clienteId: string;
  codigoCorto: string;
  /** Visitas con registro en el plano, de la más antigua a la más reciente. */
  visitas: VisitaMapa[];
}

/** Equipo OPERATIVO con fecha de próximo mantenimiento (spec §7.5). */
export interface EquipoMantenimiento {
  equipoId: string;
  codigoInterno: string;
  nombre: string;
  /** AAAA-MM-DD. */
  proximoMantenimiento: string;
}

const DIA_MS = 86_400_000;
const HORA_MS = 3_600_000;
const LARGO_MAXIMO_MOTIVO = 200;

function aUtc(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / DIA_MS);
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function enteroPositivo(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isInteger(valor) && valor > 0 ? valor : null;
}

/** Anticipación del sistema (`configuracion_sistema.parametros`); sin dato válido, 30 días. */
export function anticipacionDelSistema(parametros: Record<string, unknown>): number {
  return enteroPositivo(parametros[REGLAS_ALERTAS.claveAnticipacionSistema]) ?? REGLAS_ALERTAS.anticipacionCertificadoPorDefecto;
}

/** La ficha del cliente manda; si no tiene un entero positivo, se usa la del sistema. */
export function anticipacionDelCliente(valor: unknown, porDefecto: number): number {
  return enteroPositivo(valor) ?? porDefecto;
}

export function alertasDeCertificados(certificados: readonly CertificadoServicio[], hoy: string, porDefecto: number): Alerta[] {
  return certificados.flatMap((c) => {
    const dias = diasEntre(hoy, c.vence);
    if (dias > anticipacionDelCliente(c.anticipacionCliente, porDefecto)) return [];
    const cuando = dias < 0 ? `venció hace ${plural(-dias, 'día', 'días')}` : dias === 0 ? 'vence hoy' : `vence en ${plural(dias, 'día', 'días')}`;
    return [
      {
        id: `CERTIFICADO_POR_VENCER:${c.servicioId}`,
        categoria: 'CERTIFICADO_POR_VENCER' as const,
        severidad: dias < 0 ? ('ALTA' as const) : ('MEDIA' as const),
        entidad: {
          tipo: 'CLIENTE' as const,
          clienteId: c.clienteId,
          codigoCorto: c.codigoCorto,
          servicioId: c.servicioId,
          ...(c.certificadoId ? { certificadoId: c.certificadoId } : {}),
        },
        mensaje: `${c.codigoCorto}: el certificado de ${c.tipoServicio} (${c.proyectoNombre}) ${cuando}`,
        fecha: c.vence,
      },
    ];
  });
}

export function alertasDeDocumentos(documentos: readonly DocumentoEnRevision[], ahora: Date): Alerta[] {
  return documentos.flatMap((d) => {
    const horas = Math.floor((ahora.getTime() - d.enviadoEn.getTime()) / HORA_MS);
    if (ahora.getTime() - d.enviadoEn.getTime() <= REGLAS_ALERTAS.horasDocumentoPendiente * HORA_MS) return [];
    return [
      {
        id: `DOCUMENTO_PENDIENTE:${d.documentoId}`,
        categoria: 'DOCUMENTO_PENDIENTE' as const,
        severidad: 'MEDIA' as const,
        entidad: { tipo: 'DOCUMENTO' as const, documentoId: d.documentoId, codigo: d.codigo, clienteId: d.clienteId, codigoCorto: d.codigoCorto },
        mensaje: `${d.codigoCorto}: el documento ${codigoEnFrase(d.codigo)} espera revisión hace ${horas} h`,
        fecha: fechaHoyLima(d.enviadoEn),
      },
    ];
  });
}

export function alertasDeCorrecciones(solicitudes: readonly SolicitudCorreccionInforme[]): Alerta[] {
  const porInforme = new Map<string, SolicitudCorreccionInforme>();
  for (const solicitud of solicitudes) {
    if (solicitud.ultimaDevolucion && solicitud.ultimaDevolucion > solicitud.solicitadaEn) continue;
    const anterior = porInforme.get(solicitud.documentoId);
    if (!anterior || solicitud.solicitadaEn > anterior.solicitadaEn) porInforme.set(solicitud.documentoId, solicitud);
  }

  return Array.from(porInforme.values(), (s): Alerta => {
    const caracteres = Array.from(s.motivo.trim());
    const motivo = caracteres.length > LARGO_MAXIMO_MOTIVO
      ? `${caracteres.slice(0, LARGO_MAXIMO_MOTIVO - 1).join('').trimEnd()}…`
      : caracteres.join('');
    return {
      id: `CORRECCION_SOLICITADA:${s.documentoId}`,
      categoria: 'CORRECCION_SOLICITADA',
      severidad: 'MEDIA',
      entidad: { tipo: 'DOCUMENTO', documentoId: s.documentoId, codigo: s.codigo, clienteId: s.clienteId, codigoCorto: s.codigoCorto },
      mensaje: `${s.codigoCorto}: ${s.solicitadoPor} pide corregir ${s.codigo ?? 'el informe sin número'}: ${motivo}`,
      fecha: fechaHoyLima(s.solicitadaEn),
    };
  });
}

export function alertasDeClientesSinServicio(clientes: readonly ClienteUltimoServicio[], hoy: string): Alerta[] {
  return clientes.flatMap((c) => {
    const desde = c.ultimoServicio ?? c.alta;
    const dias = diasEntre(desde, hoy);
    if (dias < REGLAS_ALERTAS.diasClienteSinServicio) return [];
    return [
      {
        id: `CLIENTE_SIN_SERVICIO:${c.clienteId}`,
        categoria: 'CLIENTE_SIN_SERVICIO' as const,
        severidad: 'BAJA' as const,
        entidad: { tipo: 'CLIENTE' as const, clienteId: c.clienteId, codigoCorto: c.codigoCorto, servicioId: null },
        mensaje: c.ultimoServicio
          ? `${c.codigoCorto}: sin servicio hace ${dias} días (último el ${c.ultimoServicio})`
          : `${c.codigoCorto}: sin ningún servicio desde su alta hace ${dias} días`,
        fecha: desde,
      },
    ];
  });
}

/** Estaciones en aura ROJO al cierre de la última visita registrada de cada plano (misma regla del Mapa Murino). */
export function alertasDeAuraRoja(planos: readonly PlanoConHistorial[]): Alerta[] {
  return planos.flatMap((p) => {
    if (p.visitas.length === 0) return [];
    const ultima = p.visitas[p.visitas.length - 1];
    return estadoDelMapa(p.visitas, p.visitas.length - 1)
      .filter((e) => e.estacion.colorAura === 'ROJO')
      .sort((a, b) => a.estacion.numero - b.estacion.numero)
      .map((e) => ({
        id: `ESTACION_AURA_ROJA:${e.estacion.id}`,
        categoria: 'ESTACION_AURA_ROJA' as const,
        severidad: 'ALTA' as const,
        entidad: {
          tipo: 'ESTACION' as const,
          estacionId: e.estacion.id,
          numero: e.estacion.numero,
          planoId: p.planoId,
          planoNombre: p.planoNombre,
          proyectoId: p.proyectoId,
          proyectoNombre: p.proyectoNombre,
          clienteId: p.clienteId,
          codigoCorto: p.codigoCorto,
        },
        mensaje: `${p.codigoCorto}: la estación ${e.estacion.numero} del plano ${p.planoNombre} (${p.proyectoNombre}) está en aura roja`,
        fecha: ultima.fecha,
      }));
  });
}

/** Spec §7.5: alerta de mantenimiento programado; ALTA si ya venció, MEDIA dentro de la anticipación. */
export function alertasDeMantenimientoEquipos(equipos: readonly EquipoMantenimiento[], hoy: string, anticipacion: number): Alerta[] {
  return equipos.flatMap((e) => {
    const dias = diasEntre(hoy, e.proximoMantenimiento);
    if (dias > anticipacion) return [];
    const cuando = dias < 0 ? `venció hace ${plural(-dias, 'día', 'días')}` : dias === 0 ? 'vence hoy' : `vence en ${plural(dias, 'día', 'días')}`;
    return [
      {
        id: `EQUIPO_MANTENIMIENTO:${e.equipoId}`,
        categoria: 'EQUIPO_MANTENIMIENTO' as const,
        severidad: dias < 0 ? ('ALTA' as const) : ('MEDIA' as const),
        entidad: { tipo: 'EQUIPO' as const, equipoId: e.equipoId, codigoInterno: e.codigoInterno, nombre: e.nombre },
        mensaje: `${e.codigoInterno} (${e.nombre}): el mantenimiento programado ${cuando}`,
        fecha: e.proximoMantenimiento,
      },
    ];
  });
}

const PESO_SEVERIDAD: Record<SeveridadAlerta, number> = { ALTA: 0, MEDIA: 1, BAJA: 2 };

/** De la más grave a la más leve; a igual severidad, la más antigua primero (orden estable). */
export function ordenarAlertas(alertas: readonly Alerta[]): Alerta[] {
  return [...alertas].sort((a, b) => PESO_SEVERIDAD[a.severidad] - PESO_SEVERIDAD[b.severidad] || a.fecha.localeCompare(b.fecha));
}
