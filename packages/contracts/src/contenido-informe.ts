import { z } from 'zod';
import { CampoPersonalizadoInformeSchema, HallazgoZonaSchema } from './formulario-configurable';

const texto = z.string().nullable();
const numero = z.number().finite().nullable();
const textos = z.array(z.string());

export const ImagenInformeSchema = z.object({
  id: z.string(),
  tipo: z.enum(['PHOTO', 'SIGNATURE']),
  etiqueta: z.string(),
  capturadaEn: texto,
  pendiente: z.boolean(),
  soloPendiente: z.boolean().optional(),
});
export type ImagenInforme = z.infer<typeof ImagenInformeSchema>;

export const ContenidoInformeSchema = z.object({
  servicio: z.object({
    tipo: texto,
    fecha: texto,
    horaInicio: texto,
    horaFin: texto,
    areas: texto,
    areaTotalM2: z.number().positive().finite().nullish(),
    areaTratadaM2: numero.optional(),
    areaSegunContrato: z.boolean(),
  }),
  personal: z.array(z.object({ nombre: z.string(), cargo: texto })),
  insumos: z.array(z.object({
    nombre: texto,
    principioActivo: texto,
    registroDigesa: texto,
    concentracion: texto,
    dosis: texto,
    lote: texto,
    vencimiento: texto,
    cantidad: numero,
    unidad: texto,
    zonas: texto,
  })),
  equipos: textos,
  metodos: textos,
  detalleServicio: z.object({
    tipo: z.enum(['DSS', 'DSF', 'LRA', 'LTG']),
    campos: z.array(z.object({ etiqueta: z.string(), valor: z.string() })),
    dispositivos: z.array(z.object({
      titulo: z.string(),
      filas: z.array(z.object({ codigo: texto, ubicacion: texto, estado: texto, capturas: numero })),
    })),
  }).nullable(),
  diagnostico: z.object({
    estadoGeneral: texto,
    nivelInfestacion: texto,
    /** §4.12 — ausente en registros anteriores. */
    tipoInfestacion: texto.optional(),
    hallazgos: textos,
    /** §4.12 — hallazgos asociados a una zona o área. */
    hallazgosZona: z.array(HallazgoZonaSchema).optional(),
    detalle: texto,
  }),
  accionesCorrectivas: textos,
  observaciones: textos,
  recomendaciones: textos,
  condicionesAmbientales: z.object({ temperatura: texto, humedad: texto, viento: texto }),
  conformidad: z.object({
    contacto: texto,
    cargo: texto,
    responsableNoDisponible: z.boolean().nullable(),
    motivo: texto,
    observacionesCliente: texto,
  }),
  drt: z.object({
    actividad: texto,
    tipoCebo: texto,
    tipoCeboOtro: texto,
    /** Texto del tipo de cebo vigente al cierre (§13); ausente en contenidos anteriores. */
    tipoCeboEtiqueta: texto.optional(),
    componenteActivo: texto,
    lotes: z.array(z.object({ lote: z.string(), vencimiento: texto })),
    cebosInstalados: numero,
    cebosConsumidos: numero,
    cebosRepuestos: numero,
    tipoTrampa: texto,
    trampasInstaladas: numero,
    trampasActivadas: numero,
    especies: textos,
    capturas: z.array(z.object({ especie: z.string(), cantidad: z.number().finite() })),
    estaciones: z.array(z.object({
      numero,
      plano: texto,
      zona: texto,
      tipo: texto,
      estado: texto,
      consumoGramos: numero,
      repuestoGramos: numero,
      observacion: texto,
    })),
  }).nullable(),
  imagenes: z.array(ImagenInformeSchema),
  /** §4.5 — campos que agregó el Administrador, con la etiqueta congelada al registrar. */
  camposPersonalizados: z.array(CampoPersonalizadoInformeSchema).optional(),
});
export type ContenidoInforme = z.infer<typeof ContenidoInformeSchema>;
