import type { ClienteActualizacion, ClienteDetalle, ClienteRegistro, ResumenClienteFila, ResumenClientesQuery } from '@gafer/contracts';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { CLAVES_CONTACTOS_ADICIONALES, camposAdicionalesDe, camposExtraDe, contactosAdicionalesDe } from './campos-adicionales';
import type { ClienteFila } from './cliente-fila';
import type { DatosCliente, Errores } from './validaciones';

/**
 * Único punto de traducción entre el API de clientes (`/mantenimiento/clientes`) y el modelo de vista.
 * Diferencias que se resuelven aquí:
 *  - `giroNegocio` es `giro` en la vista y el contacto llega plano (`contactoNombre`…) pero se muestra agrupado.
 *  - El API no guarda la anticipación de la alerta de vencimiento: se persiste en `camposExtra.anticipacionAlertaDias`.
 *  - Los campos adicionales del cliente (spec §7.1) también van en `camposExtra`; al editar se reenvía la bolsa completa.
 *  - El API de clientes no trae último servicio ni próximo vencimiento: llegan como `null` y se completan con el resumen
 *    de clientes del panel (`GET /estadisticas/clientes/resumen`, GAF-71) mediante `conResumen`.
 */

/** Fila de la cartera: lo que el listado del API alcanza a mostrar. */
export type ClienteListado = Pick<
  ClienteFila,
  'id' | 'codigoCorto' | 'razonSocial' | 'ruc' | 'giro' | 'ultimoServicio' | 'proximoVencimiento' | 'estado'
> & {
  /** Fecha de alta (ISO) para ordenar por «Más recientes»; null si el API no la envía. */
  creadoEn?: string | null;
};

/** Elemento de `GET /mantenimiento/clientes` (ClienteResponseDto). */
export interface ClienteResumenApi {
  id: string;
  razonSocial: string;
  ruc: string;
  codigoCorto: string;
  estado: 'ACTIVO' | 'INACTIVO';
  giroNegocio: string;
  contactoNombre: string;
  contactoTelefono: string;
  contactoCorreo: string;
  createdAt?: string | null;
}

export const ANTICIPACION_ALERTA_POR_DEFECTO = 30;
const CLAVE_ANTICIPACION = 'anticipacionAlertaDias';

export function anticipacionDe(camposExtra: Record<string, unknown> | undefined): number {
  const dias = camposExtra?.[CLAVE_ANTICIPACION];
  return typeof dias === 'number' && Number.isInteger(dias) && dias > 0 ? dias : ANTICIPACION_ALERTA_POR_DEFECTO;
}

export function listadoDeApi(api: ClienteResumenApi): ClienteListado {
  return {
    id: api.id,
    codigoCorto: api.codigoCorto,
    razonSocial: api.razonSocial,
    ruc: api.ruc,
    giro: api.giroNegocio,
    ultimoServicio: null,
    proximoVencimiento: null,
    estado: api.estado,
    creadoEn: api.createdAt ?? null,
  };
}

/**
 * Período con que se pide el resumen de clientes para la cartera y el expediente: el último año hasta hoy. El último
 * servicio y el próximo vencimiento no dependen del período (GAF-71); solo hace falta uno válido.
 */
export function periodoDelResumen(hoy: string): ResumenClientesQuery {
  const [a, m, d] = hoy.split('-');
  return { desde: `${Number(a) - 1}-${m}-${d === '29' && m === '02' ? '28' : d}`, hasta: hoy };
}

/** Completa el último servicio y el próximo vencimiento con los del resumen de clientes (mismas definiciones, GAF-71). */
export function conResumen<T extends { id: string; ultimoServicio: string | null; proximoVencimiento: string | null }>(
  cliente: T,
  resumen: readonly ResumenClienteFila[] | undefined,
): T {
  const fila = resumen?.find((r) => r.clienteId === cliente.id);
  if (!fila) return cliente;
  return { ...cliente, ultimoServicio: fila.ultimoServicio, proximoVencimiento: fila.proximoVencimiento };
}

export function filaDeApi(api: ClienteDetalle): ClienteFila {
  return {
    id: api.id,
    codigoCorto: api.codigoCorto,
    razonSocial: api.razonSocial,
    ruc: api.ruc,
    giro: api.giroNegocio,
    direccionFiscal: api.direccionFiscal,
    contacto: {
      nombre: api.contactoNombre,
      cargo: api.contactoCargo,
      telefono: api.contactoTelefono,
      correo: api.contactoCorreo,
    },
    ultimoServicio: null,
    proximoVencimiento: null,
    anticipacionAlertaDias: anticipacionDe(api.camposExtra),
    camposExtra: api.camposExtra ?? {},
    estado: api.estado,
  };
}

export function datosDeFila(c: ClienteFila): DatosCliente {
  const campos = camposAdicionalesDe(c.camposExtra);
  const contactos = contactosAdicionalesDe(c.camposExtra);
  const contactosGuardados = CLAVES_CONTACTOS_ADICIONALES.filter((clave) => contactos[clave] !== undefined);
  return {
    razonSocial: c.razonSocial,
    ruc: c.ruc,
    codigoCorto: c.codigoCorto,
    direccionFiscal: c.direccionFiscal,
    giro: c.giro,
    contactoNombre: c.contacto.nombre,
    contactoCargo: c.contacto.cargo,
    contactoTelefono: c.contacto.telefono,
    contactoTelefonoOriginal: c.contacto.telefono,
    contactoCorreo: c.contacto.correo,
    estado: c.estado,
    camposAdicionales: campos.editables,
    camposExtraOcultos: campos.ocultos,
    ...contactos,
    ...(contactosGuardados.length > 0 ? { contactosGuardados } : {}),
  };
}

function ficha(d: DatosCliente, anticipacionAlertaDias: number) {
  return {
    razonSocial: d.razonSocial.trim(),
    direccionFiscal: d.direccionFiscal.trim(),
    giroNegocio: d.giro.trim(),
    contactoNombre: d.contactoNombre.trim(),
    contactoCargo: d.contactoCargo.trim(),
    contactoTelefono: d.contactoTelefono.trim(),
    contactoCorreo: d.contactoCorreo.trim(),
    camposExtra: {
      ...camposExtraDe(d.camposAdicionales ?? [], d.camposExtraOcultos ?? {}, anticipacionAlertaDias),
      ...contactosAdicionalesDe(d),
    },
  };
}

/** Cuerpo de `POST /mantenimiento/clientes`; el estado inicial lo fija el servidor (ACTIVO). */
export function registroDeDatos(d: DatosCliente, anticipacionAlertaDias: number): ClienteRegistro {
  return { ...ficha(d, anticipacionAlertaDias), ruc: d.ruc.trim(), codigoCorto: d.codigoCorto.trim() };
}

/** Cuerpo de `PATCH /mantenimiento/clientes/:id`: el RUC y el código corto no cambian (§2) y el estado tiene sus propias rutas. */
export function actualizacionDeDatos(d: DatosCliente, anticipacionAlertaDias: number): ClienteActualizacion {
  const { contactoTelefono, ...resto } = ficha(d, anticipacionAlertaDias);
  // El API fusiona camposExtra por clave. Una lista guardada se vacía enviando [].
  for (const clave of d.contactosGuardados ?? []) {
    resto.camposExtra[clave] ??= [];
  }
  // El teléfono solo viaja si cambió: uno guardado antes de la regla de 9 dígitos no bloquea la edición del resto.
  return contactoTelefono === d.contactoTelefonoOriginal?.trim() ? resto : { ...resto, contactoTelefono };
}

/** Campo del formulario al que corresponde una ruta del cuerpo del API. */
export function campoDeRuta(ruta: string): keyof DatosCliente | null {
  const campos: Record<string, keyof DatosCliente> = {
    razonSocial: 'razonSocial',
    ruc: 'ruc',
    codigoCorto: 'codigoCorto',
    direccionFiscal: 'direccionFiscal',
    giroNegocio: 'giro',
    contactoNombre: 'contactoNombre',
    contactoCargo: 'contactoCargo',
    contactoTelefono: 'contactoTelefono',
    contactoCorreo: 'contactoCorreo',
  };
  return campos[ruta] ?? null;
}

export interface ErroresDeServidor {
  campos: Errores<keyof DatosCliente>;
  /** Mensaje para mostrar sobre el formulario cuando el error no es de un campo concreto. */
  general: string | null;
}

/** Reparte un error del API entre los campos del formulario y un mensaje general. */
export function camposDeError(error: unknown): ErroresDeServidor {
  if (!(error instanceof ErrorApi)) return { campos: {}, general: mensajeDeError(error) };

  if (error.tipo === 'validacion') {
    const campos: Errores<keyof DatosCliente> = {};
    for (const [ruta, mensaje] of Object.entries(error.campos)) {
      const campo = campoDeRuta(ruta);
      if (campo) campos[campo] = mensaje;
    }
    return { campos, general: error.message };
  }

  if (error.tipo === 'conflicto') {
    if (/\bRUC\b/.test(error.message)) return { campos: { ruc: 'Ya hay un cliente registrado con ese RUC.' }, general: null };
    if (/código corto/i.test(error.message)) {
      return { campos: { codigoCorto: 'Ese código ya lo usa otro cliente.' }, general: null };
    }
  }

  return { campos: {}, general: error.message };
}
