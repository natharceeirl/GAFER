import { CrearPlanoSchema } from '@gafer/contracts';
import { errorDeImagenPlano } from '../../mapa-murino/model/imagen-plano';
import type { ClienteFila } from './cliente-fila';
import type { DatosProyecto } from './validaciones';

/**
 * Reglas del alta rápida (GAF-99) para dos casos frecuentes: la empresa que no tiene sedes (se registra una sede
 * PRINCIPAL con los datos del cliente, así se respeta CLIENTE → PROYECTO → SERVICIO) y el plano del local en
 * desratización, que casi nunca cambia y se carga una sola vez al dar de alta al cliente.
 */

/** Nombre de la sede por defecto; cumple la regla de nombres de sede (4 a 20 mayúsculas sin espacios). */
export const NOMBRE_SEDE_PRINCIPAL = 'PRINCIPAL';

/** Datos de ubicación que el cliente no tiene en su ficha y la sede exige. */
export interface UbicacionSede {
  distrito: string;
  provincia: string;
  departamento: string;
}

/** Sede PRINCIPAL: dirección fiscal y contacto principal del cliente, con la ubicación indicada. */
export function sedePrincipalDe(cliente: ClienteFila, ubicacion: UbicacionSede): DatosProyecto {
  return {
    nombre: NOMBRE_SEDE_PRINCIPAL,
    direccion: cliente.direccionFiscal.trim(),
    distrito: ubicacion.distrito,
    provincia: ubicacion.provincia,
    departamento: ubicacion.departamento,
    contactoNombre: cliente.contacto.nombre,
    contactoCargo: cliente.contacto.cargo,
    contactoTelefono: cliente.contacto.telefono,
    observaciones: '',
  };
}

/** La sede PRINCIPAL ya registrada del cliente, si existe: se reutiliza en lugar de crear otra. */
export function sedePrincipalRegistrada<T extends { nombre: string }>(sedes: T[]): T | undefined {
  return sedes.find((s) => s.nombre === NOMBRE_SEDE_PRINCIPAL);
}

/** El plano del local solo se usa en desratización (mapa murino). */
export const pideElPlano = (tipoServicio: string) => tipoServicio === 'DRT';

export const NOMBRE_PLANO_INICIAL = 'Planta principal';

export interface ErroresPlano {
  nombre?: string;
  archivo?: string;
}

/** Valida el nombre (como el alta de planos) y la imagen (PNG o JPEG hasta 10 MB) antes de enviarlos. */
export function erroresDelPlano(nombre: string, archivo: File | null): ErroresPlano {
  const e: ErroresPlano = {};
  if (nombre.trim() === '') {
    e.nombre = 'Escriba el nombre del plano.';
  } else {
    const resultado = CrearPlanoSchema.shape.nombre.safeParse(nombre);
    if (!resultado.success) e.nombre = `${resultado.error.issues[0].message}.`;
  }
  if (!archivo) e.archivo = 'Elija la imagen del plano.';
  else {
    const motivo = errorDeImagenPlano(archivo);
    if (motivo) e.archivo = motivo;
  }
  return e;
}
