import { limpiarNombreProveedor, type Proveedor, type ProveedorRegistro } from '@gafer/contracts';
import { repartirError, type ErroresDeServidor } from '../../cliente-expediente/model/errores-servidor';

/** Datos del formulario de proveedor; los opcionales vacíos se mandan como nulos. */
export interface DatosProveedor {
  razonSocial: string;
  ruc: string;
  contactoNombre: string;
  contactoTelefono: string;
  contactoCorreo: string;
}

const CAMPOS: ReadonlyArray<keyof DatosProveedor> = ['razonSocial', 'ruc', 'contactoNombre', 'contactoTelefono', 'contactoCorreo'];

export function datosDeProveedor(p: Proveedor): DatosProveedor {
  return {
    razonSocial: p.razonSocial,
    ruc: p.ruc ?? '',
    contactoNombre: p.contactoNombre ?? '',
    contactoTelefono: p.contactoTelefono ?? '',
    contactoCorreo: p.contactoCorreo ?? '',
  };
}

const textoONulo = (v: string) => v.trim() || null;

/** Cuerpo del alta y de la edición; el estado se cambia desde la lista. */
export function registroDeProveedor(d: DatosProveedor): ProveedorRegistro {
  return {
    razonSocial: limpiarNombreProveedor(d.razonSocial),
    ruc: textoONulo(d.ruc),
    contactoNombre: textoONulo(d.contactoNombre),
    contactoTelefono: textoONulo(d.contactoTelefono),
    contactoCorreo: textoONulo(d.contactoCorreo),
  };
}

export function campoDeRutaProveedor(ruta: string): keyof DatosProveedor | null {
  return CAMPOS.find((c) => c === ruta) ?? null;
}

/** Reparte un error del API entre los campos del formulario y un mensaje general. */
export function camposDeErrorProveedor(error: unknown): ErroresDeServidor<keyof DatosProveedor> {
  return repartirError(error, campoDeRutaProveedor, (mensaje) => (/raz[oó]n social/i.test(mensaje) ? { razonSocial: mensaje } : null));
}
