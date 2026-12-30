/**
 * GAFER Mobile — Fotos tomadas mientras Android cerraba la app.
 *
 * En teléfonos con poca memoria, Android termina el proceso de la app mientras la cámara está abierta. La recuperación
 * de `expo-image-picker` (`getPendingResultAsync`) no cubre ese caso: guarda su estado cuando la pantalla se destruye en
 * orden, no cuando se termina el proceso, así que al volver no reconoce el resultado y lo ignora. La cámara, en cambio,
 * ya escribió la foto en el archivo temporal que la app le dio (`cache/ImagePicker/`), y nadie lo borra.
 *
 * Por eso, antes de abrir la cámara se anota para quién es la foto (técnico, servicio y sección) y qué archivos había.
 * Al volver, el único archivo nuevo es esa foto: se copia a un lugar seguro con sus datos y solo se entrega a la misma
 * sección del mismo servicio y al mismo técnico. Ante la duda no se entrega a nadie.
 */
import { log } from '../../../shared/log';
import { esEntornoNativo, obtenerFilesystem, type FilesystemPort } from '../../../shared/storage/filesystem';
import { generarUuid } from '../../../shared/utils/uuid';

export interface ContextoCaptura {
  usuarioId: string;
  servicioId: string;
  /** Formulario que lleva la foto: el del servicio o el acta DRT anterior. */
  seccion: 'CAMPO' | 'DRT';
}

interface CapturaEnCurso extends ContextoCaptura {
  id: string;
  iniciadaEn: string;
  /** Archivos que ya estaban en la carpeta de la cámara: ninguno puede ser esta foto. */
  previos: string[];
}

export interface CapturaRescatada extends ContextoCaptura {
  id: string;
  /** Instante en que la cámara guardó la foto. */
  capturadaEn: string;
}

export interface ArchivoCamara {
  nombre: string;
  tamano: number;
  /** Milisegundos desde 1970; null si el sistema no lo informa. */
  modificadoEn: number | null;
}

/** Carpeta temporal donde `expo-image-picker` recibe las fotos de la cámara. */
export interface CarpetaCamaraPort {
  listar(): Promise<ArchivoCamara[]>;
  leer(nombre: string): Promise<Uint8Array>;
  eliminar(nombre: string): Promise<void>;
}

const CARPETA = 'capturas-interrumpidas';
const EN_CURSO = `${CARPETA}/en-curso.json`;
const DIAS_CONSERVACION = 30;

const rutaFoto = (id: string) => `${CARPETA}/${id}.jpg`;
const rutaDatos = (id: string) => `${CARPETA}/${id}.json`;
const esJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

interface ArchivoExpo {
  name?: string;
  uri: string;
  size: number;
  modificationTime?: number | null;
  bytes?(): Promise<Uint8Array>;
  delete(): void;
}

class CarpetaCamaraExpo implements CarpetaCamaraPort {
  private archivos(): ArchivoExpo[] {
    // Referencia estática literal obligatoria para que Metro incluya expo-file-system en el bundle nativo.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Directory, Paths } = require('expo-file-system');
    const carpeta = new Directory(Paths.cache, 'ImagePicker');
    if (!carpeta.exists) return [];
    return (carpeta.list() as ArchivoExpo[]).filter((a) => typeof a.bytes === 'function');
  }

  private nombre(archivo: ArchivoExpo): string {
    return archivo.name || archivo.uri.split('/').pop() || '';
  }

  private buscar(nombre: string): ArchivoExpo | undefined {
    return this.archivos().find((a) => this.nombre(a) === nombre);
  }

  async listar(): Promise<ArchivoCamara[]> {
    return this.archivos().map((a) => ({ nombre: this.nombre(a), tamano: a.size ?? 0, modificadoEn: a.modificationTime ?? null }));
  }

  async leer(nombre: string): Promise<Uint8Array> {
    const archivo = this.buscar(nombre);
    if (!archivo?.bytes) throw new Error(`La cámara ya no tiene el archivo ${nombre}`);
    return new Uint8Array(await archivo.bytes());
  }

  async eliminar(nombre: string): Promise<void> {
    this.buscar(nombre)?.delete();
  }
}

const CARPETA_VACIA: CarpetaCamaraPort = {
  listar: async () => [],
  leer: async () => new Uint8Array(),
  eliminar: async () => undefined,
};

/**
 * Todo es "lo mejor posible": un fallo aquí se registra y nunca impide tomar una foto. Las operaciones van en fila para
 * que el arranque de la app y la pantalla de fotos no rescaten dos veces la misma.
 */
export class CapturasInterrumpidas {
  private fila: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly fs: () => FilesystemPort = obtenerFilesystem,
    private readonly camara: CarpetaCamaraPort = esEntornoNativo() ? new CarpetaCamaraExpo() : CARPETA_VACIA,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  private enFila<T>(siFalla: T, tarea: () => Promise<T>): Promise<T> {
    const resultado = this.fila.then(tarea).catch((error: unknown) => {
      log.warn('No se pudo revisar la foto interrumpida:', error);
      return siFalla;
    });
    this.fila = resultado;
    return resultado;
  }

  private async leerJson<T>(ruta: string): Promise<T | null> {
    if (!(await this.fs().existe(ruta))) return null;
    try {
      return JSON.parse(await this.fs().leer(ruta)) as T;
    } catch {
      return null;
    }
  }

  /** Antes de abrir la cámara o la galería. Sin contexto (galería, plano) solo cierra la captura anterior. */
  iniciar(contexto?: ContextoCaptura): Promise<void> {
    return this.enFila(undefined, async () => {
      await this.rescatarEnCurso();
      await this.fs().eliminar(EN_CURSO);
      if (!contexto) return;
      const enCurso: CapturaEnCurso = {
        usuarioId: contexto.usuarioId,
        servicioId: contexto.servicioId,
        seccion: contexto.seccion,
        id: generarUuid(),
        iniciadaEn: this.ahora().toISOString(),
        previos: (await this.camara.listar()).map((a) => a.nombre),
      };
      await this.fs().escribir(EN_CURSO, JSON.stringify(enCurso));
    });
  }

  /** La cámara respondió con la app en marcha: no hay nada que rescatar. */
  terminar(): Promise<void> {
    return this.enFila(undefined, () => this.fs().eliminar(EN_CURSO));
  }

  /** Al abrir la app: pone a salvo la foto interrumpida y devuelve las que esperan a este técnico. */
  rescatar(usuarioId: string): Promise<CapturaRescatada[]> {
    return this.enFila<CapturaRescatada[]>([], async () => {
      await this.rescatarEnCurso();
      return (await this.listarRescatadas()).filter((c) => c.usuarioId === usuarioId);
    });
  }

  /** Fotos rescatadas de esta misma sección, servicio y técnico, con su contenido. */
  pendientes(contexto: ContextoCaptura): Promise<{ captura: CapturaRescatada; bytes: Uint8Array; uri: string }[]> {
    return this.enFila<{ captura: CapturaRescatada; bytes: Uint8Array; uri: string }[]>([], async () => {
      await this.rescatarEnCurso();
      const propias = (await this.listarRescatadas()).filter(
        (c) => c.usuarioId === contexto.usuarioId && c.servicioId === contexto.servicioId && c.seccion === contexto.seccion,
      );
      const fotos: { captura: CapturaRescatada; bytes: Uint8Array; uri: string }[] = [];
      for (const captura of propias) {
        const ruta = rutaFoto(captura.id);
        fotos.push({ captura, bytes: await this.fs().leerBytes(ruta), uri: this.fs().obtenerUri?.(ruta) ?? ruta });
      }
      return fotos;
    });
  }

  /** La foto ya es parte del servicio (o el técnico descartó el borrador). */
  olvidar(id: string): Promise<void> {
    return this.enFila(undefined, () => this.borrar(id));
  }

  /** El borrador se descartó: sus fotos no deben quedar en el teléfono. */
  descartarDeServicio(servicioId: string, usuarioId: string): Promise<void> {
    return this.enFila(undefined, async () => {
      const enCurso = await this.leerJson<CapturaEnCurso>(EN_CURSO);
      if (enCurso?.servicioId === servicioId && enCurso.usuarioId === usuarioId) {
        await this.rescatarEnCurso();
        await this.fs().eliminar(EN_CURSO);
      }
      for (const c of await this.listarRescatadas()) {
        if (c.servicioId === servicioId && c.usuarioId === usuarioId) await this.borrar(c.id);
      }
    });
  }

  private async borrar(id: string): Promise<void> {
    await this.fs().eliminar(rutaDatos(id));
    await this.fs().eliminar(rutaFoto(id));
  }

  /**
   * Si la cámara aún no guardó nada (se canceló o sigue abierta) la anotación se conserva: otra captura siempre pasa
   * antes por `iniciar`, así que un archivo nuevo posterior solo puede ser de esta.
   */
  private async rescatarEnCurso(): Promise<void> {
    const enCurso = await this.leerJson<CapturaEnCurso>(EN_CURSO);
    if (!enCurso) return;
    const nuevos = (await this.camara.listar()).filter((a) => a.tamano > 0 && !enCurso.previos.includes(a.nombre));
    if (nuevos.length === 0) return;
    if (nuevos.length > 1) {
      log.warn('Hay más de una foto sin dueño en la carpeta de la cámara: no se agrega ninguna.', { cantidad: nuevos.length });
      await this.fs().eliminar(EN_CURSO);
      return;
    }
    const [archivo] = nuevos;
    const bytes = await this.camara.leer(archivo.nombre);
    if (!esJpeg(bytes)) return;
    const captura: CapturaRescatada = {
      id: enCurso.id,
      usuarioId: enCurso.usuarioId,
      servicioId: enCurso.servicioId,
      seccion: enCurso.seccion,
      capturadaEn: archivo.modificadoEn ? new Date(archivo.modificadoEn).toISOString() : enCurso.iniciadaEn,
    };
    // Los datos van al final: sin ellos la foto no cuenta como rescatada y se reintenta con la anotación, que sigue ahí.
    await this.fs().escribir(rutaFoto(captura.id), bytes);
    await this.fs().escribir(rutaDatos(captura.id), JSON.stringify(captura));
    await this.fs().eliminar(EN_CURSO);
    await this.camara.eliminar(archivo.nombre);
  }

  private async listarRescatadas(): Promise<CapturaRescatada[]> {
    const limite = this.ahora().getTime() - DIAS_CONSERVACION * 24 * 60 * 60 * 1000;
    const vigentes: CapturaRescatada[] = [];
    for (const ruta of await this.fs().listar(CARPETA)) {
      if (!ruta.endsWith('.json') || ruta === EN_CURSO) continue;
      const captura = await this.leerJson<CapturaRescatada>(ruta);
      if (!captura || !(await this.fs().existe(rutaFoto(captura.id)))) continue;
      if (new Date(captura.capturadaEn).getTime() < limite) await this.borrar(captura.id);
      else vigentes.push(captura);
    }
    return vigentes.sort((a, b) => a.capturadaEn.localeCompare(b.capturadaEn));
  }
}

let porDefecto: CapturasInterrumpidas | null = null;

export function obtenerCapturasInterrumpidas(): CapturasInterrumpidas {
  porDefecto ??= new CapturasInterrumpidas();
  return porDefecto;
}

export function configurarCapturasInterrumpidas(capturas: CapturasInterrumpidas | null): void {
  porDefecto = capturas;
}
