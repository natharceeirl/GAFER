import { afterEach, describe, it, expect, vi } from 'vitest';
import { URL_API_NO_CONFIGURADA } from './api-url';
import {
  obtenerBaseUrl,
  verificarConfiguracionApi,
  MobileApiClient,
  CredencialesInvalidasError,
  UsuarioInactivoError,
  ErrorDeConexion,
  ApiError,
  SesionVencidaError,
  MENSAJE_SESION_VENCIDA,
  fetchConTimeout,
  TIMEOUT_ALMACENAMIENTO_MS,
} from './api-client';

describe('Plazos de red', () => {
  afterEach(() => { vi.useRealTimers(); });

  it.each(['api', 'sync', 'subida', 'descarga'] as const)('cancela %s con su plazo y devuelve ErrorDeConexion', async operacion => {
    vi.useFakeTimers();
    const fetchFn = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>(() => {}));
    const cliente = new MobileApiClient('http://api.test', fetchFn as typeof fetch);
    const url = 'https://almacenamiento.test/prefirmada';
    const casos = {
      api: [20_000, () => cliente.obtenerAgenda('2026-12-01')],
      sync: [45_000, () => cliente.asegurarInspeccion('servicio')],
      subida: [60_000, () => cliente.subirAUrlPrefirmada(url, new Uint8Array(), 'image/jpeg')],
      descarga: [60_000, () => fetchConTimeout(fetchFn as typeof fetch, url, {}, TIMEOUT_ALMACENAMIENTO_MS)],
    } as const;
    const [plazo, ejecutar] = casos[operacion];
    const resultado = ejecutar().catch(error => error);
    const signal = fetchFn.mock.calls[0][1].signal;
    await vi.advanceTimersByTimeAsync(plazo - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    const error = await resultado;
    expect(error).toBeInstanceOf(ErrorDeConexion);
    expect(error.message).toMatch(/Tiempo de espera agotado/);
  });
});

describe('MobileApiClient', () => {
  const mockUsuario = {
    id: 'f9b5a86d-318e-49b4-b91c-bf1b56950711',
    dni: '48765432',
    nombres: 'Roberto',
    apellidos: 'Gomez',
    cargo: 'TECNICO_OPERADOR' as const,
    usuario: 'RGOMEZ_TEC',
  };

  it('inicia sesión exitosamente enviando cliente: mobile (Decisión C10)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        token: 'jwt-token-valido-123',
        usuario: mockUsuario,
      }),
    });

    const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
    const res = await client.login('  rgomez_tec  ', 'Gafer2026!NuevaTec');

    expect(mockFetch).toHaveBeenCalledWith(
      'http://test-server:3000/api/auth/login',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          usuario: 'rgomez_tec',
          clave: 'Gafer2026!NuevaTec',
          cliente: 'mobile',
        }),
        signal: expect.anything(),
      }),
    );

    expect(res.token).toBe('jwt-token-valido-123');
    expect(res.usuario.cargo).toBe('TECNICO_OPERADOR');
  });

  it('lanza CredencialesInvalidasError cuando la API devuelve 401', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Usuario o contraseña incorrectos' }),
    });

    const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

    await expect(client.login('rgomez', 'clave-invalida')).rejects.toThrow(
      CredencialesInvalidasError,
    );
  });

  it('lanza UsuarioInactivoError cuando la API devuelve 403', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: 'Personal inactivo en el sistema' }),
    });

    const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

    await expect(client.login('inactivo', 'clave-valida')).rejects.toThrow(
      UsuarioInactivoError,
    );
  });

  it('lanza ErrorDeConexion ante falla de red (fetch rechaza)', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('Network request failed'));

    const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

    await expect(client.login('tecnico', 'clave')).rejects.toThrow(ErrorDeConexion);
  });

  it('lanza ApiError ante errores de servidor 500 u otros códigos', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: 'Error interno en el servidor' }),
    });

    const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

    await expect(client.login('tecnico', 'clave')).rejects.toThrow(ApiError);
  });

  describe('URL base desde EXPO_PUBLIC_API_URL', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('usa la URL configurada en el build', () => {
      vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://api.gafer.pe/');
      expect(verificarConfiguracionApi()).toEqual({ ok: true, url: 'https://api.gafer.pe' });
      expect(obtenerBaseUrl()).toBe('https://api.gafer.pe');
      expect(new MobileApiClient().getBaseUrl()).toBe('https://api.gafer.pe');
    });

    it('sin URL configurada no cae en una IP de desarrollo: usa un dominio que nunca resuelve', () => {
      vi.stubEnv('EXPO_PUBLIC_API_URL', '');
      expect(verificarConfiguracionApi().ok).toBe(false);
      expect(obtenerBaseUrl()).toBe(URL_API_NO_CONFIGURADA);
    });

    it('fuera de __DEV__ rechaza HTTP', () => {
      vi.stubEnv('EXPO_PUBLIC_API_URL', 'http://192.168.18.205:3000');
      expect(verificarConfiguracionApi().ok).toBe(false);
      expect(obtenerBaseUrl()).toBe(URL_API_NO_CONFIGURADA);
    });
  });

  it('permite consultar y actualizar la URL base dinámicamente', () => {
    const client = new MobileApiClient('http://192.168.1.10:3000/');
    expect(client.getBaseUrl()).toBe('http://192.168.1.10:3000');

    client.setBaseUrl('http://10.0.2.2:3000/');
    expect(client.getBaseUrl()).toBe('http://10.0.2.2:3000');
  });

  it('lanza ErrorDeConexion con mensaje claro si la petición expira por timeout', async () => {
    const mockFetch = vi.fn().mockImplementation(() => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    });

    const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

    await expect(client.login('tecnico', 'clave')).rejects.toThrow(
      /Tiempo de espera agotado al conectar/,
    );
  });

  // Tests GAF-104: Mis servicios y solicitud de corrección
  describe('GAF-104: Mis servicios y correcciones', () => {
    it('obtiene el listado de mis servicios cerrados con encabezado de autorización', async () => {
      const mockServicios = [
        {
          id: '11111111-1111-1111-1111-111111111111',
          servicioId: '22222222-2222-2222-2222-222222222222',
          codigoInspeccion: 'GAFER-2026-001',
          estado: 'CERRADO',
          versionSync: 2,
          fechaEjecucion: '2026-11-03',
          tecnicosParticipantes: [{ id: 'f9b5a86d-318e-49b4-b91c-bf1b56950711', nombre: 'Roberto Gomez' }],
          puedeSolicitarCorreccion: true,
          clienteRazonSocial: 'ALICORP S.A.A.',
          sedeNombre: 'Planta Callao',
          servicioTipo: 'DESINSECTACION Y DESRATIZACION',
        },
      ];

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockServicios,
      });

      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
      const res = await client.obtenerMisServicios('jwt-token-123');

      expect(mockFetch).toHaveBeenCalledWith(
        'http://test-server:3000/api/operaciones/inspecciones/mis-servicios',
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            Authorization: 'Bearer jwt-token-123',
          }),
        }),
      );
      expect(res).toHaveLength(1);
      expect(res[0].codigoInspeccion).toBe('GAFER-2026-001');
    });

    it('envía solicitud de corrección con motivo validado a supervisión', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          mensaje: 'Solicitud de corrección enviada a supervisión exitosamente',
          inspeccionId: '11111111-1111-1111-1111-111111111111',
          solicitadaEn: '2026-11-03T10:00:00.000Z',
        }),
      });

      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
      const res = await client.solicitarCorreccion(
        '11111111-1111-1111-1111-111111111111',
        'Se digitó erróneamente el número de estación 12 en vez de la 14',
        'jwt-token-123',
      );

      expect(mockFetch).toHaveBeenCalledWith(
        'http://test-server:3000/api/operaciones/inspecciones/11111111-1111-1111-1111-111111111111/solicitar-correccion',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer jwt-token-123',
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            motivo: 'Se digitó erróneamente el número de estación 12 en vez de la 14',
          }),
        }),
      );
      expect(res.ok).toBe(true);
    });

    it('rechaza motivo menor a 5 caracteres antes de hacer fetch', async () => {
      const mockFetch = vi.fn();
      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

      await expect(
        client.solicitarCorreccion('11111111-1111-1111-1111-111111111111', 'abc', 'jwt-token-123'),
      ).rejects.toThrow(ApiError);

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('rechaza motivo mayor a 500 caracteres con ApiError legible antes de hacer fetch (F6)', async () => {
      const mockFetch = vi.fn();
      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

      await expect(
        client.solicitarCorreccion(
          '11111111-1111-1111-1111-111111111111',
          'x'.repeat(501),
          'jwt-token-123',
        ),
      ).rejects.toThrow('El motivo no puede exceder los 500 caracteres');

      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('lanza ApiError (y NO ErrorDeConexion) cuando el servidor devuelve un formato inválido como hora HH:mm:ss (F2)', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          {
            id: '11111111-1111-1111-1111-111111111111',
            servicioId: '22222222-2222-2222-2222-222222222222',
            codigoInspeccion: 'GAFER-2026-001',
            estado: 'CERRADO',
            versionSync: 2,
            fechaEjecucion: '2026-11-03',
            horaInicio: '08:30:00',
            tecnicosParticipantes: [],
            puedeSolicitarCorreccion: true,
          },
        ],
      });

      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);

      const err = await client.obtenerMisServicios('jwt-token-123').catch((e) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect(err).not.toBeInstanceOf(ErrorDeConexion);
    });
  });
  describe('obtenerAgenda (GAF-112)', () => {
    it('pide la agenda de la fecha con el token y valida la respuesta contra el contrato', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ fecha: '2026-11-30', visitas: [] }) });
      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
      const res = await client.obtenerAgenda('2026-11-30', 'jwt');
      expect(res).toEqual({ fecha: '2026-11-30', visitas: [] });
      expect(mockFetch).toHaveBeenCalledWith(
        'http://test-server:3000/api/operaciones/agenda?fecha=2026-11-30',
        expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer jwt' }) }),
      );
    });

    it('rechaza una respuesta que no cumple el contrato, y distingue sin conexión de error del servidor', async () => {
      const malo = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ visitas: 'x' }) }) as any);
      await expect(malo.obtenerAgenda('2026-11-30')).rejects.toBeInstanceOf(ApiError);

      const caido = new MobileApiClient('http://s', vi.fn().mockRejectedValue(new Error('Network')) as any);
      await expect(caido.obtenerAgenda('2026-11-30')).rejects.toBeInstanceOf(ErrorDeConexion);

      const e500 = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ message: 'boom' }) }) as any);
      const err = await e500.obtenerAgenda('2026-11-30').catch((e) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect(err.statusCode).toBe(500);
    });
  });
  describe('listarPlanos (GAF-111)', () => {
    const plano = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', proyectoId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nombre: 'Planta', puntos: [], cerrado: false };

    it('pide los planos del proyecto con el token y valida la respuesta', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [plano] });
      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
      expect(await client.listarPlanos(plano.proyectoId, 'jwt')).toEqual([plano]);
      expect(mockFetch).toHaveBeenCalledWith(
        `http://test-server:3000/api/mapa-murino/proyectos/${plano.proyectoId}/planos`,
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer jwt' }) }),
      );
    });

    it('distingue respuesta inválida, error del servidor y falta de conexión', async () => {
      const malo = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [{ id: 1 }] }) as any);
      await expect(malo.listarPlanos('p')).rejects.toBeInstanceOf(ApiError);
      const e403 = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({}) }) as any);
      await expect(e403.listarPlanos('p')).rejects.toMatchObject({ statusCode: 403 });
      const caido = new MobileApiClient('http://s', vi.fn().mockRejectedValue(new Error('x')) as any);
      await expect(caido.listarPlanos('p')).rejects.toBeInstanceOf(ErrorDeConexion);
    });
  });
  describe('Mapa Murino del técnico: crear plano, imagen y visitas', () => {
    const PLANO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const plano = { id: PLANO, proyectoId: PROYECTO, nombre: 'Almacén', puntos: [], cerrado: true };
    const cliente = (respuesta: unknown, ok = true, status = 200) => {
      const fetchFn = vi.fn().mockResolvedValue({ ok, status, json: async () => respuesta });
      return { fetchFn, client: new MobileApiClient('http://s', fetchFn as any) };
    };

    it('crearPlano envía el id generado en el teléfono con el token', async () => {
      const { fetchFn, client } = cliente(plano);
      expect(await client.crearPlano(PROYECTO, { id: PLANO, nombre: 'Almacén', puntos: [], cerrado: true }, 'jwt')).toEqual(plano);
      const [url, init] = fetchFn.mock.calls[0];
      expect(url).toBe(`http://s/api/mapa-murino/proyectos/${PROYECTO}/planos`);
      expect(init.method).toBe('POST');
      expect(init.headers.Authorization).toBe('Bearer jwt');
      expect(JSON.parse(init.body)).toEqual({ id: PLANO, nombre: 'Almacén', puntos: [], cerrado: true });
    });

    it('solicita la subida, confirma la imagen y valida las respuestas', async () => {
      const subida = { key: 'planos/k.jpg', uploadUrl: 'https://s3/k', expiresInSeconds: 300 };
      const a = cliente(subida);
      expect(await a.client.solicitarSubidaImagenPlano(PLANO, { contentType: 'image/jpeg', tamanoBytes: 10 }, 'jwt')).toEqual(subida);
      expect(a.fetchFn.mock.calls[0][0]).toBe(`http://s/api/mapa-murino/planos/${PLANO}/imagen/subida`);

      const b = cliente(null);
      await b.client.confirmarImagenPlano(PLANO, 'planos/k.jpg', 'jwt');
      const [url, init] = b.fetchFn.mock.calls[0];
      expect(url).toBe(`http://s/api/mapa-murino/planos/${PLANO}/imagen`);
      expect(init.method).toBe('PUT');
      expect(JSON.parse(init.body)).toEqual({ key: 'planos/k.jpg' });

      await expect(cliente({ key: 1 }).client.solicitarSubidaImagenPlano(PLANO, { contentType: 'image/jpeg', tamanoBytes: 1 })).rejects.toBeInstanceOf(ApiError);
    });

    it('lista visitas y obtiene el mapa de una visita validando el contrato', async () => {
      const visitas = [{ visitaId: 'f1111111-1111-4111-8111-111111111111', fecha: '2026-11-01', estaciones: 2 }];
      const a = cliente(visitas);
      expect(await a.client.listarVisitasPlano(PLANO, 'jwt')).toEqual(visitas);
      expect(a.fetchFn.mock.calls[0][0]).toBe(`http://s/api/mapa-murino/planos/${PLANO}/visitas`);
      await expect(cliente({ x: 1 }).client.obtenerMapaVisita(PLANO, visitas[0].visitaId)).rejects.toBeInstanceOf(ApiError);
      await expect(cliente({}, false, 401).client.listarVisitasPlano(PLANO)).rejects.toMatchObject({ statusCode: 401 });
      const caido = new MobileApiClient('http://s', vi.fn().mockRejectedValue(new Error('x')) as any);
      await expect(caido.crearPlano(PROYECTO, { nombre: 'A', puntos: [], cerrado: true })).rejects.toBeInstanceOf(ErrorDeConexion);
    });
  });
  describe('obtenerCatalogosTexto', () => {
    const catalogos = [{ id: 'hallazgos', titulo: 'Hallazgos', items: ['H1'] }];

    it('pide los catálogos con el token y valida la respuesta contra el contrato', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => catalogos });
      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
      expect(await client.obtenerCatalogosTexto('jwt')).toEqual(catalogos);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://test-server:3000/api/mantenimiento/catalogos-texto?todos=true',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer jwt' }) }),
      );
    });

    it('descarta un catálogo que no entiende (de un servidor más nuevo) sin perder los demás', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [...catalogos, { id: 'catalogo-futuro', titulo: 'X', items: [] }] });
      const client = new MobileApiClient('http://s', mockFetch as any);
      expect(await client.obtenerCatalogosTexto()).toEqual(catalogos);
    });

    it('distingue respuesta inválida, sesión vencida, error del servidor y falta de conexión', async () => {
      const malo = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'otro' }) }) as any);
      await expect(malo.obtenerCatalogosTexto()).rejects.toMatchObject({ statusCode: 502 });
      const e401 = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }) as any);
      await expect(e401.obtenerCatalogosTexto()).rejects.toBeInstanceOf(SesionVencidaError);
      const e500 = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }) as any);
      await expect(e500.obtenerCatalogosTexto()).rejects.toMatchObject({ statusCode: 500 });
      const caido = new MobileApiClient('http://s', vi.fn().mockRejectedValue(new Error('x')) as any);
      await expect(caido.obtenerCatalogosTexto()).rejects.toBeInstanceOf(ErrorDeConexion);
    });
  });
  describe('obtenerConfiguracionFormulario (§4.5, §13)', () => {
    const configuracion = { etiquetas: [], camposPersonalizados: [] };

    it('pide la configuración con el token y valida la respuesta', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => configuracion });
      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
      expect(await client.obtenerConfiguracionFormulario('jwt')).toEqual(configuracion);
      expect(mockFetch).toHaveBeenCalledWith(
        'http://test-server:3000/api/mantenimiento/configuracion-formulario',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer jwt' }) }),
      );
    });

    it('un servidor anterior sin la ruta (404) devuelve null; lo demás se distingue', async () => {
      const e404 = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }) as any);
      expect(await e404.obtenerConfiguracionFormulario()).toBeNull();
      const malo = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ etiquetas: 'x' }) }) as any);
      await expect(malo.obtenerConfiguracionFormulario()).rejects.toMatchObject({ statusCode: 502 });
      const e401 = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }) as any);
      await expect(e401.obtenerConfiguracionFormulario()).rejects.toBeInstanceOf(SesionVencidaError);
      const caido = new MobileApiClient('http://s', vi.fn().mockRejectedValue(new Error('x')) as any);
      await expect(caido.obtenerConfiguracionFormulario()).rejects.toBeInstanceOf(ErrorDeConexion);
    });
  });

  describe('obtenerSedesActivas (GAF-113)', () => {
    it('pide las sedes con el token y valida la respuesta contra el contrato', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ sedes: [] }) });
      const client = new MobileApiClient('http://test-server:3000', mockFetch as any);
      expect(await client.obtenerSedesActivas('jwt')).toEqual({ sedes: [] });
      expect(mockFetch).toHaveBeenCalledWith(
        'http://test-server:3000/api/operaciones/agenda/sedes-activas',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer jwt' }) }),
      );
    });

    it('distingue respuesta inválida, error del servidor y falta de conexión', async () => {
      const malo = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ sedes: 'x' }) }) as any);
      await expect(malo.obtenerSedesActivas()).rejects.toBeInstanceOf(ApiError);
      const e500 = new MobileApiClient('http://s', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }) as any);
      await expect(e500.obtenerSedesActivas()).rejects.toMatchObject({ statusCode: 500 });
      const caido = new MobileApiClient('http://s', vi.fn().mockRejectedValue(new Error('x')) as any);
      await expect(caido.obtenerSedesActivas()).rejects.toBeInstanceOf(ErrorDeConexion);
    });
  });
});

describe('MobileApiClient: obtenerDatosCorreccion', () => {
  const INSPECCION = '99999999-8888-4777-8666-555555555555';
  const SERVICIO = '11111111-2222-4333-8444-555555555555';
  const cuerpo = {
    inspeccionId: INSPECCION,
    servicioId: SERVICIO,
    campo: { observacionesLibre: 'x' },
    acta: null,
    configServicio: {
      proyectoId: '33333333-3333-4333-8333-333333333333',
      sedeDireccion: 'Av. Lima 123',
      tipoServicio: 'DSS',
      requiereCertificado: false,
      insumosAutorizados: [],
      equiposAutorizados: [],
      dosisReferencial: {},
    },
  };
  const resp = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

  it('pide los datos de la inspección con el token y valida la respuesta contra el contrato', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp(cuerpo));
    const cliente = new MobileApiClient('http://api.test', fetchFn as unknown as typeof fetch);
    expect(await cliente.obtenerDatosCorreccion(INSPECCION, 'jwt')).toEqual(cuerpo);
    expect(fetchFn.mock.calls[0][0]).toBe(`http://api.test/api/operaciones/inspecciones/${INSPECCION}/datos-correccion`);
    expect(fetchFn.mock.calls[0][1].headers.Authorization).toBe('Bearer jwt');
  });

  it('distingue sesión vencida, respuesta inválida, rechazo del servidor y falta de conexión', async () => {
    const con = (f: unknown) => new MobileApiClient('http://api.test', f as unknown as typeof fetch);
    await expect(con(vi.fn().mockResolvedValue(resp({}, 401))).obtenerDatosCorreccion(INSPECCION)).rejects.toBeInstanceOf(SesionVencidaError);
    await expect(con(vi.fn().mockResolvedValue(resp({ x: 1 }))).obtenerDatosCorreccion(INSPECCION)).rejects.toMatchObject({ statusCode: 502 });
    await expect(con(vi.fn().mockResolvedValue(resp({ message: 'no está devuelta' }, 409))).obtenerDatosCorreccion(INSPECCION)).rejects.toMatchObject({ statusCode: 409 });
    await expect(con(vi.fn().mockRejectedValue(new Error('red'))).obtenerDatosCorreccion(INSPECCION)).rejects.toBeInstanceOf(ErrorDeConexion);
  });
});

describe('MobileApiClient: cierre, visita, evidencias y sesión vencida', () => {
  const URL = 'http://api.test';
  const SERVICIO = '11111111-2222-4333-8444-555555555555';
  const VISITA = '66666666-2222-4333-8444-555555555555';
  const INSPECCION = '99999999-8888-4777-8666-555555555555';
  const resp = (body: unknown, status = 200) =>
    ({ ok: status < 400, status, statusText: String(status), json: async () => body }) as Response;

  it('asegurarInspeccion abre (o se suma a) la inspección de la visita con un POST idempotente, sin consultar antes', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(resp({ id: INSPECCION, estado: 'BORRADOR' }, 201));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);

    expect(await cliente.asegurarInspeccion(SERVICIO, 'tok', VISITA)).toEqual({ id: INSPECCION, estado: 'BORRADOR' });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe(`${URL}/api/operaciones/inspecciones`);
    expect(fetchFn.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ servicioId: SERVICIO, visitaId: VISITA });
  });

  it('asegurarInspeccion sin visita (atención en sede) envía solo el servicio', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(resp({ id: INSPECCION, estado: 'BORRADOR' }, 201));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);
    await cliente.asegurarInspeccion(SERVICIO, 'tok', null);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual({ servicioId: SERVICIO });
  });

  it('asegurarInspeccion: el 409 de una visita ya cerrada se informa como CERRADO (con su id si se puede leer)', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(resp({ message: 'La inspección de esta visita ya está cerrada', codigo: 'INSPECCION_CERRADA' }, 409))
      .mockResolvedValueOnce(resp({ id: INSPECCION, estado: 'CERRADO' }));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);

    expect(await cliente.asegurarInspeccion(SERVICIO, 'tok', VISITA)).toEqual({ id: INSPECCION, estado: 'CERRADO' });
    expect(fetchFn.mock.calls[1][0]).toBe(`${URL}/api/operaciones/inspecciones?servicioId=${SERVICIO}&visitaId=${VISITA}`);
  });

  it('asegurarInspeccion: si la cerrada no se puede leer (403), igual se informa CERRADO sin id', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(resp({ message: 'ya está cerrada', codigo: 'INSPECCION_CERRADA' }, 409))
      .mockResolvedValueOnce(resp({ message: 'No tiene permisos' }, 403));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);

    expect(await cliente.asegurarInspeccion(SERVICIO, 'tok', VISITA)).toEqual({ id: '', estado: 'CERRADO' });
  });

  it('asegurarInspeccion: otro 409 (borrador de otra visita abierto) y el 403 se informan como error, sin consultar', async () => {
    const otraVisita = vi
      .fn()
      .mockResolvedValueOnce(resp({ message: 'El servicio tiene abierta la inspección de otra visita', codigo: 'INSPECCION_DE_OTRA_VISITA' }, 409));
    await expect(
      new MobileApiClient(URL, otraVisita as unknown as typeof fetch).asegurarInspeccion(SERVICIO, 'tok', VISITA),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(otraVisita).toHaveBeenCalledTimes(1);

    const sinPermiso = vi.fn().mockResolvedValueOnce(resp({ message: 'La visita está asignada a otro técnico' }, 403));
    await expect(
      new MobileApiClient(URL, sinPermiso as unknown as typeof fetch).asegurarInspeccion(SERVICIO, 'tok', VISITA),
    ).rejects.toMatchObject({ statusCode: 403, message: 'La visita está asignada a otro técnico' });
    expect(sinPermiso).toHaveBeenCalledTimes(1);
  });

  it('cerrarInspeccion hace POST /cerrar con el token y devuelve el estado', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp({ id: INSPECCION, estado: 'CERRADO' }, 201));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);

    expect(await cliente.cerrarInspeccion(INSPECCION, 'tok')).toEqual({ estado: 'CERRADO', yaEstabaCerrada: false });

    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(`${URL}/api/operaciones/inspecciones/${INSPECCION}/cerrar`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({});
  });

  it('cerrarInspeccion envía los insumos y equipos registrados en campo para el informe', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp({ id: INSPECCION, estado: 'CERRADO' }, 201));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);
    const datos = {
      consumos: [{ insumoId: SERVICIO, dosisAplicada: '5 ml/L', lote: 'L-1', cantidadUtilizada: 2 }],
      equiposIds: [VISITA],
    };
    await cliente.cerrarInspeccion(INSPECCION, 'tok', datos);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toEqual(datos);
  });

  it('cerrarInspeccion trata el 409 (ya cerrada) como éxito', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp({ message: 'La inspección ya está cerrada' }, 409));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);
    expect(await cliente.cerrarInspeccion(INSPECCION, 'tok')).toEqual({ estado: 'CERRADO', yaEstabaCerrada: true });
  });

  it('cerrarInspeccion con 403 informa que solo un técnico participante puede cerrar', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp({ message: 'No tiene permisos' }, 403));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);
    await expect(cliente.cerrarInspeccion(INSPECCION, 'tok')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('un 401 en llamadas con sesión lanza SesionVencidaError con un mensaje claro', async () => {
    const fetchFn = vi.fn().mockResolvedValue(resp({ message: 'Unauthorized' }, 401));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);

    await expect(cliente.cerrarInspeccion(INSPECCION, 'tok')).rejects.toBeInstanceOf(SesionVencidaError);
    await expect(cliente.asegurarInspeccion(SERVICIO, 'tok')).rejects.toBeInstanceOf(SesionVencidaError);
    await expect(cliente.solicitarUrlSubida('k', 'image/jpeg', 'tok')).rejects.toBeInstanceOf(SesionVencidaError);
    await expect(cliente.obtenerMisServicios('tok')).rejects.toThrow(MENSAJE_SESION_VENCIDA);
    expect(MENSAJE_SESION_VENCIDA).toBe('Su sesión venció. Inicie sesión nuevamente cuando tenga señal.');
  });

  it('confirmarEvidencia: 201 confirma, 409 indica que aún no está en el almacenamiento', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(resp({ key: 'k' }, 201))
      .mockResolvedValueOnce(resp({ message: 'no existe' }, 409));
    const cliente = new MobileApiClient(URL, fetchFn as unknown as typeof fetch);

    expect(await cliente.confirmarEvidencia('inspections/INS_x/photos/PH_y.jpg', 'tok')).toBe(true);
    expect(await cliente.confirmarEvidencia('inspections/INS_x/photos/PH_y.jpg', 'tok')).toBe(false);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(`${URL}/api/mantenimiento/storage/evidencias/confirmar`);
    expect(JSON.parse(init.body)).toEqual({ key: 'inspections/INS_x/photos/PH_y.jpg' });
  });
});
