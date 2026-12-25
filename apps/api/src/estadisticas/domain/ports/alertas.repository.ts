import type { CertificadoServicio, ClienteUltimoServicio, DocumentoEnRevision, EquipoMantenimiento, PlanoConHistorial, SolicitudCorreccionInforme } from '../alertas';

/**
 * GAF-74: hechos que necesitan las reglas de alertas. Todo es de clientes ACTIVO; las reglas deciden qué alerta.
 */
export interface AlertasRepository {
  /** `configuracion_sistema.parametros` del registro global ({} si no existe). */
  parametrosSistema(): Promise<Record<string, unknown>>;
  /** Servicios ACTIVO con certificado obligatorio, vigencia y al menos una inspección cerrada. */
  certificados(): Promise<CertificadoServicio[]>;
  /** Documentos que hoy están en ENVIADO_A_REVISION. */
  documentosEnRevision(): Promise<DocumentoEnRevision[]>;
  /** Solicitudes de inspecciones cerradas con informe, junto con su última devolución si existe. */
  solicitudesCorreccion(): Promise<SolicitudCorreccionInforme[]>;
  /** Último servicio y fecha de alta de cada cliente. */
  ultimosServicios(): Promise<ClienteUltimoServicio[]>;
  /** Planos de proyectos ACTIVO con su historial de visitas registradas. */
  planosConHistorial(): Promise<PlanoConHistorial[]>;
  /** Equipos OPERATIVO con fecha de próximo mantenimiento (spec §7.5). */
  equiposConMantenimiento(): Promise<EquipoMantenimiento[]>;
}

export const ALERTAS_REPOSITORY = Symbol('ALERTAS_REPOSITORY');
