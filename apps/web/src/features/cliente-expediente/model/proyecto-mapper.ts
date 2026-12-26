import type { EstadoActivoInactivo, Moneda, ProyectoActualizacion, ProyectoDetalle, ProyectoRegistro } from '@gafer/contracts';
import { repartirError, type ErroresDeServidor } from './errores-servidor';
import type { ServicioContratado } from './servicio-mapper';
import type { DatosProyecto } from './validaciones';

/**
 * Traducción entre el API de sedes (`/mantenimiento/proyectos`) y el modelo de vista.
 * Diferencias que se resuelven aquí:
 *  - `direccionSede` es `direccion` en la vista y `observaciones` nulo se muestra como cadena vacía.
 *  - El estado no viaja en el alta ni en la edición: tiene sus propias rutas (`activar` / `desactivar`).
 */

/** Sede de un cliente con los servicios contratados en ella (§7.2). */
export interface ProyectoExpediente {
  id: string;
  clienteId: string;
  nombre: string;
  direccion: string;
  distrito: string;
  provincia: string;
  departamento: string;
  contactoNombre: string;
  contactoCargo: string;
  contactoTelefono: string;
  observaciones: string;
  estado: EstadoActivoInactivo;
  servicios: ServicioContratado[];
  montoPresupuestado?: number | null;
  moneda?: Moneda | null;
  /** Spec §7.1: DNI de la persona natural (sedes del cliente VARIOS). */
  dniPersona?: string | null;
}

export function proyectoDeApi(api: ProyectoDetalle, servicios: ServicioContratado[]): ProyectoExpediente {
  return {
    id: api.id,
    clienteId: api.clienteId,
    nombre: api.nombre,
    direccion: api.direccionSede,
    distrito: api.distrito,
    provincia: api.provincia,
    departamento: api.departamento,
    contactoNombre: api.contactoNombre,
    contactoCargo: api.contactoCargo,
    contactoTelefono: api.contactoTelefono,
    observaciones: api.observaciones ?? '',
    estado: api.estado,
    servicios,
    ...(api.dniPersona ? { dniPersona: api.dniPersona } : {}),
    ...(api.montoPresupuestado !== undefined ? { montoPresupuestado: api.montoPresupuestado } : {}),
    ...(api.moneda !== undefined ? { moneda: api.moneda } : {}),
  };
}

export function datosDeProyecto(p: ProyectoExpediente): DatosProyecto {
  return {
    nombre: p.nombre,
    direccion: p.direccion,
    distrito: p.distrito,
    provincia: p.provincia,
    departamento: p.departamento,
    contactoNombre: p.contactoNombre,
    contactoCargo: p.contactoCargo,
    contactoTelefono: p.contactoTelefono,
    contactoTelefonoOriginal: p.contactoTelefono,
    observaciones: p.observaciones,
    montoPresupuestado: p.montoPresupuestado !== null && p.montoPresupuestado !== undefined ? String(p.montoPresupuestado) : '',
    moneda: p.moneda ?? 'PEN',
    nombreOriginal: p.nombre,
    ...(p.dniPersona ? { dniPersona: p.dniPersona } : {}),
  };
}

function montoPresupuestadoDe(d: DatosProyecto): number | null {
  if (!d.montoPresupuestado || d.montoPresupuestado.trim() === '') return null;
  return Number(d.montoPresupuestado);
}

function ficha(d: DatosProyecto) {
  const monto = montoPresupuestadoDe(d);
  return {
    direccionSede: d.direccion.trim(),
    distrito: d.distrito.trim(),
    provincia: d.provincia.trim(),
    departamento: d.departamento.trim(),
    contactoNombre: d.contactoNombre.trim(),
    contactoCargo: d.contactoCargo.trim(),
    contactoTelefono: d.contactoTelefono.trim(),
    observaciones: d.observaciones.trim() === '' ? null : d.observaciones.trim(),
    montoPresupuestado: monto,
    moneda: monto !== null ? ((d.moneda as 'PEN' | 'USD') || 'PEN') : null,
    // Spec §7.1: solo las sedes de VARIOS llevan DNI; vacío no se manda.
    ...(d.dniPersona?.trim() ? { dniPersona: d.dniPersona.trim() } : {}),
  };
}

/** Cuerpo de `POST /mantenimiento/proyectos`; el estado inicial lo fija el servidor (ACTIVO). */
export function registroDeProyecto(clienteId: string, d: DatosProyecto): ProyectoRegistro {
  const { montoPresupuestado, moneda, ...resto } = ficha(d);
  // Al registrar, un monto vacío se omite del cuerpo (no se envía null).
  const montos = montoPresupuestado === null ? {} : { montoPresupuestado, moneda };
  return { clienteId, nombre: d.nombre.trim(), ...resto, ...montos };
}

/**
 * Cuerpo de `PATCH /mantenimiento/proyectos/:id`: el cliente propietario no cambia. El nombre solo viaja si cambió
 * (spec §7.2: la regla de 4 a 20 caracteres aplica a nombres nuevos; una sede histórica se edita sin tocarlo).
 */
export function actualizacionDeProyecto(d: DatosProyecto): ProyectoActualizacion {
  const nombre = d.nombre.trim();
  const { contactoTelefono, ...resto } = ficha(d);
  // El teléfono solo viaja si cambió: uno guardado antes de la regla de 9 dígitos no bloquea la edición del resto.
  const cuerpo = contactoTelefono === d.contactoTelefonoOriginal?.trim() ? resto : { ...resto, contactoTelefono };
  return nombre === d.nombreOriginal ? cuerpo : { nombre, ...cuerpo };
}

/** Campo del formulario al que corresponde una ruta del cuerpo del API. */
export function campoDeRutaProyecto(ruta: string): keyof DatosProyecto | null {
  const campos: Record<string, keyof DatosProyecto> = {
    nombre: 'nombre',
    direccionSede: 'direccion',
    distrito: 'distrito',
    provincia: 'provincia',
    departamento: 'departamento',
    contactoNombre: 'contactoNombre',
    contactoCargo: 'contactoCargo',
    contactoTelefono: 'contactoTelefono',
    observaciones: 'observaciones',
    montoPresupuestado: 'montoPresupuestado',
    monto_presupuestado: 'montoPresupuestado',
    moneda: 'moneda',
    dniPersona: 'dniPersona',
  };
  return campos[ruta] ?? null;
}

/** Reparte un error del API entre los campos del formulario de la sede y un mensaje general. */
export function camposDeErrorProyecto(error: unknown): ErroresDeServidor<keyof DatosProyecto> {
  return repartirError(error, campoDeRutaProyecto, (mensaje) =>
    /nombre/i.test(mensaje) ? { nombre: 'Este cliente ya tiene una sede con ese nombre.' } : null,
  );
}
