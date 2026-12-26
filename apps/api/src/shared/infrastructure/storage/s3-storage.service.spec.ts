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

describe('S3StorageService.leerInicio: tamaño real y primeros bytes de un archivo (GAF-101)', () => {
  function conRespuesta(respuesta: () => unknown) {
    const servicio = new S3StorageService();
    const send = jest.fn(async () => respuesta());
    (servicio as unknown as { client: { send: typeof send } }).client = { send };
    return { servicio, send };
  }

  it('pide solo el rango inicial y toma el tamaño total del Content-Range', async () => {
    const { servicio, send } = conRespuesta(() => ({ ContentRange: 'bytes 0-3/2048', Body: Readable.from([Buffer.from([1, 2, 3, 4])]) }));
    const archivo = await servicio.leerInicio('planos/p/x.png', 4);
    expect(archivo).not.toBeNull();
    expect(archivo!.tamanoBytes).toBe(2048);
    expect(Array.from(archivo!.inicio)).toEqual([1, 2, 3, 4]);
    expect((send.mock.calls[0] as unknown[])[0]).toMatchObject({ input: { Key: 'planos/p/x.png', Range: 'bytes=0-3' } });
  });

  it('sin Content-Range usa el tamaño de la respuesta', async () => {
    const { servicio } = conRespuesta(() => ({ ContentLength: 2, Body: Readable.from([Buffer.from([7, 8])]) }));
    expect((await servicio.leerInicio('k', 8))?.tamanoBytes).toBe(2);
  });

  it('una clave inexistente es null; un archivo vacío mide 0; otro error se propaga', async () => {
    const noExiste = conRespuesta(() => {
      throw Object.assign(new Error('no existe'), { name: 'NoSuchKey' });
    });
    expect(await noExiste.servicio.leerInicio('k', 8)).toBeNull();
    const vacio = conRespuesta(() => {
      throw Object.assign(new Error('rango'), { name: 'InvalidRange' });
    });
    expect((await vacio.servicio.leerInicio('k', 8))?.tamanoBytes).toBe(0);
    const caido = conRespuesta(() => {
      throw new Error('conexión rechazada');
    });
    await expect(caido.servicio.leerInicio('k', 8)).rejects.toThrow('conexión rechazada');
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

describe('S3StorageService: endpoint público para URLs prefirmadas (despliegue detrás de un proxy)', () => {
  const variables = ['MINIO_ENDPOINT', 'MINIO_PUBLIC_ENDPOINT'] as const;
  const originales = Object.fromEntries(variables.map((v) => [v, process.env[v]]));

  afterEach(() => {
    for (const v of variables) {
      if (originales[v] === undefined) delete process.env[v];
      else process.env[v] = originales[v];
    }
  });

  async function hostInterno(servicio: S3StorageService): Promise<string> {
    const cliente = (servicio as unknown as { client: { config: { endpoint: () => Promise<{ hostname: string; port?: number }> } } })
      .client;
    const { hostname, port } = await cliente.config.endpoint();
    return port ? `${hostname}:${port}` : hostname;
  }

  it('firma subidas y descargas con MINIO_PUBLIC_ENDPOINT y deja el endpoint interno para las llamadas del servidor', async () => {
    process.env.MINIO_ENDPOINT = 'http://minio:9000';
    process.env.MINIO_PUBLIC_ENDPOINT = 'https://archivos.gafer.example.com';
    const servicio = new S3StorageService();

    const subida = new URL(await servicio.generarPresignedUploadUrl('insumos/ficha.pdf'));
    const descarga = new URL(await servicio.generarPresignedDownloadUrl('insumos/ficha.pdf'));

    for (const url of [subida, descarga]) {
      expect(url.origin).toBe('https://archivos.gafer.example.com');
      expect(url.pathname).toBe('/gafer-docs/insumos/ficha.pdf');
      expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
    }
    expect(await hostInterno(servicio)).toBe('minio:9000');
  });

  it('sin MINIO_PUBLIC_ENDPOINT firma con MINIO_ENDPOINT (comportamiento anterior)', async () => {
    process.env.MINIO_ENDPOINT = 'http://localhost:9000';
    delete process.env.MINIO_PUBLIC_ENDPOINT;
    const servicio = new S3StorageService();

    expect(new URL(await servicio.generarPresignedUploadUrl('k')).origin).toBe('http://localhost:9000');
    expect(new URL(await servicio.generarPresignedDownloadUrl('k')).origin).toBe('http://localhost:9000');
  });

  it('un MINIO_PUBLIC_ENDPOINT vacío equivale a no definirlo', async () => {
    process.env.MINIO_ENDPOINT = 'http://localhost:9000';
    process.env.MINIO_PUBLIC_ENDPOINT = '   ';
    const servicio = new S3StorageService();
    expect(new URL(await servicio.generarPresignedUploadUrl('k')).origin).toBe('http://localhost:9000');
  });

  it('falla al arrancar con un mensaje claro si MINIO_PUBLIC_ENDPOINT no es una URL completa', () => {
    process.env.MINIO_ENDPOINT = 'http://minio:9000';
    process.env.MINIO_PUBLIC_ENDPOINT = 'archivos.gafer.example.com';
    expect(() => new S3StorageService()).toThrow(
      'MINIO_PUBLIC_ENDPOINT debe ser una URL completa con protocolo http o https (por ejemplo https://archivos.example.com); se recibió "archivos.gafer.example.com"',
    );
  });
});

describe('S3StorageService: listar y borrar por prefijo (vistas previas temporales)', () => {
  function conSend(send: jest.Mock) {
    const servicio = new S3StorageService();
    (servicio as unknown as { client: { send: jest.Mock } }).client = { send };
    return servicio;
  }

  it('lista todas las páginas del prefijo con la fecha de cada objeto', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({ Contents: [{ Key: 'p/a.pdf', LastModified: new Date('2026-12-01T00:00:00Z') }], IsTruncated: true, NextContinuationToken: 't1' })
      .mockResolvedValueOnce({ Contents: [{ Key: 'p/b.pdf', LastModified: new Date('2026-12-02T00:00:00Z') }], IsTruncated: false });
    const servicio = conSend(send);
    expect(await servicio.listarObjetos('p/')).toEqual([
      { clave: 'p/a.pdf', modificado: new Date('2026-12-01T00:00:00Z') },
      { clave: 'p/b.pdf', modificado: new Date('2026-12-02T00:00:00Z') },
    ]);
    expect(send.mock.calls[0][0].input).toMatchObject({ Prefix: 'p/' });
    expect(send.mock.calls[1][0].input).toMatchObject({ Prefix: 'p/', ContinuationToken: 't1' });
  });

  it('borra en lotes de hasta 1000 claves y no llama si no hay nada que borrar', async () => {
    const send = jest.fn().mockResolvedValue({});
    const servicio = conSend(send);
    await servicio.eliminarObjetos([]);
    expect(send).not.toHaveBeenCalled();
    await servicio.eliminarObjetos(Array.from({ length: 1001 }, (_, i) => `p/${i}.pdf`));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0].input.Delete.Objects).toHaveLength(1000);
    expect(send.mock.calls[1][0].input.Delete.Objects).toEqual([{ Key: 'p/1000.pdf' }]);
  });
});
