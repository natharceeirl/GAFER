import {
  AgregarItemCatalogoTextoSchema,
  AsignarClavePersonalSchema,
  CambioEstadoEquipoSchema,
  CatalogoTextoActualizacionSchema,
  ClienteActualizacionSchema,
  ClienteRegistroSchema,
  ConfiguracionSistemaActualizacionSchema,
  ConsultaAuditoriaFiltrosSchema,
  EquipoActualizacionSchema,
  EquipoRegistroSchema,
  GenerarDownloadUrlSchema,
  GenerarUploadUrlSchema,
  ConfirmarEvidenciaSchema,
  InsumoActualizacionSchema,
  InsumoRegistroSchema,
  PersonalActualizacionSchema,
  PersonalRegistroSchema,
  ProyectoActualizacionSchema,
  ProyectoRegistroSchema,
  PREFIJO_RESOLUCION_SANITARIA_PDF,
  RucSchema,
  CambioEstadoTrabajoSchema,
  ServicioContratadoActualizacionSchema,
  ServicioContratadoRegistroSchema,
} from '@gafer/contracts';
import { z } from 'zod';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class CrearClienteDto extends createZodDtoDocumentado(ClienteRegistroSchema, {
  razonSocial: 'Kappa Renovacion S.A.',
  ruc: '20508565446',
  codigoCorto: 'VET-INSTAL',
  direccionFiscal: 'Av. Las Palmas 123, Mollendo',
  giroNegocio: 'Generación Eléctrica',
  contactoNombre: 'Carlos Ramos',
  contactoCargo: 'Jefe de SSOMA',
  contactoTelefono: '958123456',
  contactoCorreo: 'cramos@kappa.pe',
  camposExtra: {},
}) {}

export class ActualizarClienteDto extends createZodDtoDocumentado(ClienteActualizacionSchema, {
  razonSocial: 'Kappa Renovacion S.A.C.',
  direccionFiscal: 'Av. Las Palmas 456, Mollendo',
  giroNegocio: 'Generación Eléctrica y Térmica',
  contactoNombre: 'Carlos Ramos Mejia',
  contactoCargo: 'Gerente SSOMA',
  contactoTelefono: '958999888',
  contactoCorreo: 'cramos_nuevo@kappa.pe',
  camposExtra: {},
}) {}

export class CrearProyectoDto extends createZodDtoDocumentado(ProyectoRegistroSchema, {
  clienteId: 'c1111111-1111-4111-8111-111111111111',
  nombre: 'PLANTA_SUR',
  direccionSede: 'Carretera Costanera Km 12',
  distrito: 'Mollendo',
  provincia: 'Islay',
  departamento: 'Arequipa',
  contactoNombre: 'Mario Vargas',
  contactoCargo: 'Supervisor de Planta',
  contactoTelefono: '954987654',
  observaciones: 'Requerido pase médico y EPP',
  montoPresupuestado: 15000.5,
  moneda: 'PEN',
  dniPersona: '45891234',
}) {}

export class ActualizarProyectoDto extends createZodDtoDocumentado(ProyectoActualizacionSchema, {
  nombre: 'PLANTA_SUR_MOD',
  direccionSede: 'Carretera Costanera Km 14',
  distrito: 'Mollendo',
  provincia: 'Islay',
  departamento: 'Arequipa',
  contactoNombre: 'Mario Vargas Peña',
  contactoCargo: 'Jefe de Planta',
  contactoTelefono: '954999888',
  observaciones: 'Acceso por garita 2',
  montoPresupuestado: 18000,
  moneda: 'USD',
  dniPersona: '45891234',
}) {}

export class CrearServicioContratadoDto extends createZodDtoDocumentado(ServicioContratadoRegistroSchema, {
  proyectoId: 'a1111111-1111-4111-8111-111111111111',
  tipoServicio: 'DSF',
  frecuencia: 'MENSUAL',
  areaTotalM2: null,
  areaTratarM2: null,
  insumosAutorizados: ['i1111111-1111-4111-8111-111111111111'],
  equiposAutorizados: ['e1111111-1111-4111-8111-111111111111'],
  dosisReferencial: { 'i1111111-1111-4111-8111-111111111111': '5 ml / Litro de agua' },
  requiereCertificado: true,
  vigenciaDias: 30,
  monto: 450.0,
  moneda: 'PEN',
  observaciones: 'Ingreso por la puerta 3; coordinar con vigilancia',
}) {}

export class ActualizarServicioContratadoDto extends createZodDtoDocumentado(ServicioContratadoActualizacionSchema, {
  frecuencia: 'BIMESTRAL',
  areaTotalM2: 6000,
  areaTratarM2: 4000,
  insumosAutorizados: ['i1111111-1111-4111-8111-111111111111'],
  equiposAutorizados: ['e1111111-1111-4111-8111-111111111111'],
  dosisReferencial: { 'i1111111-1111-4111-8111-111111111111': '10 ml / Litro de agua' },
  requiereCertificado: true,
  vigenciaDias: 60,
  monto: 500,
  moneda: 'USD',
  observaciones: 'Ingreso por la puerta 3',
}) {}

export class CambiarEstadoTrabajoServicioDto extends createZodDtoDocumentado(CambioEstadoTrabajoSchema, {
  estado: 'CANCELADO',
  motivo: 'El cliente suspendió el contrato',
}) {}

/** Ejemplo ficticio de la ficha técnica (no corresponde a ningún producto real). */
const EJEMPLO_FICHA_TECNICA_INSUMO = {
  resolucionRegistro: 'R.D. N° 0000-2026/DEMO/SA',
  fechaVencimientoRegistro: '2029-06-20',
  categoriaToxicologica: 'II',
  antidoto: 'No tiene antídoto específico; tratamiento sintomático.',
  periodoReingreso: '2 a 4 horas',
  ingredientesActivos: [{ nombre: 'Ingrediente Demo A', concentracion: '20%' }],
  formulacion: 'Concentrado Emulsionable (EC)',
  grupoQuimico: 'Grupo Demo',
  modoAccion: 'IRAC 0Z (demo)',
  claseUso: 'Plaguicida de uso industrial y salud pública',
  titularRegistro: 'Titular Demo S.A.C.',
  presentacionesComerciales: ['1 L', '4 L'],
};

export class CrearInsumoDto extends createZodDtoDocumentado(InsumoRegistroSchema, {
  nombreComercial: 'Cipermetrina 25%',
  principioActivo: 'Cipermetrina',
  presentacion: 'LIQUIDO',
  unidadMedida: 'L',
  registroDigesa: 'RD-1425-2024/DIGESA/SA',
  concentracion: '25% p/v',
  dosisEstandar: '5 ml / Litro de agua',
  fichaTecnicaKey: 'insumos/fichas/cipermetrina-25.pdf',
  hojaMsdsKey: 'insumos/msds/cipermetrina-25.pdf',
  resolucionKey: 'insumos/resoluciones/rd-1425.pdf',
  proveedor: 'Proveedor Demo S.A.',
  ...EJEMPLO_FICHA_TECNICA_INSUMO,
}) {}

export class ActualizarInsumoDto extends createZodDtoDocumentado(InsumoActualizacionSchema, {
  nombreComercial: 'Cipermetrina 50% Ultra Concentrada (REFORMULADO 2028)',
  principioActivo: 'Cipermetrina Pura',
  presentacion: 'ESPUMA_2',
  unidadMedida: 'L',
  registroDigesa: 'RD-9999-2028/DIGESA/SA',
  concentracion: '50% p/v',
  dosisEstandar: '2.5 ml/L',
  fichaTecnicaKey: 'insumos/fichas/cipermetrina-50.pdf',
  hojaMsdsKey: 'insumos/msds/cipermetrina-50.pdf',
  resolucionKey: 'insumos/resoluciones/rd-9999.pdf',
  proveedor: 'Proveedor Demo S.A.',
  ...EJEMPLO_FICHA_TECNICA_INSUMO,
}) {}

export class CrearEquipoDto extends createZodDtoDocumentado(EquipoRegistroSchema, {
  codigoInterno: 'EQ-NEB-01',
  nombre: 'Nebulizadora ULV Vector Fog C-150',
  tipo: 'NEBULIZACION',
  marcaModelo: 'Vector Fog C-150',
  estadoOperativo: 'OPERATIVO',
  fechaAdquisicion: '2026-01-15',
  ultimoMantenimiento: '2026-06-01',
  proximoMantenimiento: '2026-12-01',
  observaciones: 'Boquilla de repuesto en almacén',
}) {}

export class CambiarEstadoEquipoDto extends createZodDtoDocumentado(CambioEstadoEquipoSchema, {
  estadoOperativo: 'MANTENIMIENTO',
}) {}

export class ActualizarEquipoDto extends createZodDtoDocumentado(EquipoActualizacionSchema, {
  nombre: 'Nebulizadora ULV Vector Fog C-150 Plus',
  tipo: 'ULV_PORTATIL',
  marcaModelo: 'Vector Fog C-150+',
  estadoOperativo: 'MANTENIMIENTO',
  ultimoMantenimiento: '2026-09-01',
  proximoMantenimiento: '2027-03-01',
  observaciones: 'Revisar motor',
}) {}

export class CrearPersonalDto extends createZodDtoDocumentado(PersonalRegistroSchema, {
  dni: '45892312',
  nombres: 'Juan',
  apellidos: 'Perez Gomez',
  cargo: 'TECNICO_OPERADOR',
  telefono: '958123456',
  usuario: 'JPEREZ',
}) {}

export class ActualizarPersonalDto extends createZodDtoDocumentado(PersonalActualizacionSchema, {
  nombres: 'Juan Carlos',
  apellidos: 'Perez Gomez',
  cargo: 'SUPERVISOR',
  telefono: '958999111',
}) {}

export class AsignarClavePersonalDto extends createZodDtoDocumentado(AsignarClavePersonalSchema, {
  clave: 'Gafer2026!Segura',
}) {}


export class GenerarUploadUrlDto extends createZodDtoDocumentado(GenerarUploadUrlSchema, {
  key: 'insumos/fichas/ficha-cipermetrina.pdf',
  contentType: 'application/pdf',
}) {}

export class ConfirmarEvidenciaDto extends createZodDtoDocumentado(ConfirmarEvidenciaSchema, {
  key: 'inspections/INS_a1111111-1111-4111-8111-111111111111/photos/PH_f1.jpg',
}) {}

export class GenerarDownloadUrlDto extends createZodDtoDocumentado(GenerarDownloadUrlSchema, {
  key: 'insumos/fichas/ficha-cipermetrina.pdf',
}) {}

export class ActualizarCatalogoTextoDto extends createZodDtoDocumentado(CatalogoTextoActualizacionSchema, {
  items: ['CUCARACHA AMERICANA (Periplaneta americana)', 'MOSCA DOMESTICA (Musca domestica)'],
}) {}

export class AgregarItemCatalogoTextoDto extends createZodDtoDocumentado(AgregarItemCatalogoTextoSchema, {
  item: 'ROEDOR DE TECHO (Rattus rattus)',
}) {}

const ActualizarConfiguracionSchema = ConfiguracionSistemaActualizacionSchema.extend({
  parametros: z.object({
    empresa: z.object({
      razonSocial: z.string().trim().min(1, 'Ingrese la razón social').optional(),
      ruc: RucSchema.optional(),
      direccion: z.string().trim().optional(),
      telefono: z.string().trim().optional(),
      resolucionSanitariaKey: z.string().refine(esClaveResolucionSanitaria, {
        message: 'La clave debe ser de un PDF de resolución sanitaria',
      }).nullable().optional(),
    }).passthrough().nullable().optional(),
  }).passthrough().optional().describe('Parámetros globales del sistema, incluidos los datos de la empresa para PDF'),
});

export function esClaveResolucionSanitaria(clave: string): boolean {
  return clave.startsWith(PREFIJO_RESOLUCION_SANITARIA_PDF) &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$/i.test(clave.slice(PREFIJO_RESOLUCION_SANITARIA_PDF.length));
}

export class ActualizarConfiguracionDto extends createZodDtoDocumentado(ActualizarConfiguracionSchema, {
  director: {
    nombre: 'Ing. Director Demo',
    cip: '84512',
    firma: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=',
  },
  resolucionSanitaria: '0023-2024-DESA/MINSA',
  parametros: { empresa: { razonSocial: 'Empresa Demo S.A.C.', ruc: '20123456786' } },
}) {}

export class ConsultaAuditoriaDto extends createZodDtoDocumentado(ConsultaAuditoriaFiltrosSchema, {
  modulo: 'MANTENIMIENTO',
  accion: 'ACTUALIZAR_CATALOGO_TEXTO',
  entidad: 'catalogo_texto',
  entidadId: 'hallazgos',
  actorUsuario: 'ADMIN',
  actorRol: 'ADMINISTRADOR',
  texto: 'Roedores',
  desde: '2026-01-01',
  hasta: '2026-12-31',
  limit: 20,
  offset: 0,
}) {}

