/**
 * Corrección de un servicio que el Supervisor devolvió (OBSERVADO): arma, con lo que el servidor guardó del envío,
 * el borrador que el técnico corrige y reenvía. Al finalizar, el teléfono borra su borrador; la copia íntegra de lo
 * enviado está en el servidor (GET .../datos-correccion).
 */
import type { ActaServicioDrtBorrador, DatosCorreccion, ResumenServicioTecnico } from '@gafer/contracts';
import {
  crearFormularioCampo,
  type ConfigServicioBorrador,
  type FormularioCampo,
  type InsumoAplicado,
} from './formulario-campo';
import { drtLocalDesdeActa } from './drt-visita';

export interface CorreccionArmada {
  /** Configuración del servicio (sede, tipo, certificado, insumos y equipos autorizados). Siempre viene. */
  configServicio: ConfigServicioBorrador;
  /** Formulario de campo con lo enviado; `undefined` si el servidor no tiene uno (la pantalla lo crea desde la configuración). */
  formulario?: FormularioCampo;
  /** Acta DRT con lo enviado; `undefined` si no hay una utilizable. */
  acta?: ActaServicioDrtBorrador;
}

type Objeto = Record<string, unknown>;

const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Campos que solo importan para el cierre y que el formulario reabierto no hereda. */
const QUITAR_DEL_ACTA = ['cerradaEnRevision', 'cerradoPor'] as const;

/**
 * Superpone lo enviado sobre la base sin dejar que un valor del tipo equivocado dañe el formulario: un campo cuyo valor
 * base es una lista, un texto o un booleano solo se reemplaza por otro del mismo tipo; los campos opcionales
 * (que la base no trae) se toman tal cual.
 */
function superponer(base: FormularioCampo, enviado: Objeto): FormularioCampo {
  const resultado: Objeto = { ...(base as unknown as Objeto) };
  for (const [clave, valor] of Object.entries(enviado)) {
    if (valor === undefined) continue;
    const actual = resultado[clave];
    if (Array.isArray(actual)) {
      if (Array.isArray(valor)) resultado[clave] = valor;
    } else if (typeof actual === 'string') {
      if (typeof valor === 'string') resultado[clave] = valor;
    } else if (typeof actual === 'boolean') {
      if (typeof valor === 'boolean') resultado[clave] = valor;
    } else if (actual === undefined || actual === null) {
      // Opcional que la base no trae (firmas, certificado, detalle...): se conserva lo enviado.
      resultado[clave] = valor;
    } else if (typeof actual === typeof valor) {
      resultado[clave] = valor;
    }
  }
  return resultado as unknown as FormularioCampo;
}

/**
 * Insumos del formulario: primero los autorizados (con lo que el técnico registró encima, si lo marcó) y después los
 * que se enviaron y no figuran en la configuración, para no perder nada.
 */
function mezclarInsumos(base: InsumoAplicado[], enviados: unknown): InsumoAplicado[] {
  if (!Array.isArray(enviados)) return base;
  const lista = enviados.filter((i): i is InsumoAplicado => esObjeto(i) && typeof i.insumoId === 'string');
  const porId = new Map(lista.map((i) => [i.insumoId, i]));
  const mezclados = base.map((b) => (porId.has(b.insumoId)
    // Los lotes con stock son los de la descarga actual, no los del día del envío.
    ? { ...b, ...porId.get(b.insumoId)!, ...(b.lotesDisponibles ? { lotesDisponibles: b.lotesDisponibles } : {}) }
    : b));
  const conocidos = new Set(base.map((b) => b.insumoId));
  return [...mezclados, ...lista.filter((i) => !conocidos.has(i.insumoId))];
}

function actaUtilizable(acta: Objeto | null): ActaServicioDrtBorrador | undefined {
  if (!acta) return undefined;
  if (typeof acta.servicioId !== 'string' || !esObjeto(acta.firmas) || !Array.isArray(acta.planillaEstaciones)) return undefined;
  const resto = { ...acta };
  for (const clave of QUITAR_DEL_ACTA) delete resto[clave];
  return resto as unknown as ActaServicioDrtBorrador;
}

export function construirCorreccion(datos: DatosCorreccion, servicio: ResumenServicioTecnico): CorreccionArmada {
  const c = datos.configServicio;
  const observacionSupervisor = servicio.observacion?.motivo.trim();
  const configServicio: ConfigServicioBorrador = {
    ...(observacionSupervisor ? { observacionSupervisor } : {}),
    proyectoId: c.proyectoId,
    ...(c.sedeDireccion ? { sedeDireccion: c.sedeDireccion } : {}),
    tipoServicio: c.tipoServicio,
    requiereCertificado: c.requiereCertificado,
    insumosAutorizados: c.insumosAutorizados,
    dosisReferencial: c.dosisReferencial,
    equiposAutorizados: c.equiposAutorizados,
  };
  const acta = actaUtilizable(datos.acta);
  if (!datos.campo) return { configServicio, ...(acta ? { acta } : {}) };

  const base = crearFormularioCampo({
    cliente: { razonSocial: servicio.clienteRazonSocial || 'Cliente no especificado' },
    sede: { id: c.proyectoId, nombre: servicio.sedeNombre || 'Sede no especificada', direccion: c.sedeDireccion },
    servicio: { id: datos.servicioId, tipo: servicio.servicioTipo || c.tipoServicio, ...configServicio },
  });
  const enviado = datos.campo;
  const superpuesto = superponer(base, enviado);
  const formulario: FormularioCampo = {
    ...superpuesto,
    insumos: mezclarInsumos(base.insumos, enviado.insumos),
    // El catálogo de equipos ofrecidos es siempre el de la configuración; los marcados son los del envío.
    equiposCatalogo: base.equiposCatalogo,
    estado: 'BORRADOR',
    // `drtLocal` no viaja al servidor: se reconstruye desde el acta.
    ...(base.tipoServicio === 'DRT' || superpuesto.tipoServicio === 'DRT' ? { drtLocal: drtLocalDesdeActa(acta) } : {}),
  };
  return { configServicio, formulario, ...(acta ? { acta } : {}) };
}
