// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { deflateSync } from 'zlib';
import { estadoDelMapa, reporteRoedores, type DatosInformePdf, type EventoEstacion, type VisitaMapa } from '@gafer/api';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO, type InspeccionRegistrada, type ReporteRoedores } from '@gafer/contracts';
import { COLORES_AURA, COLORES_ICONO, PdfkitReporteRoedoresRenderer } from './reporte-roedores.renderer';
import { cargarLogoGafer } from './logo-gafer';
import { imagenesPorHoja, type ImagenEnHoja } from '../testing/imagenes-pdf';

const PLANO = { id: 'plano-1', nombre: 'Planta baja', puntos: [{ x: 0, y: 0 }, { x: 416, y: 0 }, { x: 416, y: 288 }, { x: 0, y: 288 }], cerrado: true };
const ALMACEN = { id: 'plano-2', nombre: 'Almacén', puntos: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 192 }], cerrado: true };

const inspeccion = (huboConsumo: boolean, extra: Partial<InspeccionRegistrada> = {}): InspeccionRegistrada => ({
  fecha: '2000-01-01',
  tipoCebo: 'Bloque parafinado',
  cantidadGramos: 20,
  lote: 'L-77',
  vencimiento: '2027-01-01',
  huboConsumo,
  ...(huboConsumo ? { porcentajeConsumo: 50, cantidadReposicion: 10 } : { estadoFisico: 'BUENAS_CONDICIONES', cantidadRepuesta: 0 }),
  ...extra,
});

function evento(numero: number, consumo: boolean | null, extra: Partial<EventoEstacion> = {}): EventoEstacion {
  return {
    estacionId: `e${numero}`,
    numero,
    planoId: PLANO.id,
    tipoEstacion: numero === 3 ? 'TRAMPA_MECANICA' : 'CEBO_RATICIDA',
    posicion: { x: 64 * numero, y: 96 + 16 * numero },
    instalada: consumo === null,
    reubicadaDesde: null,
    inspeccion: consumo === null ? null : inspeccion(consumo, numero === 1 ? { observaciones: `Excretas frescas junto a E${numero}` } : {}),
    ...extra,
  };
}

/** Seis visitas del plano: E1 consume siempre, E2 alterna, E3 nunca, E4 se instala en la cuarta visita. */
const CONSUMOS: Array<Array<boolean | null>> = [
  [null, null, null],
  [true, true, false],
  [true, false, false],
  [true, true, false, null],
  [true, true, false, true],
  [true, false, false, true],
];
const VISITAS: VisitaMapa[] = CONSUMOS.map((fila, i) => ({
  id: `v${i + 1}`,
  fecha: new Date(Date.UTC(2026, 2, 1 + 7 * i)).toISOString().slice(0, 10),
  tecnico: '',
  eventos: fila.map((consumo, j) => evento(j + 1, consumo)),
}));
const ULTIMA = VISITAS.length - 1;

function reporte(): ReporteRoedores {
  const datos = reporteRoedores({
    proyectoId: 'proy-1',
    visita: { id: VISITAS[ULTIMA].id, fecha: VISITAS[ULTIMA].fecha },
    planos: [
      { plano: PLANO, historial: VISITAS },
      { plano: ALMACEN, historial: [] },
    ],
  });
  if (!datos) throw new Error('El fixture debe tener datos');
  return datos;
}

function datosBase(extra: Partial<DatosInformePdf> = {}): DatosInformePdf {
  return {
    documento: { id: 'd1', tipo: 'REPORTE', codigo: 'REPORTE-QA001-001-2026', numeroCorrelativo: 1, estado: 'APROBADO', fecha: '2026-04-06' },
    empresa: { razonSocial: 'GAFER DEMO S.A.C.', ruc: null, direccion: null, telefono: null },
    director: { nombre: 'Ing. Director Demo', cip: '84512', firma: null },
    cliente: {
      razonSocial: 'Cliente Prueba 001 S.A.',
      ruc: '20000000001',
      direccionFiscal: 'Av. Las Palmas 123',
      giroNegocio: 'Energía',
      contactoNombre: 'Carlos Ramos',
      contactoCargo: 'Jefe de SSOMA',
      contactoTelefono: '958123456',
    },
    sede: { nombre: 'PLANTA_001', direccion: 'Carretera Km 12', distrito: 'Mollendo', provincia: 'Islay', departamento: 'Arequipa', contactoNombre: '', contactoCargo: '' },
    servicios: [],
    insumos: [],
    personal: [],
    observaciones: { observaciones: [], recomendaciones: [] },
    inspeccion: null,
    aprobacion: { usuario: 'SUP.UNO', nombre: 'Sara Supervisora Demo', cargo: 'SUPERVISOR', fecha: '2026-04-06T20:30:00.000Z' },
    firmaCliente: null,
    fotos: [],
    anexos: { conInspeccion: false, insumos: [] },
    reporteRoedores: reporte(),
    ...extra,
  };
}

async function abrir(buffer: Buffer) {
  return pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
}

/** Texto de todas las hojas (pdf.js), para comprobar lo que realmente quedó escrito en el PDF. */
async function leer(buffer: Buffer) {
  const documento = await abrir(buffer);
  let texto = '';
  for (let n = 1; n <= documento.numPages; n++) {
    const contenido = await (await documento.getPage(n)).getTextContent();
    texto += contenido.items.map((i: { str: string; hasEOL?: boolean }) => i.str + (i.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  return { texto: texto.replace(/\s+/g, ' '), paginas: documento.numPages as number };
}

function hex(args: unknown[]): string {
  if (typeof args[0] === 'string') return args[0].toLowerCase();
  return `#${Array.from(args as ArrayLike<number>).slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Colores de relleno sólidos que realmente se usaron al dibujar el PDF. */
async function coloresDeRelleno(buffer: Buffer): Promise<Set<string>> {
  const documento = await abrir(buffer);
  const colores = new Set<string>();
  for (let n = 1; n <= documento.numPages; n++) {
    const { fnArray, argsArray } = await (await documento.getPage(n)).getOperatorList();
    fnArray.forEach((fn: number, i: number) => {
      if (fn === pdfjs.OPS.setFillRGBColor) colores.add(hex(argsArray[i]));
    });
  }
  return colores;
}

/** PNG RGB de `ancho` x `alto` píxeles, armado a mano para no depender de archivos binarios en el repositorio. */
function png(ancho: number, alto: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const trozo = (tipo: string, datos: Buffer) => {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const cuerpo = Buffer.concat([Buffer.from(tipo), datos]);
    const suma = Buffer.alloc(4);
    suma.writeUInt32BE(crc(cuerpo));
    return Buffer.concat([largo, cuerpo, suma]);
  };
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera[8] = 8;
  cabecera[9] = 2;
  const fila = Buffer.concat([Buffer.from([0]), Buffer.alloc(ancho * 3, 0xd0)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(Buffer.concat(Array.from({ length: alto }, () => fila)))),
    trozo('IEND', Buffer.alloc(0)),
  ]);
}

/** Cada imagen dibujada en el PDF, con el ancho y el alto con que se pintó (matriz `cm` previa al `Do`). */
async function imagenesDibujadas(buffer: Buffer): Promise<Array<{ ancho: number; alto: number }>> {
  const documento = await abrir(buffer);
  const imagenes: Array<{ ancho: number; alto: number }> = [];
  for (let n = 1; n <= documento.numPages; n++) {
    const { fnArray, argsArray } = await (await documento.getPage(n)).getOperatorList();
    let ultima: number[] = [1, 0, 0, 1, 0, 0];
    fnArray.forEach((fn: number, i: number) => {
      if (fn === pdfjs.OPS.transform) ultima = argsArray[i];
      if (fn === pdfjs.OPS.paintImageXObject) imagenes.push({ ancho: Math.abs(ultima[0]), alto: Math.abs(ultima[3]) });
    });
  }
  return imagenes;
}

/** El reporte del fixture con la imagen del plano congelada: E1 y E2 ubicadas sobre ella, E3 y E4 sin ubicar. */
function reporteConImagen(): ReporteRoedores {
  const base = reporte();
  const [planta, ...resto] = base.planos;
  return {
    ...base,
    planos: [
      {
        ...planta,
        imagen: {
          version: 2,
          storageKey: 'planos/plano-1/imagen.png',
          contentType: 'image/png',
          vigenteDesde: '2026-03-01',
          ubicaciones: [
            { estacionId: 'e1', posicion: { x: 0.2, y: 0.3 } },
            { estacionId: 'e2', posicion: { x: 0.7, y: 0.6 } },
          ],
        },
      },
      ...resto,
    ],
  };
}

const AURA_TEXTO: Record<string, string> = { SIN_COLOR: 'Sin aura', VERDE: 'Verde', AMARILLO: 'Amarillo', NARANJA: 'Naranja', ROJO: 'Rojo' };
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('PdfkitReporteRoedoresRenderer (GAF-63)', () => {
  // Sin logo: estas pruebas cuentan las imágenes de los planos; el logo tiene su propio bloque al final.
  const renderer = new PdfkitReporteRoedoresRenderer(null);
  let pdf: Buffer;
  let texto: string;

  beforeAll(async () => {
    pdf = await renderer.renderizar(datosBase());
    ({ texto } = await leer(pdf));
  }, 30000);

  it('genera un PDF válido con el título, el código, el cliente y la visita del reporte', () => {
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(texto).toContain('REPORTE DE INSPECCIÓN DE ROEDORES');
    expect(texto).toContain('REPORTE-QA001-001-2026');
    expect(texto).toContain('Cliente Prueba 001 S.A.');
    expect(texto).toContain('PLANTA_001');
    expect(texto).toMatch(/Visita:\s*05\/04\/2026/);
    expect(texto).toMatch(/Período de la data:\s*15\/03\/2026 al 05\/04\/2026/);
    expect(texto).toContain('Sara Supervisora Demo');
  });

  it('muestra por separado la leyenda del ícono y la del nivel de aura', () => {
    const icono = texto.indexOf('Ícono: estado de la última inspección');
    const aura = texto.indexOf('Aura: tendencia de las últimas 4 inspecciones');
    expect(icono).toBeGreaterThan(-1);
    expect(aura).toBeGreaterThan(icono);
    const leyendaIcono = texto.slice(icono, aura);
    expect(leyendaIcono).toContain('Verde: sin consumo');
    expect(leyendaIcono).toContain('Rojo: con consumo');
    expect(leyendaIcono).toContain('Círculo: cebo raticida');
    expect(leyendaIcono).toContain('Cuadrado: trampa mecánica');
    const leyendaAura = texto.slice(aura, aura + 400);
    for (const nivel of ['Sin aura', 'Verde', 'Amarillo', 'Naranja', 'Rojo']) expect(leyendaAura).toContain(nivel);
  });

  it('la tabla resumen cuenta estaciones, consumo y estaciones por nivel de aura, igual que el resumen del mapa', () => {
    const datos = datosBase().reporteRoedores!;
    const { resumen } = datos.planos[0];
    const aura = (k: string) => resumen.aura[k] ?? 0;
    const fila = [
      'Planta baja',
      resumen.estaciones,
      resumen.icono.VERDE ?? 0,
      resumen.icono.ROJO ?? 0,
      aura('SIN_COLOR'),
      aura('VERDE'),
      aura('AMARILLO'),
      aura('NARANJA'),
      aura('ROJO'),
    ].join(' ');
    expect(texto).toContain('Resumen');
    expect(texto).toContain(fila);
    expect(resumen).toMatchObject({ estaciones: 4, icono: { VERDE: 2, ROJO: 2 } });
    expect(texto).toContain('Planos sin estaciones registradas en esta visita: Almacén');
  });

  it('el aura de cada estación es la del cálculo del mapa web para esa visita, y se dibuja con su color', async () => {
    const esperado = estadoDelMapa(VISITAS, ULTIMA).sort((a, b) => a.estacion.numero - b.estacion.numero);
    expect(esperado.map((e) => e.estacion.colorAura)).toEqual(['ROJO', 'VERDE', 'SIN_COLOR', 'AMARILLO']);
    for (const e of esperado) {
      const tipo = e.estacion.tipoEstacion === 'CEBO_RATICIDA' ? 'Cebo raticida' : 'Trampa mecánica';
      const icono = e.estacion.colorIcono === 'ROJO' ? 'Con consumo' : 'Sin consumo';
      expect(texto).toMatch(new RegExp(`E-${e.estacion.numero} ${escapar(tipo)} ${icono} ${AURA_TEXTO[e.estacion.colorAura]}`));
    }

    const colores = await coloresDeRelleno(pdf);
    for (const e of esperado) {
      if (e.estacion.colorAura !== 'SIN_COLOR') expect(colores).toContain(COLORES_AURA[e.estacion.colorAura]);
    }
    expect(colores).toContain(COLORES_ICONO.ROJO);
  });

  it('el aura usa los mismos colores que el mapa web (tema claro)', () => {
    expect(COLORES_AURA).toEqual({ VERDE: '#056138', AMARILLO: '#93701c', NARANJA: '#b3501e', ROJO: '#9c2c21' });
    expect(COLORES_ICONO).toEqual({ VERDE: '#056138', ROJO: '#9c2c21' });
  });

  it('el historial de consumo trae las últimas 4 inspecciones de cada estación con cebo, cantidad, consumo, estado físico y observaciones', () => {
    const historial = texto.slice(texto.indexOf('Historial de consumo'));
    expect(historial).toMatch(/E-1 15\/03\/2026 Bloque parafinado 20 g Sí \(50%\) 10 g — Excretas frescas junto a E1/);
    expect(historial).toMatch(/E-1 05\/04\/2026 Bloque parafinado 20 g Sí \(50%\) 10 g/);
    // E1 tuvo 5 inspecciones: la primera (08/03) queda fuera.
    expect(historial).not.toMatch(/E-1 08\/03\/2026/);
    expect(historial).toMatch(/E-3 05\/04\/2026 Bloque parafinado 20 g No 0 g Buenas condiciones/);
    expect((historial.match(/E-4 \d{2}\/\d{2}\/\d{4}/g) ?? []).length).toBe(2);
  });

  it('una estación recién instalada no tiene inspecciones que mostrar', async () => {
    const recien = reporteRoedores({
      proyectoId: 'proy-1',
      visita: { id: 'v1', fecha: VISITAS[0].fecha },
      planos: [{ plano: PLANO, historial: VISITAS.slice(0, 1) }],
    })!;
    const { texto: t } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: recien })));
    expect(t).toMatch(/E-1 Sin inspecciones: instalada en la visita/);
  });

  it('sin datos de reporte de roedores no renderiza (no es un reporte de roedores)', async () => {
    await expect(renderer.renderizar(datosBase({ reporteRoedores: null }))).rejects.toThrow(/no tiene datos de reporte de roedores/);
  });

  describe('plano con imagen de fondo (GAF-101)', () => {
    it('dibuja la imagen congelada como fondo, ajustada al área del mapa sin deformarla, con el aura y las leyendas', async () => {
      const pdfConImagen = await renderer.renderizar(datosBase({ reporteRoedores: reporteConImagen(), imagenesPlanos: { 'plano-1': png(40, 20) } }));
      const imagenes = await imagenesDibujadas(pdfConImagen);
      expect(imagenes).toHaveLength(1);
      expect(imagenes[0].ancho / imagenes[0].alto).toBeCloseTo(2, 3);

      const { texto: t } = await leer(pdfConImagen);
      expect(t).toContain('Ícono: estado de la última inspección');
      expect(t).toContain('Aura: tendencia de las últimas 4 inspecciones');
      expect(t).toMatch(/E-1 Cebo raticida Con consumo Rojo/);
      expect(t).toContain('Historial de consumo');
      expect(t).not.toContain('Imagen del plano no disponible');

      const colores = await coloresDeRelleno(pdfConImagen);
      expect(colores).toContain(COLORES_AURA.ROJO);
      expect(colores).toContain(COLORES_ICONO.ROJO);
    });

    it('lista bajo el plano las estaciones que no tienen posición sobre la imagen', async () => {
      const pdfConImagen = await renderer.renderizar(datosBase({ reporteRoedores: reporteConImagen(), imagenesPlanos: { 'plano-1': png(40, 20) } }));
      const { texto: t } = await leer(pdfConImagen);
      expect(t).toContain('Estaciones sin ubicar en la imagen: E-3, E-4');
    });

    it('sin los bytes de la imagen, dibuja la cuadrícula y lo indica con una nota', async () => {
      const sinBytes = await renderer.renderizar(datosBase({ reporteRoedores: reporteConImagen(), imagenesPlanos: {} }));
      expect(await imagenesDibujadas(sinBytes)).toHaveLength(0);
      const { texto: t } = await leer(sinBytes);
      expect(t).toContain('Imagen del plano no disponible');
      expect(t).not.toContain('sin ubicar en la imagen');
      expect(t).toContain('Ícono: estado de la última inspección');
    });

    it('con bytes que no se pueden abrir como imagen, también vuelve a la cuadrícula con la nota', async () => {
      const rota = Buffer.concat([png(4, 4).subarray(0, 8), Buffer.from('basura')]);
      const conRota = await renderer.renderizar(datosBase({ reporteRoedores: reporteConImagen(), imagenesPlanos: { 'plano-1': rota } }));
      expect(await imagenesDibujadas(conRota)).toHaveLength(0);
      expect((await leer(conRota)).texto).toContain('Imagen del plano no disponible');
    });

    it('un reporte congelado antes de GAF-101 (sin imagen en sus planos) sigue dibujándose sobre la cuadrícula, sin nota', async () => {
      const antiguo = reporte();
      for (const p of antiguo.planos) delete (p as { imagen?: unknown }).imagen;
      const pdfAntiguo = await renderer.renderizar(datosBase({ reporteRoedores: antiguo }));
      expect(await imagenesDibujadas(pdfAntiguo)).toHaveLength(0);
      const { texto: t } = await leer(pdfAntiguo);
      expect(t).toContain('Planta baja');
      expect(t).not.toContain('Imagen del plano no disponible');
    });
  });
});

describe('PdfkitReporteRoedoresRenderer: logo de GAFER en el encabezado', () => {
  /** El encabezado de la primera hoja, sobre el título del reporte. */
  const enEncabezado = (img: ImagenEnHoja) => img.y >= 30 && img.y + img.alto <= 90;

  it('dibuja el logo empaquetado a la izquierda del encabezado de la primera hoja', async () => {
    const pdf = await new PdfkitReporteRoedoresRenderer().renderizar(datosBase());
    const logos = (await imagenesPorHoja(pdf))[0].filter(enEncabezado);
    expect(logos).toHaveLength(1);
    expect(logos[0].x).toBeCloseTo(40, 0);
    expect(logos[0].alto).toBeGreaterThanOrEqual(34);
    expect(logos[0].ancho / logos[0].alto).toBeCloseTo(480 / 282, 1);
    const { texto: t } = await leer(pdf);
    expect(t).toContain('GAFER DEMO S.A.C.');
    expect(t).toContain('REPORTE DE INSPECCIÓN DE ROEDORES');
  });

  it('prefiere el logo configurado en la empresa; uno ilegible cae al empaquetado', async () => {
    const renderer = new PdfkitReporteRoedoresRenderer();
    const propio = (await imagenesPorHoja(await renderer.renderizar(datosBase({ empresa: { ...datosBase().empresa, logo: png(30, 30) } }))))[0].filter(enEncabezado);
    expect(propio).toHaveLength(1);
    expect(propio[0].ancho / propio[0].alto).toBeCloseTo(1, 1);
    const roto = (await imagenesPorHoja(await renderer.renderizar(datosBase({ empresa: { ...datosBase().empresa, logo: Buffer.from('xx') } }))))[0].filter(enEncabezado);
    expect(roto).toHaveLength(1);
  });

  it('sin archivo de logo el encabezado queda solo con texto, sin fallar', async () => {
    const pdf = await new PdfkitReporteRoedoresRenderer(cargarLogoGafer('/no/existe/logo-gafer.png')).renderizar(datosBase());
    expect((await imagenesPorHoja(pdf))[0].filter(enEncabezado)).toHaveLength(0);
    expect((await leer(pdf)).texto).toContain('GAFER DEMO S.A.C.');
  });

  // Muestra para revisión visual: `ROEDORES_MUESTRA_DIR=/ruta pnpm --filter @gafer/worker test -- reporte-roedores`.
  const destino = process.env.ROEDORES_MUESTRA_DIR;
  (destino ? it : it.skip)('guarda un reporte de roedores de muestra', async () => {
    mkdirSync(destino as string, { recursive: true });
    writeFileSync(join(destino as string, 'reporte-roedores-muestra.pdf'), await new PdfkitReporteRoedoresRenderer().renderizar(datosBase()));
  });
});

describe('PdfkitReporteRoedoresRenderer · leyenda de GAFER (GAF-102)', () => {
  const renderer = new PdfkitReporteRoedoresRenderer(null);
  const TIPOS: Record<number, EventoEstacion['tipoDispositivo']> = { 1: 'CEBO_RATICIDA', 2: 'TRAMPA_GOMA', 3: 'TRAMPA_GOLPE', 4: 'TRAMPA_CAPTURA' };

  /** Las mismas visitas con su tipo de dispositivo; en la última, E2 está en mal estado y E3 no tuvo acceso. */
  const visitasGafer = (): VisitaMapa[] =>
    VISITAS.map((v, i) => ({
      ...v,
      eventos: v.eventos.map((e) => {
        const tipoDispositivo = TIPOS[e.numero];
        const tipoEstacion = tipoDispositivo === 'CEBO_RATICIDA' ? ('CEBO_RATICIDA' as const) : ('TRAMPA_MECANICA' as const);
        if (i !== ULTIMA || !e.inspeccion) return { ...e, tipoDispositivo, tipoEstacion };
        const extra =
          e.numero === 2
            ? { estadoFisico: 'MALAS_CONDICIONES' as const, causaEstadoFisico: 'Agua', observaciones: 'Cebo con hongos' }
            : e.numero === 3
              ? { estadoEstacion: 'SIN_ACCESO' as const, observaciones: 'Candado' }
              : {};
        return { ...e, tipoDispositivo, tipoEstacion, inspeccion: { ...e.inspeccion, ...extra } };
      }),
    }));

  function reporteGafer(aura: boolean, visitas = visitasGafer()): ReporteRoedores {
    const datos = reporteRoedores({
      proyectoId: 'proy-1',
      visita: { id: visitas[ULTIMA].id, fecha: visitas[ULTIMA].fecha },
      planos: [{ plano: PLANO, historial: visitas }],
    })!;
    return { ...datos, presentacion: { marcador: 'TIPO_Y_ESTADO', aura } };
  }

  const leyendaDe = (t: string) => t.slice(t.indexOf('Tipo de dispositivo'), t.indexOf('Estaciones', t.indexOf('Tipo de dispositivo')));

  it('el historial de la estación en malas condiciones indica la causa registrada (§5.1)', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(false) })));
    expect(texto.replace(/\s+/g, ' ')).toContain('Malas condiciones (Agua)');
  });

  it('la leyenda muestra los 4 tipos y los 4 estados por separado, y el aura cuando se congeló con ella', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(true) })));
    const leyenda = leyendaDe(texto);
    for (const tipo of ['Cebo raticida', 'Trampa de goma', 'Trampa de golpe', 'Trampa de captura']) expect(leyenda).toContain(tipo);
    expect(leyenda).toContain('Estado en la visita');
    for (const estado of ['Sin actividad', 'Con actividad', 'Sin inspección', 'Cambio de cebo por mal estado']) expect(leyenda).toContain(estado);
    expect(texto).toContain('Aura: tendencia de consumo');
    // La leyenda anterior (forma y borde) ya no aparece, ni la trampa sin especificar si ninguna estación la tiene.
    expect(texto).not.toContain('Círculo: cebo raticida');
    expect(texto).not.toContain('Trampa sin especificar');
  });

  it('cada estación lleva su tipo, su estado y su aura; el resumen cuenta por estado', async () => {
    const reporteConAura = reporteGafer(true);
    const { texto } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: reporteConAura })));
    expect(texto).toMatch(/E-1 Cebo raticida Con actividad Rojo/);
    expect(texto).toMatch(/E-2 Trampa de goma Cambio de cebo por mal estado Verde/);
    expect(texto).toMatch(/E-3 Trampa de golpe Sin inspección Sin aura/);
    expect(texto).toMatch(/E-4 Trampa de captura Con actividad Amarillo/);
    const { porEstado } = reporteConAura.planos[0].resumen;
    expect(porEstado).toEqual({ SIN_ACTIVIDAD: 0, CON_ACTIVIDAD: 2, SIN_INSPECCION: 1, CAMBIO_CEBO: 1 });
    expect(texto).toContain('Planta baja 4 0 2 1 1');
    // El aura va en su propia tabla: sin aura, verde, amarilla, naranja y roja.
    expect(texto).toContain('Planta baja 1 1 1 0 1');
  });

  it('dibuja los triángulos y los círculos con los colores de la leyenda de GAFER', async () => {
    const colores = await coloresDeRelleno(await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(true) })));
    for (const tipo of ['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA'] as const) expect(colores).toContain(LEYENDA_TIPO_DISPOSITIVO[tipo].color);
    for (const estado of ['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION', 'CAMBIO_CEBO'] as const) expect(colores).toContain(LEYENDA_ESTADO_VISITA[estado].color);
    expect(colores).toContain(COLORES_AURA.ROJO);
  });

  it('sin aura no dibuja halos, ni su leyenda, ni sus columnas', async () => {
    const pdfSinAura = await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(false) }));
    const { texto } = await leer(pdfSinAura);
    expect(texto).not.toContain('Aura: tendencia');
    expect(texto).not.toContain('Aura roja');
    expect(texto).toMatch(/E-1 Cebo raticida Con actividad (?!Rojo)/);
    expect(texto).toMatch(/E-4 Trampa de captura Con actividad (?!Amarillo)/);
    // Las estaciones con aura roja y amarilla no irradian (el verde es también el relleno del terreno).
    const colores = await coloresDeRelleno(pdfSinAura);
    for (const color of [COLORES_AURA.ROJO, COLORES_AURA.AMARILLO]) expect(colores).not.toContain(color);
  });

  it('una estación anterior a GAF-102 sin tipo elegido figura como trampa sin especificar, también en la leyenda', async () => {
    const visitas = visitasGafer().map((v) => ({
      ...v,
      eventos: v.eventos.map((e) => (e.numero === 3 ? { ...e, tipoDispositivo: 'TRAMPA_SIN_ESPECIFICAR' as const } : e)),
    }));
    const { texto } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(true, visitas) })));
    expect(leyendaDe(texto)).toContain('Trampa sin especificar');
    expect(texto).toMatch(/E-3 Trampa sin especificar Sin inspección/);
  });

  it('una trampa sin cebo muestra guiones en cebo y cantidad, y su captura como consumo', async () => {
    const visitas = visitasGafer().map((v, i) => ({
      ...v,
      eventos: v.eventos.map((e) =>
        i === ULTIMA && e.numero === 4 && e.inspeccion
          ? { ...e, inspeccion: { fecha: e.inspeccion.fecha, huboConsumo: true, estadoFisico: 'BUENAS_CONDICIONES' as const } }
          : e,
      ),
    }));
    const { texto } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(true, visitas) })));
    const historial = texto.slice(texto.indexOf('Historial de consumo'));
    expect(historial).toMatch(/E-4 \d{2}\/\d{2}\/\d{4} — — Sí — Buenas condiciones/);
    expect(historial).not.toContain('undefined');
  });

  it('sobre la imagen del plano también dibuja la leyenda de GAFER', async () => {
    const base = reporteGafer(true);
    const conImagen = { ...base, planos: [{ ...base.planos[0], imagen: reporteConImagen().planos[0].imagen }] };
    const pdfImagen = await renderer.renderizar(datosBase({ reporteRoedores: conImagen, imagenesPlanos: { 'plano-1': png(40, 20) } }));
    expect(await imagenesDibujadas(pdfImagen)).toHaveLength(1);
    const colores = await coloresDeRelleno(pdfImagen);
    expect(colores).toContain(LEYENDA_TIPO_DISPOSITIVO.TRAMPA_GOMA.color);
    expect(colores).toContain(LEYENDA_ESTADO_VISITA.CAMBIO_CEBO.color);
  });
});
