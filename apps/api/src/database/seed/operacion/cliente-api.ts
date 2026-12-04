/**
 * cliente-api.ts
 * Cliente HTTP mínimo del seed de operación: inicia sesión como cada usuario de ejemplo y llama a la API real,
 * para que las reglas, la auditoría, los PDF y los movimientos de inventario sean los de producción.
 */

export interface Sesion {
  token: string;
  id: string;
  usuario: string;
  nombre: string;
}

export interface Respuesta<T> {
  status: number;
  body: T;
}

export class ErrorApi extends Error {
  constructor(
    readonly metodo: string,
    readonly ruta: string,
    readonly status: number,
    readonly cuerpo: string,
  ) {
    super(`${metodo} ${ruta} respondió ${status}: ${cuerpo.slice(0, 600)}`);
  }
}

export class ClienteApi {
  constructor(private readonly base: string) {}

  async iniciarSesion(usuario: string, clave: string, cliente: 'web' | 'mobile'): Promise<Sesion> {
    const { body } = await this.pedir<{ token: string; usuario: { id: string; usuario: string; nombres: string; apellidos: string } }>(
      'POST',
      '/auth/login',
      undefined,
      { usuario, clave, cliente },
    );
    return {
      token: body.token,
      id: body.usuario.id,
      usuario: body.usuario.usuario,
      nombre: `${body.usuario.nombres} ${body.usuario.apellidos}`.trim(),
    };
  }

  async pedir<T = any>(
    metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    ruta: string,
    sesion?: Sesion,
    cuerpo?: unknown,
  ): Promise<Respuesta<T>> {
    const res = await this.crudo(metodo, ruta, sesion, cuerpo);
    const texto = await res.text();
    if (!res.ok) throw new ErrorApi(metodo, ruta, res.status, texto);
    const body = (texto && (res.headers.get('content-type') ?? '').includes('json') ? JSON.parse(texto) : texto) as T;
    return { status: res.status, body };
  }

  /** Sin interpretar la respuesta (p. ej. para descargar un PDF). */
  async crudo(metodo: string, ruta: string, sesion?: Sesion, cuerpo?: unknown): Promise<Response> {
    const headers: Record<string, string> = {};
    if (sesion) headers.Authorization = `Bearer ${sesion.token}`;
    if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(`${this.base}${ruta}`, {
      method: metodo,
      headers,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  }

  get = <T = any>(ruta: string, sesion: Sesion) => this.pedir<T>('GET', ruta, sesion);
  post = <T = any>(ruta: string, cuerpo: unknown, sesion: Sesion) => this.pedir<T>('POST', ruta, sesion, cuerpo);
  put = <T = any>(ruta: string, cuerpo: unknown, sesion: Sesion) => this.pedir<T>('PUT', ruta, sesion, cuerpo);
  patch = <T = any>(ruta: string, cuerpo: unknown, sesion: Sesion) => this.pedir<T>('PATCH', ruta, sesion, cuerpo);
  delete = (ruta: string, sesion: Sesion) => this.pedir('DELETE', ruta, sesion);
}

/** Sube bytes a una URL prefirmada del almacenamiento (PUT directo a MinIO/S3). */
export async function subirAUrlFirmada(url: string, bytes: Buffer, contentType: string): Promise<void> {
  const res = await fetch(url, { method: 'PUT', body: new Uint8Array(bytes), headers: { 'Content-Type': contentType } });
  if (!res.ok) throw new Error(`La subida al almacenamiento respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
