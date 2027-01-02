import { ClaveNuevaSchema, ConfiguracionSistemaActualizacionSchema, EquipoRegistroSchema, InsumoRegistroSchema, PersonalRegistroSchema, ProveedorRegistroSchema, PREFIJO_RESOLUCION_SANITARIA_PDF, TAMANO_MAXIMO_PDF_MANTENIMIENTO } from '@gafer/contracts';
import { MENSAJE_CORREO, type Errores } from '../../cliente-expediente/model/validaciones';
import { actualizacionDeConfiguracion, campoDeRutaConfiguracion, type DatosConfiguracion } from './configuracion-mapper';
import { campoDeRutaEquipo, registroDeEquipo, type DatosEquipo } from './equipo-mapper';
import { campoDeRutaInsumo, registroDeInsumo, type DatosInsumo } from './insumo-mapper';
import { campoDeRutaPersonal, registroDePersonal, telefonoSinCambios, type DatosPersonal } from './personal-mapper';
import { campoDeRutaProveedor, registroDeProveedor, type DatosProveedor } from './proveedor-mapper';

const OBLIGATORIO = 'Campo obligatorio.';

const vacio = (v: string) => v.trim() === '';

const normalizarRegistro = (v: string) => v.trim().toUpperCase();

/**
 * Valida el insumo con el esquema de alta de `@gafer/contracts` (el mismo del API). Los textos de los esquemas
 * ya vienen en español; solo se completan los genéricos de zod. La unicidad del registro DIGESA se revisa aquí
 * contra los registros de los demás insumos ya cargados, porque el API solo la comprueba en el alta (409) y no en
 * la edición.
 */
export function validarInsumo(
  d: DatosInsumo,
  registrosDeOtrosInsumos: string[] = [],
  { exigirResolucion = true }: { exigirResolucion?: boolean } = {},
): Errores<keyof DatosInsumo> {
  const e: Errores<keyof DatosInsumo> = {};
  const resultado = InsumoRegistroSchema.safeParse(registroDeInsumo(d));

  if (!resultado.success) {
    for (const incidencia of resultado.error.issues) {
      const campo = campoDeRutaInsumo(String(incidencia.path[0]));
      if (!campo || e[campo]) continue;
      if (campo === 'ingredientesActivos') {
        e[campo] = 'Complete el nombre y la concentración de cada ingrediente activo.';
        continue;
      }
      e[campo] = incidencia.code === 'too_small' || incidencia.code === 'invalid_type' || incidencia.code === 'invalid_enum_value' ? OBLIGATORIO : incidencia.message;
    }
  }
  const registro = normalizarRegistro(d.registroDigesa);
  if (!e.registroDigesa && registro !== '' && registrosDeOtrosInsumos.some((r) => normalizarRegistro(r) === registro)) {
    e.registroDigesa = 'Ya existe un insumo con ese registro DIGESA.';
  }
  if (d.presentacion === '') e.presentacion = OBLIGATORIO;
  if (d.unidadMedida === '') e.unidadMedida = OBLIGATORIO;
  if (d.fichaTecnicaKey === '') e.fichaTecnicaKey = 'Cargue la ficha técnica en formato PDF.';
  if (d.hojaMsdsKey === '') e.hojaMsdsKey = 'Cargue la hoja MSDS en formato PDF.';
  // Spec §7.4: obligatoria en el alta; un insumo antiguo sin ella se puede seguir editando (la pantalla lo avisa).
  if (d.resolucionKey === '') {
    if (exigirResolucion) e.resolucionKey = 'Cargue la autorización DIGESA (resolución directoral) en formato PDF.';
    else delete e.resolucionKey;
  }
  return e;
}

/** Valida el equipo con el esquema de alta de `@gafer/contracts`. La unicidad del código interno la resuelve el servidor (409). */
export function validarEquipo(d: DatosEquipo): Errores<keyof DatosEquipo> {
  const e: Errores<keyof DatosEquipo> = {};
  const resultado = EquipoRegistroSchema.safeParse(registroDeEquipo(d));
  if (resultado.success) return e;

  for (const incidencia of resultado.error.issues) {
    const campo = campoDeRutaEquipo(String(incidencia.path[0]));
    if (!campo || e[campo]) continue;
    e[campo] = incidencia.code === 'too_small' || incidencia.code === 'invalid_type' || incidencia.code === 'invalid_enum_value' ? OBLIGATORIO : incidencia.message;
  }
  if (d.tipo === '') e.tipo = OBLIGATORIO;
  if (vacio(d.codigoInterno)) e.codigoInterno = OBLIGATORIO;
  if (vacio(d.nombre)) e.nombre = OBLIGATORIO;
  return e;
}

/** Valida el proveedor con el esquema de alta de `@gafer/contracts`. La unicidad de la razón social la resuelve el servidor (409). */
export function validarProveedor(d: DatosProveedor): Errores<keyof DatosProveedor> {
  const e: Errores<keyof DatosProveedor> = {};
  const resultado = ProveedorRegistroSchema.safeParse(registroDeProveedor(d));
  for (const incidencia of resultado.error?.issues ?? []) {
    const campo = campoDeRutaProveedor(String(incidencia.path[0]));
    if (!campo || e[campo]) continue;
    if (incidencia.code === 'too_small') e[campo] = OBLIGATORIO;
    else if (incidencia.code === 'invalid_string' && incidencia.validation === 'email') e[campo] = MENSAJE_CORREO;
    else e[campo] = incidencia.message;
  }
  return e;
}

/** DNI y usuarios de las demás personas ya cargadas (en edición, sin la que se edita). */
export interface PersonalExistente {
  dnis: string[];
  usuarios: string[];
}

/**
 * Valida el personal con el esquema de alta de `@gafer/contracts`. La unicidad del DNI y del usuario la confirma el
 * servidor (409); aquí se adelanta con las personas ya cargadas, sin distinguir mayúsculas en el usuario.
 */
export function validarPersonal(d: DatosPersonal, existentes: PersonalExistente = { dnis: [], usuarios: [] }): Errores<keyof DatosPersonal> {
  const e: Errores<keyof DatosPersonal> = {};
  const resultado = PersonalRegistroSchema.safeParse(registroDePersonal(d));

  if (!resultado.success) {
    for (const incidencia of resultado.error.issues) {
      const campo = campoDeRutaPersonal(String(incidencia.path[0]));
      if (!campo || e[campo] || (campo === 'telefono' && telefonoSinCambios(d))) continue;
      e[campo] = vacio(d[campo] ?? '') || incidencia.code === 'invalid_enum_value' ? OBLIGATORIO : incidencia.message;
    }
  }
  if (d.cargo === '') e.cargo = OBLIGATORIO;

  if (!e.dni && existentes.dnis.includes(d.dni.trim())) e.dni = 'Ya hay una persona registrada con ese DNI.';
  const usuario = d.usuario.trim().toUpperCase();
  if (usuario !== '' && existentes.usuarios.some((u) => u.trim().toUpperCase() === usuario)) e.usuario = 'Ya hay una persona con ese usuario.';
  return e;
}

/** Valida el Director Técnico y la resolución sanitaria con el esquema de actualización de `@gafer/contracts`. */
/**
 * Clave nueva de una persona (GAF-96): la misma política del API (ClaveNuevaSchema, 12 a 128 caracteres) y
 * la confirmación, que debe coincidir.
 */
export function validarClaveNueva(clave: string, confirmacion: string): Errores<'clave' | 'confirmacion'> {
  const errores: Errores<'clave' | 'confirmacion'> = {};
  if (clave === '') errores.clave = OBLIGATORIO;
  else {
    const resultado = ClaveNuevaSchema.safeParse(clave);
    if (!resultado.success) errores.clave = resultado.error.issues[0].message;
  }
  if (confirmacion === '') errores.confirmacion = OBLIGATORIO;
  else if (!errores.clave && confirmacion !== clave) errores.confirmacion = 'Las contraseñas no coinciden.';
  return errores;
}

export function validarConfiguracion(d: DatosConfiguracion): Errores<keyof DatosConfiguracion> {
  const e: Errores<keyof DatosConfiguracion> = {};
  const resultado = ConfiguracionSistemaActualizacionSchema.safeParse(actualizacionDeConfiguracion(d));
  if (resultado.success) return e;

  for (const incidencia of resultado.error.issues) {
    const campo = campoDeRutaConfiguracion(incidencia.path.join('.'));
    if (!campo || e[campo]) continue;
    const valor = d[campo];
    e[campo] = typeof valor === 'string' && vacio(valor) ? OBLIGATORIO : incidencia.message;
  }
  return e;
}

/** Tamaño máximo de la imagen de la firma: 1 MB, porque viaja dentro de la configuración como texto. */
export const TAMANO_MAXIMO_FIRMA = 1024 * 1024;

export function validarFirma(archivo: File): string | null {
  if (archivo.type !== 'image/png' && archivo.type !== 'image/jpeg') return 'La firma debe ser una imagen PNG o JPG.';
  if (archivo.size > TAMANO_MAXIMO_FIRMA) return 'La imagen pesa más de 1 MB. Cargue una más liviana.';
  return null;
}

/** Tamaño máximo de un PDF de Mantenimiento. */
export const TAMANO_MAXIMO_PDF = TAMANO_MAXIMO_PDF_MANTENIMIENTO;

/** Revisa en el navegador, antes de pedir la URL de subida, que el archivo sea un PDF de tamaño razonable. */
export function validarPdf(archivo: File): string | null {
  if (archivo.type !== 'application/pdf') return 'El archivo debe ser un PDF.';
  if (archivo.size === 0) return 'El archivo está vacío.';
  if (archivo.size > TAMANO_MAXIMO_PDF) return 'El PDF pesa más de 10 MB. Cargue uno más liviano.';
  return null;
}

export type CarpetaPdf = 'ficha-tecnica' | 'hoja-msds' | 'resolucion-directoral' | 'resolucion-sanitaria';

/**
 * Cada subida recibe una clave nueva para que un reemplazo no sobrescriba el PDF vigente antes de guardar.
 */
export function claveDePdf(carpeta: CarpetaPdf): string {
  const prefijo = carpeta === 'resolucion-sanitaria' ? PREFIJO_RESOLUCION_SANITARIA_PDF : `insumos/${carpeta}/`;
  return `${prefijo}${crypto.randomUUID()}.pdf`;
}
