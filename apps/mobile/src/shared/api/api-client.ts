import {
  AgendaResponse,
  AgendaResponseSchema,
  CerrarInspeccion,
  DatosCorreccion,
  DatosCorreccionSchema,
  LoginRequest,
  CatalogoTexto,
  CatalogoTextoSchema,
  ConfiguracionFormularioSchema,
  type ConfiguracionFormulario,
  SedesActivasResponse,
  SedesActivasResponseSchema,
  UltimaVisitaServicioResponse,
  UltimaVisitaServicioResponseSchema,
  CrearPlano,
  MapaVisita,
  MapaVisitaSchema,
  Plano,
  PlanoSchema,
  SolicitarSubidaImagenPlano,
  SubidaImagenPlano,
  SubidaImagenPlanoSchema,
  VisitaDelPlano,
  VisitaDelPlanoSchema,
  LoginResponse,
  LoginResponseSchema,
  ResumenServicioTecnico,
  ResumenServicioTecnicoSchema,
  SolicitudCorreccion,
  SolicitudCorreccionSchema,
} from '@gafer/contracts';
import { log } from '../log';
import { resolverApiUrl, URL_API_NO_CONFIGURADA, type ResultadoApiUrl } from './api-url';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly detalles?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class CredencialesInvalidasError extends ApiError {
  constructor(mensaje = 'Usuario o clave incorrectos') {
    super(mensaje, 401);
    this.name = 'CredencialesInvalidasError';
  }
}

export class UsuarioInactivoError extends ApiError {
  constructor(mensaje = 'El usuario se encuentra inactivo') {
    super(mensaje, 403);
    this.name = 'UsuarioInactivoError';
  }
}

/** El servidor responde 409 con este código cuando la inspección de la visita ya se cerró. */
export const CODIGO_INSPECCION_CERRADA = 'INSPECCION_CERRADA';

function esInspeccionCerrada(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.statusCode !== 409) return false;
  const codigo = (error.detalles as { codigo?: unknown } | null | undefined)?.codigo;
  return codigo === CODIGO_INSPECCION_CERRADA;
}

export const MENSAJE_SESION_VENCIDA = 'Su sesión venció. Inicie sesión nuevamente cuando tenga señal.';

/** El servidor rechazó el token (401): la sesión de 8 horas venció. Los datos locales se conservan. */
export class SesionVencidaError extends ApiError {
  constructor(mensaje = MENSAJE_SESION_VENCIDA) {
    super(mensaje, 401);
    this.name = 'SesionVencidaError';
  }
}

export class ErrorDeConexion extends Error {
  constructor(mensaje = 'Sin conexión con el servidor. Verifique su red.') {
    super(mensaje);
    this.name = 'ErrorDeConexion';
  }
}

/**
 * Valida la URL de la API con la que se empaquetó este build. App.tsx la consulta al arrancar y,
 * si no es válida, muestra una pantalla de configuración en lugar del inicio de sesión.
 */
export function verificarConfiguracionApi(): ResultadoApiUrl {
  // Acceso literal a process.env.EXPO_PUBLIC_API_URL: Expo solo inserta el valor con esta forma exacta.
  const valor = typeof process !== 'undefined' ? process.env.EXPO_PUBLIC_API_URL : undefined;
  return resolverApiUrl({ valor, esDesarrollo: typeof __DEV__ !== 'undefined' && __DEV__ === true });
}

let configuracionInvalidaAvisada = false;

/**
 * URL base de la API. Nunca lanza (se usa como valor por defecto al construir clientes al importar módulos):
 * con configuración inválida devuelve un dominio que no resuelve, de modo que ninguna petición sale a un servidor equivocado.
 */
export function obtenerBaseUrl(): string {
  const resultado = verificarConfiguracionApi();
  if (resultado.ok) return resultado.url;
  if (!configuracionInvalidaAvisada) {
    configuracionInvalidaAvisada = true;
    log.error(`Configuración de API inválida: ${resultado.motivo}`);
  }
  return URL_API_NO_CONFIGURADA;
}

export class MobileApiClient {
  private activeBaseUrl: string;

  constructor(
    baseUrl: string = obtenerBaseUrl(),
    private readonly fetchFn: typeof fetch = globalThis.fetch ? globalThis.fetch.bind(globalThis) : fetch,
    private readonly timeoutMs: number = 6000,
  ) {
    this.activeBaseUrl = baseUrl.trim().replace(/\/+$/, '');
  }

  setBaseUrl(url: string): void {
    this.activeBaseUrl = url.trim().replace(/\/+$/, '');
  }

  getBaseUrl(): string {
    return this.activeBaseUrl;
  }

  /**
   * Autenticación de usuario para cliente móvil (Spec §12, §16 / Decisión C10).
   * Siempre envía cliente: 'mobile' para autorizar el rol TECNICO_OPERADOR.
   * Cuenta con AbortController de 6s para evitar bloqueos infinitos de red en Android.
   */
  async login(usuario: string, clave: string): Promise<LoginResponse> {
    const payload: LoginRequest = {
      usuario: usuario.trim(),
      clave,
      cliente: 'mobile',
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchFn(`${this.activeBaseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal as any,
      });
    } catch (err: unknown) {
      const errorObj = err as { name?: string };
      if (errorObj?.name === 'AbortError') {
        throw new ErrorDeConexion(
          `Tiempo de espera agotado al conectar con ${this.activeBaseUrl}. Verifique que el servidor API esté iniciado y la IP sea accesible desde su red.`,
        );
      }
      throw new ErrorDeConexion(
        `No se pudo conectar con el servidor en ${this.activeBaseUrl}. Verifique su conexión y la dirección del backend.`,
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // Respuesta sin cuerpo JSON
      }

      if (response.status === 401) {
        throw new CredencialesInvalidasError(
          errorData?.message || 'Usuario o clave incorrectos',
        );
      }

      if (response.status === 403) {
        throw new UsuarioInactivoError(
          errorData?.message || 'Usuario inactivo o acceso restringido',
        );
      }

      const mensaje = errorData?.message || `Error del servidor (${response.status})`;
      throw new ApiError(mensaje, response.status, errorData);
    }

    const raw = await response.json();
    return LoginResponseSchema.parse(raw);
  }

  /**
   * Consulta el listado de servicios cerrados donde participó el técnico autenticado (GAF-104).
   * Se consume en modo solo lectura para auditoría y consulta en campo.
   */
  async obtenerMisServicios(token?: string): Promise<ResumenServicioTecnico[]> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.activeBaseUrl}/api/operaciones/inspecciones/mis-servicios`,
        {
          method: 'GET',
          headers,
          signal: controller.signal as any,
        },
      );
    } catch (err: unknown) {
      const errorObj = err as { name?: string };
      if (errorObj?.name === 'AbortError') {
        throw new ErrorDeConexion(
          `Tiempo de espera agotado al listar servicios en ${this.activeBaseUrl}.`,
        );
      }
      throw new ErrorDeConexion(
        `No se pudo conectar para listar servicios en ${this.activeBaseUrl}`,
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // Respuesta sin cuerpo JSON
      }
      const mensaje =
        errorData?.message || `Error al consultar mis servicios (${response.status})`;
      throw new ApiError(mensaje, response.status, errorData);
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ApiError(
        'Respuesta inválida del servidor al listar servicios',
        response.status,
      );
    }

    if (!Array.isArray(data)) {
      throw new ApiError(
        'Respuesta inesperada: se esperaba un listado de servicios',
        response.status,
      );
    }

    return data.map((item, idx) => {
      const parsed = ResumenServicioTecnicoSchema.safeParse(item);
      if (!parsed.success) {
        throw new ApiError(
          `Formato de servicio inválido recibido del servidor (elemento #${idx + 1})`,
          response.status,
          parsed.error.issues,
        );
      }
      return parsed.data;
    });
  }

  /**
   * Envía una solicitud formal de corrección para un servicio cerrado (GAF-104).
   * Registra el motivo en auditoría para que lo gestione o autorice supervisión.
   */
  async solicitarCorreccion(
    inspeccionId: string,
    motivo: string,
    token?: string,
  ): Promise<{ ok: boolean; mensaje: string; inspeccionId: string; solicitadaEn: string }> {
    const payload: SolicitudCorreccion = { motivo: motivo.trim() };
    const validacion = SolicitudCorreccionSchema.safeParse(payload);
    if (!validacion.success) {
      const detalle =
        validacion.error.issues[0]?.message || 'El motivo de la corrección no es válido';
      throw new ApiError(detalle, 400, validacion.error.issues);
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.activeBaseUrl}/api/operaciones/inspecciones/${inspeccionId}/solicitar-correccion`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(validacion.data),
          signal: controller.signal as any,
        },
      );
    } catch (err: unknown) {
      const errorObj = err as { name?: string };
      if (errorObj?.name === 'AbortError') {
        throw new ErrorDeConexion(
          `Tiempo de espera agotado al solicitar corrección en ${this.activeBaseUrl}.`,
        );
      }
      throw new ErrorDeConexion(
        `No se pudo conectar para solicitar corrección en ${this.activeBaseUrl}`,
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // Respuesta sin cuerpo JSON
      }
      const mensaje = errorData?.message || `Error al solicitar corrección (${response.status})`;
      throw new ApiError(mensaje, response.status, errorData);
    }

    try {
      return (await response.json()) as {
        ok: boolean;
        mensaje: string;
        inspeccionId: string;
        solicitadaEn: string;
      };
    } catch {
      throw new ApiError(
        'Respuesta inválida del servidor al solicitar corrección',
        response.status,
      );
    }
  }

  /**
   * Lo que el técnico envió de una inspección que el Supervisor devolvió (OBSERVADO) y la configuración del servicio
   * (GET /api/operaciones/inspecciones/:id/datos-correccion). Con esto se reabre la corrección sin volver a llenar todo.
   */
  async obtenerDatosCorreccion(inspeccionId: string, token?: string): Promise<DatosCorreccion> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.activeBaseUrl}/api/operaciones/inspecciones/${encodeURIComponent(inspeccionId)}/datos-correccion`,
        { method: 'GET', headers, signal: controller.signal as any },
      );
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para traer los datos de la corrección en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(
        errorData?.message || `Error al traer los datos de la corrección (${response.status})`,
        response.status,
        errorData,
      );
    }
    let cuerpo: unknown;
    try {
      cuerpo = await response.json();
    } catch {
      throw new ApiError('Respuesta inválida del servidor al traer los datos de la corrección', 502);
    }
    const parsed = DatosCorreccionSchema.safeParse(cuerpo);
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al traer los datos de la corrección', 502);
    return parsed.data;
  }

  /** Agenda del día del técnico autenticado (GET /api/operaciones/agenda?fecha=), validada contra el contrato (GAF-112). */
  async obtenerAgenda(fecha: string, token?: string): Promise<AgendaResponse> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.activeBaseUrl}/api/operaciones/agenda?fecha=${encodeURIComponent(fecha)}`,
        { method: 'GET', headers, signal: controller.signal as any },
      );
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para cargar la agenda en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(errorData?.message || `Error al cargar la agenda (${response.status})`, response.status, errorData);
    }
    const parsed = AgendaResponseSchema.safeParse(await response.json());
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al cargar la agenda', 502);
    return parsed.data;
  }

  /**
   * Devuelve la inspección del servidor para un servicio, creándola si todavía no existe.
   * Usa el POST idempotente: devuelve la inspección abierta y suma al técnico como participante, para que luego pueda
   * sincronizarla (un GET previo respondería 403 si otro técnico la abrió primero y nunca se llegaría al POST).
   * Si la inspección de la visita ya está cerrada (409 INSPECCION_CERRADA) no se crea otra: se informa CERRADO para
   * que el teléfono la bloquee. Cualquier otro rechazo (403, otro 409) se lanza como ApiError.
   * Con `visitaId` (visita programada) abre o retoma la inspección de esa visita.
   */
  async asegurarInspeccion(
    servicioId: string,
    token?: string,
    visitaId?: string | null,
  ): Promise<{ id: string; estado: string }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const llamar = async (url: string, init: RequestInit): Promise<any> => {
      let response: Response;
      try {
        response = await this.fetchFn(url, { ...init, headers });
      } catch {
        throw new ErrorDeConexion(`No se pudo conectar con ${this.activeBaseUrl}`);
      }
      if (!response.ok) {
        if (response.status === 401) throw new SesionVencidaError();
        let errorData: any = null;
        try {
          errorData = await response.json();
        } catch {
          // sin cuerpo JSON
        }
        throw new ApiError(
          errorData?.message || `Error al consultar la inspección (${response.status})`,
          response.status,
          errorData,
        );
      }
      try {
        return await response.json();
      } catch {
        return null;
      }
    };

    const base = `${this.activeBaseUrl}/api/operaciones/inspecciones`;
    // Con visita programada la inspección queda ligada a ella; la atención en sede sin visita usa solo el servicio.
    let creada: any;
    try {
      creada = await llamar(base, {
        method: 'POST',
        body: JSON.stringify(visitaId ? { servicioId, visitaId } : { servicioId }),
      });
    } catch (error) {
      if (!esInspeccionCerrada(error)) throw error;
      // Solo para conocer su id: si no se puede leer (p. ej. 403), igual está cerrada.
      const consulta =
        `servicioId=${encodeURIComponent(servicioId)}` + (visitaId ? `&visitaId=${encodeURIComponent(visitaId)}` : '');
      const cerrada = await llamar(`${base}?${consulta}`, { method: 'GET' }).catch((e) => {
        if (e instanceof SesionVencidaError) throw e;
        return null;
      });
      return { id: typeof cerrada?.id === 'string' ? cerrada.id : '', estado: 'CERRADO' };
    }
    if (!creada?.id) throw new ApiError('Respuesta inválida al crear la inspección', 502);
    return { id: creada.id, estado: creada.estado };
  }

  /** Planos del proyecto (GET /api/mapa-murino/proyectos/:id/planos) para ubicar las estaciones (GAF-111). */
  async listarPlanos(proyectoId: string, token?: string): Promise<Plano[]> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.activeBaseUrl}/api/mapa-murino/proyectos/${encodeURIComponent(proyectoId)}/planos`,
        { method: 'GET', headers, signal: controller.signal as any },
      );
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para cargar los planos en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(errorData?.message || `Error al cargar los planos (${response.status})`, response.status, errorData);
    }
    const parsed = PlanoSchema.array().safeParse(await response.json());
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al cargar los planos', 502);
    return parsed.data;
  }

  /** Llamada JSON del Mapa Murino con token, tiempo de espera y errores en español. Devuelve el cuerpo ya leído (o null). */
  private async llamarMapa(
    ruta: string,
    init: { method: 'GET' | 'POST' | 'PUT'; body?: unknown },
    token: string | undefined,
    accion: string,
  ): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchFn(`${this.activeBaseUrl}${ruta}`, {
        method: init.method,
        headers,
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        signal: controller.signal as any,
      });
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para ${accion} en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(errorData?.message || `Error al ${accion} (${response.status})`, response.status, errorData);
    }
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  /** Crea el plano del proyecto con el id generado en el teléfono; reenviar el mismo id y nombre devuelve el existente. */
  async crearPlano(proyectoId: string, datos: CrearPlano, token?: string): Promise<Plano> {
    const cuerpo = await this.llamarMapa(
      `/api/mapa-murino/proyectos/${encodeURIComponent(proyectoId)}/planos`,
      { method: 'POST', body: datos },
      token,
      'crear el plano',
    );
    const parsed = PlanoSchema.safeParse(cuerpo);
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al crear el plano', 502);
    return parsed.data;
  }

  /** Pide la URL prefirmada para subir la imagen del plano (el servidor elige la clave). */
  async solicitarSubidaImagenPlano(
    planoId: string,
    datos: SolicitarSubidaImagenPlano,
    token?: string,
  ): Promise<SubidaImagenPlano> {
    const cuerpo = await this.llamarMapa(
      `/api/mapa-murino/planos/${encodeURIComponent(planoId)}/imagen/subida`,
      { method: 'POST', body: datos },
      token,
      'pedir la subida de la imagen del plano',
    );
    const parsed = SubidaImagenPlanoSchema.safeParse(cuerpo);
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al pedir la subida de la imagen', 502);
    return parsed.data;
  }

  /** Confirma la imagen ya subida como imagen vigente del plano (idempotente). */
  async confirmarImagenPlano(planoId: string, key: string, token?: string): Promise<void> {
    await this.llamarMapa(
      `/api/mapa-murino/planos/${encodeURIComponent(planoId)}/imagen`,
      { method: 'PUT', body: { key } },
      token,
      'confirmar la imagen del plano',
    );
  }

  /** Visitas con mapa de un plano, de la más antigua a la más reciente. */
  async listarVisitasPlano(planoId: string, token?: string): Promise<VisitaDelPlano[]> {
    const cuerpo = await this.llamarMapa(
      `/api/mapa-murino/planos/${encodeURIComponent(planoId)}/visitas`,
      { method: 'GET' },
      token,
      'cargar las visitas del plano',
    );
    const parsed = VisitaDelPlanoSchema.array().safeParse(cuerpo);
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al cargar las visitas del plano', 502);
    return parsed.data;
  }

  /** Mapa del plano tal como quedó al cierre de una visita (estaciones con colores de ícono y aura). */
  async obtenerMapaVisita(planoId: string, visitaId: string, token?: string): Promise<MapaVisita> {
    const cuerpo = await this.llamarMapa(
      `/api/mapa-murino/planos/${encodeURIComponent(planoId)}/visitas/${encodeURIComponent(visitaId)}`,
      { method: 'GET' },
      token,
      'cargar el mapa de la visita',
    );
    const parsed = MapaVisitaSchema.safeParse(cuerpo);
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al cargar el mapa de la visita', 502);
    return parsed.data;
  }

  /** Catálogos de texto (GET /api/mantenimiento/catalogos-texto): hallazgos, acciones, observaciones, recomendaciones... El técnico recibe solo los que no son de administrador. */
  async obtenerCatalogosTexto(token?: string): Promise<CatalogoTexto[]> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      // `todos=true`: también los catálogos del formulario (método, estado general, infestación, causas). Un servidor
      // anterior ignora el parámetro y entrega los de siempre.
      response = await this.fetchFn(`${this.activeBaseUrl}/api/mantenimiento/catalogos-texto?todos=true`, {
        method: 'GET',
        headers,
        signal: controller.signal as any,
      });
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para cargar los catálogos de texto en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(errorData?.message || `Error al cargar los catálogos de texto (${response.status})`, response.status, errorData);
    }
    const cuerpo: unknown = await response.json();
    if (!Array.isArray(cuerpo)) throw new ApiError('Respuesta inválida del servidor al cargar los catálogos de texto', 502);
    // Un catálogo que esta versión no conoce (agregado en el servidor después) se descarta; los demás se conservan.
    return cuerpo.flatMap((c) => {
      const r = CatalogoTextoSchema.safeParse(c);
      return r.success ? [r.data] : [];
    });
  }

  /**
   * Etiquetas de códigos fijos y campos personalizados activos (GET /api/mantenimiento/configuracion-formulario), para
   * armar el formulario sin señal. Un servidor anterior sin la ruta responde 404: devuelve null.
   */
  async obtenerConfiguracionFormulario(token?: string): Promise<ConfiguracionFormulario | null> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchFn(`${this.activeBaseUrl}/api/mantenimiento/configuracion-formulario`, {
        method: 'GET',
        headers,
        signal: controller.signal as any,
      });
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para cargar la configuración del formulario en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (response.status === 404) return null;
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      throw new ApiError(`Error al cargar la configuración del formulario (${response.status})`, response.status);
    }
    const parsed = ConfiguracionFormularioSchema.safeParse(await response.json());
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al cargar la configuración del formulario', 502);
    return parsed.data;
  }

  /** Sedes activas con sus servicios atendibles (GET /api/operaciones/agenda/sedes-activas) para atender sin visita programada (GAF-113). */
  async obtenerSedesActivas(token?: string): Promise<SedesActivasResponse> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchFn(`${this.activeBaseUrl}/api/operaciones/agenda/sedes-activas`, {
        method: 'GET',
        headers,
        signal: controller.signal as any,
      });
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para cargar las sedes en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(errorData?.message || `Error al cargar las sedes (${response.status})`, response.status, errorData);
    }
    const parsed = SedesActivasResponseSchema.safeParse(await response.json());
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al cargar las sedes', 502);
    return parsed.data;
  }

  /** Última visita del servicio que se abre (GET /api/operaciones/agenda/servicios/:id/ultima-visita), para precargar (§8.2). */
  async obtenerUltimaVisitaServicio(servicioId: string, token?: string): Promise<UltimaVisitaServicioResponse> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.activeBaseUrl}/api/operaciones/agenda/servicios/${encodeURIComponent(servicioId)}/ultima-visita`,
        { method: 'GET', headers, signal: controller.signal as any },
      );
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para cargar la última visita en ${this.activeBaseUrl}`);
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      throw new ApiError(`Error al cargar la última visita (${response.status})`, response.status);
    }
    const parsed = UltimaVisitaServicioResponseSchema.safeParse(await response.json());
    if (!parsed.success) throw new ApiError('Respuesta inválida del servidor al cargar la última visita', 502);
    return parsed.data;
  }

  /**
   * Pide una URL prefirmada para subir un archivo al almacenamiento (POST /api/mantenimiento/storage/upload-url).
   */
  async solicitarUrlSubida(
    key: string,
    contentType: string,
    token?: string,
  ): Promise<{ key: string; uploadUrl: string }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    try {
      response = await this.fetchFn(`${this.activeBaseUrl}/api/mantenimiento/storage/upload-url`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ key, contentType }),
      });
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para solicitar la subida en ${this.activeBaseUrl}`);
    }
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(
        errorData?.message || `Error al solicitar la URL de subida (${response.status})`,
        response.status,
        errorData,
      );
    }
    const datos = (await response.json()) as { key?: string; uploadUrl?: string };
    if (!datos?.uploadUrl) throw new ApiError('Respuesta inválida al solicitar la URL de subida', 502);
    return { key: datos.key ?? key, uploadUrl: datos.uploadUrl };
  }

  /**
   * Cierra la inspección en el servidor (POST /api/operaciones/inspecciones/:id/cerrar): congela el snapshot y emite
   * el informe a revisión. Un 409 significa que ya estaba cerrada (por ejemplo, un reintento tras perder la respuesta)
   * y se trata como éxito. Un 403 indica que el técnico no participa en la inspección.
   * `datos` lleva lo registrado en campo (insumos aplicados, equipos usados) que el cierre congela en el informe.
   */
  async cerrarInspeccion(
    inspeccionId: string,
    token?: string,
    datos?: CerrarInspeccion | null,
  ): Promise<{ estado: string; yaEstabaCerrada: boolean }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    try {
      response = await this.fetchFn(
        `${this.activeBaseUrl}/api/operaciones/inspecciones/${encodeURIComponent(inspeccionId)}/cerrar`,
        { method: 'POST', headers, body: JSON.stringify(datos ?? {}) },
      );
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para cerrar el servicio en ${this.activeBaseUrl}`);
    }
    if (response.status === 409) return { estado: 'CERRADO', yaEstabaCerrada: true };
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {
        // sin cuerpo JSON
      }
      throw new ApiError(
        errorData?.message || `Error al cerrar el servicio (${response.status})`,
        response.status,
        errorData,
      );
    }
    let cerrada: { estado?: string } | null = null;
    try {
      cerrada = (await response.json()) as { estado?: string } | null;
    } catch {
      // sin cuerpo JSON: el 2xx basta
    }
    return { estado: cerrada?.estado ?? 'CERRADO', yaEstabaCerrada: false };
  }

  /**
   * Confirma al servidor que la evidencia ya está en el almacenamiento (POST /api/mantenimiento/storage/evidencias/confirmar).
   * Devuelve false con 409: el servidor aún no la encuentra y se vuelve a confirmar en otra pasada.
   */
  async confirmarEvidencia(key: string, token?: string): Promise<boolean> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    try {
      response = await this.fetchFn(`${this.activeBaseUrl}/api/mantenimiento/storage/evidencias/confirmar`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ key }),
      });
    } catch {
      throw new ErrorDeConexion(`No se pudo conectar para confirmar la evidencia en ${this.activeBaseUrl}`);
    }
    if (response.status === 409) return false;
    if (!response.ok) {
      if (response.status === 401) throw new SesionVencidaError();
      throw new ApiError(`Error al confirmar la evidencia (${response.status})`, response.status);
    }
    return true;
  }

  /** Sube los bytes a la URL prefirmada (PUT directo al almacenamiento). */
  async subirAUrlPrefirmada(uploadUrl: string, bytes: Uint8Array, contentType: string): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchFn(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: bytes as any,
      });
    } catch {
      throw new ErrorDeConexion('No se pudo subir el archivo al almacenamiento.');
    }
    if (!response.ok) {
      // La URL prefirmada no usa el token de sesión: un rechazo aquí no significa que la sesión venció.
      throw new ApiError(`El almacenamiento rechazó la subida (${response.status})`, response.status);
    }
  }
}
