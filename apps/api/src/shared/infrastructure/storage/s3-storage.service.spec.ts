import { Readable } from 'stream';
import { S3StorageService } from './s3-storage.service';

describe('S3StorageService.obtenerBufferLimitado: lectura con tope de bytes (GAF-50)', () => {
  function conRespuesta(respuesta: (destruir: jest.Mock) => unknown) {
    const servicio = new S3StorageService();
    const destruir = jest.fn();
    const send = jest.fn(async () => respuesta(destruir));
    (servicio as unknown as { client: { send: typeof send } }).client = { send };
    return { servicio, destruir };
  }

  function cuerpo(trozos: Buffer[], destruir: jest.Mock) {
    const flujo = Readable.from(trozos);
    const original = flujo.destroy.bind(flujo);
    flujo.destroy = ((error?: Error) => {
      destruir();
      return original(error);
    }) as typeof flujo.destroy;
    return flujo;
  }

  it('lee el archivo completo si no supera el tope', async () => {
    const { servicio } = conRespuesta((d) => ({ ContentLength: 6, Body: cuerpo([Buffer.from('abc'), Buffer.from('def')], d) }));
    const lectura = await servicio.obtenerBufferLimitado('k', 6);
    expect(lectura.estado).toBe('LEIDO');
    expect(lectura.estado === 'LEIDO' && lectura.contenido.toString()).toBe('abcdef');
  });

  it('no descarga un archivo cuyo tamaño declarado supera el tope', async () => {
    const { servicio, destruir } = conRespuesta((d) => ({ ContentLength: 100, Body: cuerpo([Buffer.alloc(100)], d) }));
    expect(await servicio.obtenerBufferLimitado('k', 10)).toEqual({ estado: 'EXCEDE_LIMITE' });
    expect(destruir).toHaveBeenCalled();
  });

  it('corta la lectura apenas lo recibido supera el tope, aunque no declare tamaño', async () => {
    const { servicio, destruir } = conRespuesta((d) => ({ Body: cuerpo([Buffer.alloc(8), Buffer.alloc(8), Buffer.alloc(8)], d) }));
    expect(await servicio.obtenerBufferLimitado('k', 10)).toEqual({ estado: 'EXCEDE_LIMITE' });
    expect(destruir).toHaveBeenCalled();
  });

  it('una clave inexistente es NO_EXISTE; otro error del almacenamiento se propaga', async () => {
    const noExiste = conRespuesta(() => {
      throw Object.assign(new Error('no existe'), { name: 'NoSuchKey' });
    });
    expect(await noExiste.servicio.obtenerBufferLimitado('k', 10)).toEqual({ estado: 'NO_EXISTE' });
    const caido = conRespuesta(() => {
      throw new Error('conexión rechazada');
    });
    await expect(caido.servicio.obtenerBufferLimitado('k', 10)).rejects.toThrow('conexión rechazada');
  });
});

describe('S3StorageService.existeObjeto: ¿llegó el archivo? (GAF-39)', () => {
  function conSend(send: jest.Mock) {
    const servicio = new S3StorageService();
    (servicio as unknown as { client: { send: jest.Mock } }).client = { send };
    return servicio;
  }

  it('consulta solo la cabecera del objeto y responde true si existe', async () => {
    const send = jest.fn(async (_comando: unknown) => ({ ContentLength: 10 }));
    expect(await conSend(send).existeObjeto('inspections/INS_x/photos/a.jpg')).toBe(true);
    const comando = send.mock.calls[0][0] as { constructor: { name: string }; input: { Key: string } };
    expect(comando.constructor.name).toBe('HeadObjectCommand');
    expect(comando.input.Key).toBe('inspections/INS_x/photos/a.jpg');
  });

  it('un objeto inexistente (NotFound o 404) responde false; otro error se propaga', async () => {
    const noEncontrado = jest.fn(async () => {
      throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
    });
    expect(await conSend(noEncontrado).existeObjeto('k')).toBe(false);
    const solo404 = jest.fn(async () => {
      throw Object.assign(new Error('Unknown'), { name: 'Unknown', $metadata: { httpStatusCode: 404 } });
    });
    expect(await conSend(solo404).existeObjeto('k')).toBe(false);
    const caido = jest.fn(async () => {
      throw new Error('conexión rechazada');
    });
    await expect(conSend(caido).existeObjeto('k')).rejects.toThrow('conexión rechazada');
  });
});

describe('S3StorageService: configuración del endpoint (GAF-110)', () => {
  const original = process.env.MINIO_ENDPOINT;

  afterEach(() => {
    if (original === undefined) delete process.env.MINIO_ENDPOINT;
    else process.env.MINIO_ENDPOINT = original;
  });

  it('acepta una URL completa con protocolo', () => {
    process.env.MINIO_ENDPOINT = 'http://localhost:9000';
    expect(() => new S3StorageService()).not.toThrow();
    process.env.MINIO_ENDPOINT = 'https://storage.example.com';
    expect(() => new S3StorageService()).not.toThrow();
  });

  it('sin MINIO_ENDPOINT usa el MinIO local por defecto', () => {
    delete process.env.MINIO_ENDPOINT;
    expect(() => new S3StorageService()).not.toThrow();
  });

  it.each(['localhost', 'localhost:9000', 'ftp://localhost:9000'])('falla al arrancar con un mensaje claro si MINIO_ENDPOINT es "%s"', (valor) => {
    process.env.MINIO_ENDPOINT = valor;
    expect(() => new S3StorageService()).toThrow(
      `MINIO_ENDPOINT debe ser una URL completa con protocolo http o https (por ejemplo http://localhost:9000); se recibió "${valor}"`,
    );
  });
});
