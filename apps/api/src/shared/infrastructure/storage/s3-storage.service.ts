import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  NoSuchKey,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * El cliente S3 necesita una URL completa. Un valor como `localhost` fallaba recién al primer uso con un
 * "Invalid URL" difícil de rastrear (GAF-110): se rechaza al arrancar, diciendo qué valor llegó y qué se espera.
 */
function endpointValido(variable: string, valor: string, ejemplo: string): string {
  let protocolo: string | null = null;
  try {
    protocolo = new URL(valor).protocol;
  } catch {
    protocolo = null;
  }
  if (protocolo !== 'http:' && protocolo !== 'https:') {
    throw new Error(
      `${variable} debe ser una URL completa con protocolo http o https (por ejemplo ${ejemplo}); se recibió "${valor}"`,
    );
  }
  return valor;
}

@Injectable()
export class S3StorageService implements OnApplicationBootstrap {
  private readonly logger = new Logger(S3StorageService.name);
  /** Cliente para las llamadas del propio servidor (red interna: p. ej. http://minio:9000). */
  private readonly client: S3Client;
  /**
   * Cliente que solo firma URLs para el navegador o el móvil. Es el mismo `client` salvo que exista
   * MINIO_PUBLIC_ENDPOINT: detrás de un proxy (Dokploy/Traefik) los contenedores no siempre alcanzan el dominio
   * público del almacenamiento, pero la firma debe llevar ese host. Firmar no abre conexiones.
   */
  private readonly firmador: S3Client;
  private bucketListo: Promise<void> | null = null;
  private readonly bucket: string;

  constructor() {
    const endpoint = endpointValido('MINIO_ENDPOINT', process.env.MINIO_ENDPOINT || 'http://localhost:9000', 'http://localhost:9000');
    const publico = process.env.MINIO_PUBLIC_ENDPOINT?.trim();
    const accessKeyId = process.env.MINIO_ROOT_USER || 'gafer';
    const secretAccessKey = process.env.MINIO_ROOT_PASSWORD || 'gafersecret';
    this.bucket = process.env.MINIO_BUCKET || 'gafer-docs';

    const crearCliente = (url: string) =>
      new S3Client({
        endpoint: url,
        region: 'us-east-1',
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
        forcePathStyle: true, // Requerido para MinIO S3
      });

    this.client = crearCliente(endpoint);
    this.firmador = publico
      ? crearCliente(endpointValido('MINIO_PUBLIC_ENDPOINT', publico, 'https://archivos.example.com'))
      : this.client;
  }

  getBucketName(): string {
    return this.bucket;
  }

  /**
   * Crea el bucket si no existe (el servidor y el worker pueden arrancar contra un MinIO nuevo).
   * Se comprueba una sola vez por proceso; si falla, el siguiente uso lo vuelve a intentar.
   */
  asegurarBucket(): Promise<void> {
    this.bucketListo ??= this.crearBucketSiFalta().catch((error) => {
      this.bucketListo = null;
      throw error;
    });
    return this.bucketListo;
  }

  private async crearBucketSiFalta(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status !== 404) throw error;
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      this.logger.log(`Bucket ${this.bucket} creado`);
    }
  }

  /** El arranque no depende de MinIO: si no responde, se avisa y se reintenta en el primer uso. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.asegurarBucket();
    } catch (error) {
      this.logger.warn(`No se pudo verificar el bucket ${this.bucket} al arrancar: ${(error as Error).message}`);
    }
  }

  /**
   * Genera una URL prefirmada para subida directa de archivos (fichas técnicas, MSDS)
   */
  async generarPresignedUploadUrl(
    key: string,
    contentType = 'application/pdf',
    expiresInSeconds = 900,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });

    return getSignedUrl(this.firmador, command, { expiresIn: expiresInSeconds });
  }

  /**
   * Genera una URL prefirmada para visualización o descarga segura de archivos
   */
  async generarPresignedDownloadUrl(
    key: string,
    expiresInSeconds = 3600,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    return getSignedUrl(this.firmador, command, { expiresIn: expiresInSeconds });
  }

  /**
   * Sube un buffer directamente (ej. para reportes generados por el backend)
   */
  async subirBuffer(
    key: string,
    buffer: Buffer,
    contentType = 'application/pdf',
  ): Promise<void> {
    await this.asegurarBucket();
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    });

    await this.client.send(command);
  }

  /**
   * ¿Existe el objeto? Solo pide la cabecera (HEAD), sin descargar el archivo (GAF-39: llegada de una foto o firma).
   * Un error que no sea "no existe" se propaga: quien llama decide si lo trata como pendiente.
   */
  async existeObjeto(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (error) {
      const { name, $metadata } = error as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (name === 'NotFound' || name === 'NoSuchKey' || $metadata?.httpStatusCode === 404) return false;
      throw error;
    }
  }

  /** Descarga un objeto completo en memoria (PDF). Devuelve `null` si la clave no existe. */
  async obtenerBuffer(key: string): Promise<Buffer | null> {
    try {
      const respuesta = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return Buffer.from(await respuesta.Body!.transformToByteArray());
    } catch (error) {
      if (error instanceof NoSuchKey || (error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }

  /**
   * Tamaño real y primeros `bytes` de un objeto, sin descargarlo entero (validar una imagen subida, GAF-101).
   * Devuelve `null` si la clave no existe; un objeto vacío mide 0. Otro error se propaga.
   */
  async leerInicio(key: string, bytes: number): Promise<{ tamanoBytes: number; inicio: Uint8Array } | null> {
    let respuesta;
    try {
      respuesta = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
    } catch (error) {
      const nombre = (error as { name?: string }).name;
      if (error instanceof NoSuchKey || nombre === 'NoSuchKey') return null;
      if (nombre === 'InvalidRange') return { tamanoBytes: 0, inicio: new Uint8Array() };
      throw error;
    }
    const partes: Buffer[] = [];
    for await (const parte of (respuesta.Body as AsyncIterable<Uint8Array> | undefined) ?? []) partes.push(Buffer.from(parte));
    const inicio = new Uint8Array(Buffer.concat(partes)).slice(0, bytes);
    const total = /\/(\d+)$/.exec(respuesta.ContentRange ?? '')?.[1];
    return { tamanoBytes: total !== undefined ? Number(total) : (respuesta.ContentLength ?? inicio.length), inicio };
  }

  /**
   * Descarga un objeto por partes con un tope de bytes (anexos de insumos, GAF-50). Si el tamaño declarado o lo
   * recibido supera el tope, corta la descarga y no retiene lo leído. Un error que no sea "no existe" se propaga.
   */
  async obtenerBufferLimitado(
    key: string,
    maxBytes: number,
  ): Promise<{ estado: 'LEIDO'; contenido: Buffer } | { estado: 'NO_EXISTE' } | { estado: 'EXCEDE_LIMITE' }> {
    let respuesta;
    try {
      respuesta = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      if (error instanceof NoSuchKey || (error as { name?: string }).name === 'NoSuchKey') return { estado: 'NO_EXISTE' };
      throw error;
    }
    const cuerpo = respuesta.Body as (AsyncIterable<Uint8Array> & { destroy?: () => void }) | undefined;
    if (!cuerpo) return { estado: 'LEIDO', contenido: Buffer.alloc(0) };
    if (typeof respuesta.ContentLength === 'number' && respuesta.ContentLength > maxBytes) {
      cuerpo.destroy?.();
      return { estado: 'EXCEDE_LIMITE' };
    }
    const partes: Buffer[] = [];
    let total = 0;
    for await (const parte of cuerpo) {
      total += parte.length;
      if (total > maxBytes) {
        cuerpo.destroy?.();
        return { estado: 'EXCEDE_LIMITE' };
      }
      partes.push(Buffer.from(parte));
    }
    return { estado: 'LEIDO', contenido: Buffer.concat(partes, total) };
  }
  /** Objetos bajo un prefijo, con su fecha de última modificación (recorre todas las páginas). */
  async listarObjetos(prefijo: string): Promise<Array<{ clave: string; modificado: Date }>> {
    const objetos: Array<{ clave: string; modificado: Date }> = [];
    let continuacion: string | undefined;
    do {
      const respuesta = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefijo, ContinuationToken: continuacion }),
      );
      for (const objeto of respuesta.Contents ?? []) {
        if (objeto.Key) objetos.push({ clave: objeto.Key, modificado: objeto.LastModified ?? new Date(0) });
      }
      continuacion = respuesta.IsTruncated ? respuesta.NextContinuationToken : undefined;
    } while (continuacion);
    return objetos;
  }

  /** Borra objetos (S3 acepta hasta 1000 claves por pedido). */
  async eliminarObjetos(claves: string[]): Promise<void> {
    for (let i = 0; i < claves.length; i += 1000) {
      const lote = claves.slice(i, i + 1000);
      await this.client.send(
        new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: lote.map((Key) => ({ Key })), Quiet: true } }),
      );
    }
  }
}
