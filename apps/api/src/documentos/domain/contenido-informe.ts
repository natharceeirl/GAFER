import { inspeccionDeClaveEvidencia, type ContenidoInforme } from '@gafer/contracts';
import type { InspeccionPdf, RegistroServicioPdf, ServicioPdf } from './ports/pdf.ports';
import type { FirmaInformeResuelta } from './ports/contenido-informe.port';
import type { EvidenciaRegistrada } from './ports/evidencias-inspeccion.port';
import {
  conEtiquetasHistoricas,
  consumosDesdeSnapshot,
  equiposDesdeSnapshot,
  estacionesDesdeActa,
  firmantesInternosDesdeRegistro,
  personalDesdeInspeccion,
  type ObservacionesInforme,
  type RegistroSincronizado,
} from './contenido-pdf-inspeccion';

export function proyectarContenidoInforme(
  inspeccion: InspeccionPdf | null,
  servicio: Omit<ServicioPdf, 'equipos'> | null,
  snapshot: Record<string, unknown>,
  tecnicos: ReadonlyArray<{ nombre: string }>,
  registro: RegistroServicioPdf | null,
  observaciones: ObservacionesInforme,
  acta: unknown,
  opciones?: {
    planos: ReadonlyMap<string, string>;
    registrosEstacion: readonly unknown[];
  },
): Omit<ContenidoInforme, 'imagenes'> {
  const conformidad = registro?.conformidad;
  const drt = conEtiquetasHistoricas(registro, snapshot)?.controlRoedores;
  return {
    servicio: {
      tipo: servicio?.tipoServicio ?? null,
      fecha: inspeccion?.fechaEjecucion ?? null,
      horaInicio: inspeccion?.horaInicio ?? null,
      horaFin: inspeccion?.horaFin ?? null,
      areas: registro?.areas ?? null,
      areaTotalM2: servicio?.areaTotalM2 ?? null,
      areaTratadaM2: registro?.areaTratadaM2 ?? servicio?.areaTratarM2 ?? null,
      areaSegunContrato: registro?.areaTratadaM2 == null && servicio?.areaTratarM2 != null,
    },
    personal: personalDesdeInspeccion(snapshot, tecnicos).map(({ nombre, cargo }) => ({ nombre, cargo })),
    insumos: consumosDesdeSnapshot(snapshot).map(({ nombre, principioActivo, registroDigesa, concentracion, dosis, lote, vencimiento, cantidad, unidad, zonas }) => ({
      nombre, principioActivo, registroDigesa, concentracion, dosis, lote, vencimiento, cantidad, unidad, zonas,
    })),
    equipos: equiposDesdeSnapshot(snapshot),
    metodos: registro?.metodos ?? [],
    detalleServicio: registro?.detalle ?? null,
    diagnostico: registro?.diagnostico ?? { estadoGeneral: null, nivelInfestacion: null, hallazgos: [], detalle: null },
    accionesCorrectivas: registro?.acciones ?? [],
    observaciones: observaciones.observaciones,
    recomendaciones: observaciones.recomendaciones,
    condicionesAmbientales: registro?.condiciones ?? { temperatura: null, humedad: null, viento: null },
    conformidad: {
      contacto: conformidad?.nombre ?? null,
      cargo: conformidad?.cargo ?? null,
      responsableNoDisponible: conformidad?.responsableNoDisponible || null,
      motivo: conformidad?.motivo ?? null,
      observacionesCliente: observaciones.observacionesCliente ?? (registro?.origen === 'DRT' ? observaciones.observaciones[0] ?? null : null),
    },
    drt: drt ? {
      ...drt,
      tipoCeboOtro: drt.tipoCeboOtro ?? null,
      ...(drt.tipoCeboEtiqueta ? { tipoCeboEtiqueta: drt.tipoCeboEtiqueta } : {}),
      componenteActivo: drt.componenteActivo ?? null,
      lotes: drt.lotes ?? [],
      capturas: drt.capturas ?? [],
      estaciones: estacionesDesdeActa(acta, opciones?.planos, opciones?.registrosEstacion),
    } : null,
    ...(registro?.camposPersonalizados?.length ? { camposPersonalizados: registro.camposPersonalizados } : {}),
  };
}

/** Selección y autorización compartidas entre el PDF y su vista previa. */
export async function resolverFirmasInforme(
  inspeccionId: string | null,
  firmaCliente: string | null,
  campo: RegistroSincronizado | null,
  responsableNoDisponible: boolean,
  evidencias: readonly EvidenciaRegistrada[],
  resolver: (valor: string | null | undefined, origen: string, permiteClave: (clave: string) => boolean) => Promise<Buffer | null>,
): Promise<FirmaInformeResuelta[]> {
  const { tecnico, supervisor } = firmantesInternosDesdeRegistro(campo?.accion ?? null, campo?.payload);
  const registradas = evidencias.filter((e) => e.tipo === 'SIGNATURE');
  const guardada = firmaCliente?.trim();
  // Fuera de DRT la app no sube la firma del cliente como archivo: viaja dentro del registro de campo (`firma`).
  const enRegistro = (campo?.payload as { firma?: unknown } | null | undefined)?.firma;
  const firmaDelRegistro = typeof enRegistro === 'string' ? enRegistro : null;
  const firmas = [
    {
      id: 'firma-cliente',
      etiqueta: 'Conformidad del cliente',
      valor: responsableNoDisponible ? null : guardada || registradas[registradas.length - 1]?.storageKey || firmaDelRegistro,
      firmante: null,
    },
    { id: 'firma-tecnico', etiqueta: 'Técnico encargado', valor: tecnico?.firma, firmante: tecnico },
    { id: 'firma-supervisor', etiqueta: 'Supervisor de campo', valor: supervisor?.firma, firmante: supervisor },
  ];
  return Promise.all(firmas.map(async ({ id, etiqueta, valor, firmante }) => {
    const evidencia = registradas.find((e) => e.storageKey === valor);
    const bytes = await resolver(valor, etiqueta, (clave) => {
      const origen = inspeccionDeClaveEvidencia(clave);
      if (origen !== null) return origen === inspeccionId?.toLowerCase() && /\/signatures\//i.test(clave);
      if (evidencia) return true;
      // La clave histórica de cliente se asigna al propio documento desde el servidor.
      return id === 'firma-cliente' && clave === guardada && /^documentos\/firmas\/[A-Za-z0-9_-]+\.(png|jpe?g)$/i.test(clave);
    });
    return { id, etiqueta, bytes, evidencia, firmante };
  }));
}
