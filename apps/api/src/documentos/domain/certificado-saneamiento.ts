import { codigoEnFrase, ETIQUETAS_ESTADO_DOCUMENTO, NOMBRES_TIPO_SERVICIO, vigenciaCertificado, type CertificadoSaneamiento, type ProductoCertificado } from '@gafer/contracts';
import type { EstadoDocumento } from './documento';
import type { TipoDocumento } from './ports/numerador-correlativo.port';
import type { CertificadoEmitidoLectura, ServicioCertificable } from './ports/certificado.port';

/**
 * Reglas del Certificado de Saneamiento Ambiental. Lógica pura: recibe el informe, el servicio de su inspección y el
 * certificado ya emitido (si hay) y decide si se puede emitir y con qué datos.
 *
 * Decisión: el certificado se emite directamente APROBADO. Su contenido sale del informe, que ya pasó la revisión del
 * Supervisor (por eso solo un informe APROBADO o ENVIADO es certificable); una segunda revisión no agregaría control.
 */

/** Lo que las reglas miran del informe de origen. */
export interface InformeCertificable {
  id: string;
  /** `null` mientras el informe no se aprueba (el número se asigna al aprobar). */
  codigo: string | null;
  tipo: TipoDocumento;
  estado: EstadoDocumento;
  inspeccionId: string | null;
}

const ESTADOS_CERTIFICABLES: readonly EstadoDocumento[] = ['APROBADO', 'ENVIADO'];

/** Por qué no se puede emitir el certificado del informe; `null` si se puede. */
export function motivoNoEmitible(
  informe: InformeCertificable,
  origen: ServicioCertificable | null,
  existente: CertificadoEmitidoLectura | null,
): string | null {
  const codigo = codigoEnFrase(informe.codigo);
  if (informe.tipo !== 'INFORME') return `Solo se emite un certificado sobre un informe: ${codigo} es un ${informe.tipo}`;
  if (existente) return `El informe ${codigo} ya tiene el certificado ${existente.codigo}`;
  if (!informe.inspeccionId || !origen) return `El informe ${codigo} no sale de una inspección: no hay servicio que certificar`;
  const servicio = NOMBRES_TIPO_SERVICIO[origen.servicio.tipo] ?? origen.servicio.tipo;
  if (!origen.servicio.requiereCertificado) return `El servicio de ${servicio} del informe ${codigo} no requiere certificado`;
  if (origen.servicio.vigenciaDias === null || origen.servicio.vigenciaDias <= 0) {
    return `El servicio de ${servicio} requiere certificado pero no tiene configurada la vigencia en días`;
  }
  if (!ESTADOS_CERTIFICABLES.includes(informe.estado)) return `El informe ${codigo} aún no está aprobado (estado actual: ${ETIQUETAS_ESTADO_DOCUMENTO[informe.estado]})`;
  if (!origen.inspeccion.fechaEjecucion) return `La inspección ${origen.inspeccion.codigo} no tiene fecha de ejecución registrada`;
  return null;
}

/** El servicio requiere certificado (aunque hoy no se pueda emitir). */
export function requiereCertificado(informe: InformeCertificable, origen: ServicioCertificable | null): boolean {
  return informe.tipo === 'INFORME' && origen?.servicio.requiereCertificado === true;
}

/** Datos que se congelan al emitir. Lanza si el certificado no se puede emitir. */
export function armarCertificado(informe: InformeCertificable, origen: ServicioCertificable | null, fechaEmision: string): CertificadoSaneamiento {
  const motivo = motivoNoEmitible(informe, origen, null);
  if (motivo || !origen) throw new Error(motivo ?? 'Certificado no emitible');
  // Un informe aprobado siempre tiene número (migración 026): sin él, el certificado no tendría a qué remitir.
  if (!informe.codigo) throw new Error(`El informe ${informe.id} está aprobado pero no tiene número correlativo`);
  const fechaServicio = origen.inspeccion.fechaEjecucion as string;
  const vigenciaDias = origen.servicio.vigenciaDias as number;
  return {
    version: 1,
    informeId: informe.id,
    informeCodigo: informe.codigo,
    inspeccionId: origen.inspeccion.id,
    inspeccionCodigo: origen.inspeccion.codigo,
    servicioId: origen.servicio.id,
    tiposServicio: [origen.servicio.tipo],
    fechaServicio,
    fechaEmision,
    vigenciaDias,
    vigenteHasta: vigenciaCertificado(fechaServicio, vigenciaDias),
    areaTratadaM2: origen.servicio.areaTratarM2,
    productos: productosSinRepetir(origen.productos),
  };
}

/** Un producto aplicado en varios consumos aparece una vez (por nombre y registro); sin nombre no se lista. */
export function productosSinRepetir(productos: readonly ProductoCertificado[]): ProductoCertificado[] {
  const vistos = new Set<string>();
  const resultado: ProductoCertificado[] = [];
  for (const p of productos) {
    const nombre = p.nombre.trim();
    const registroDigesa = p.registroDigesa.trim();
    const clave = `${nombre.toLowerCase()}|${registroDigesa.toLowerCase()}`;
    if (!nombre || vistos.has(clave)) continue;
    vistos.add(clave);
    resultado.push({ nombre, registroDigesa });
  }
  return resultado;
}
