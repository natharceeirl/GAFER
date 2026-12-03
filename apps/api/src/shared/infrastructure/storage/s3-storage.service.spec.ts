import { S3StorageService } from './s3-storage.service';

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
