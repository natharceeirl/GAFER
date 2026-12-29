// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { deflateSync } from 'zlib';
import { estadoDelMapa, reporteRoedores, type DatosInformePdf, type EventoEstacion, type VisitaMapa } from '@gafer/api';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO, type InspeccionRegistrada, type ReporteRoedores } from '@gafer/contracts';
import { COLORES_AURA, COLORES_ICONO, MARCA_MAPA_DE_CALOR, MAX_FOTOS_REPORTE, PdfkitReporteRoedoresRenderer, formatoDeHojaDelPlano } from './reporte-roedores.renderer';
import { cargarLogoGafer } from './logo-gafer';
import { capasDeCalorPorHoja, imagenesPorHoja, type ImagenEnHoja } from '../testing/imagenes-pdf';
import { NOTA_VISTA_PREVIA, RendererBorrador } from './marca-borrador';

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
    // La capa del mapa de calor va en su contenido marcado: no es una imagen del plano.
    let enCalor = 0;
    fnArray.forEach((fn: number, i: number) => {
      if (fn === pdfjs.OPS.beginMarkedContent && [argsArray[i]?.[0], argsArray[i]?.[0]?.name].includes(MARCA_MAPA_DE_CALOR)) enCalor++;
      else if (fn === pdfjs.OPS.endMarkedContent && enCalor > 0) enCalor--;
      if (fn === pdfjs.OPS.transform) ultima = argsArray[i];
      if (fn === pdfjs.OPS.paintImageXObject && enCalor === 0) imagenes.push({ ancho: Math.abs(ultima[0]), alto: Math.abs(ultima[3]) });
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
    const tabla = texto.slice(texto.indexOf('6. Tabla resumen por estación'));
    for (const e of esperado) {
      const tipo = e.estacion.tipoEstacion === 'CEBO_RATICIDA' ? 'Cebo raticida' : 'Trampa mecánica';
      const icono = e.estacion.colorIcono === 'ROJO' ? 'Con consumo' : 'Sin consumo';
      expect(tabla).toMatch(new RegExp(`E-${e.estacion.numero} ${escapar(tipo)} .*?${icono} ${AURA_TEXTO[e.estacion.colorAura]} (Sube|Baja|Igual)`));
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
    const historial = texto.slice(texto.indexOf('Historial de consumo ('), texto.indexOf('6. Tabla resumen'));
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
      // El mapa del plano y el plano actual del mapa comparativo (§10.2); la visita anterior no tenía imagen.
      expect(imagenes).toHaveLength(2);
      for (const imagen of imagenes) expect(imagen.ancho / imagen.alto).toBeCloseTo(2, 3);

      const { texto: t } = await leer(pdfConImagen);
      expect(t).toContain('Ícono: estado de la última inspección');
      expect(t).toContain('Aura: tendencia de las últimas 4 inspecciones');
      expect(t).toMatch(/E-1 Cebo raticida Bloque parafinado 20 g 50% Con consumo Rojo/);
      expect(t).toContain('Historial de consumo');
      expect(t).not.toContain('Imagen del plano no disponible');

      const colores = await coloresDeRelleno(pdfConImagen);
      expect(colores).toContain(COLORES_AURA.ROJO);
      expect(colores).toContain(COLORES_ICONO.ROJO);

      // El mapa de calor va sobre la imagen, del mismo tamaño que ella.
      const fondos = (await imagenesPorHoja(pdfConImagen)).flat().filter((i) => i.ancho > 100);
      const capas = (await capasDeCalorPorHoja(pdfConImagen)).flat();
      expect(fondos).toHaveLength(2);
      for (const fondo of fondos) {
        const capa = capas.find((c) => Math.abs(c.x - fondo.x) < 0.5 && Math.abs(c.y - fondo.y) < 0.5);
        expect(capa?.ancho).toBeCloseTo(fondo.ancho, 1);
        expect(capa?.alto).toBeCloseTo(fondo.alto, 1);
      }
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
    writeFileSync(join(destino as string, 'reporte-roedores-muestra.pdf'), await new PdfkitReporteRoedoresRenderer().renderizar(datosCompletos()));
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
    expect(texto).toMatch(/E-1 Cebo raticida Bloque parafinado 20 g 50% Con actividad Rojo Igual/);
    expect(texto).toMatch(/E-2 Trampa de goma Bloque parafinado 20 g 0% Cambio de cebo por mal estado Verde Baja/);
    expect(texto).toMatch(/E-3 Trampa de golpe Bloque parafinado 20 g — Sin inspección Sin aura Igual/);
    expect(texto).toMatch(/E-4 Trampa de captura Bloque parafinado 20 g 50% Con actividad Amarillo Sube/);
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

  it('sin aura no dibuja el mapa de calor, ni su leyenda, ni sus columnas', async () => {
    const pdfSinAura = await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(false) }));
    const { texto } = await leer(pdfSinAura);
    expect(texto).not.toContain('Aura: tendencia');
    expect(texto).not.toContain('Aura roja');
    expect(texto).toMatch(/E-1 Cebo raticida Bloque parafinado 20 g 50% Con actividad (?!Rojo)/);
    expect(texto).toMatch(/E-4 Trampa de captura Bloque parafinado 20 g 50% Con actividad (?!Amarillo)/);
    expect(texto).not.toContain('Por color del aura');
    // Las estaciones con aura roja y amarilla no irradian (el verde es también el relleno del terreno).
    const colores = await coloresDeRelleno(pdfSinAura);
    for (const color of [COLORES_AURA.ROJO, COLORES_AURA.AMARILLO]) expect(colores).not.toContain(color);
    expect((await capasDeCalorPorHoja(pdfSinAura)).flat()).toHaveLength(0);
  });

  it('con aura, el mapa de calor cubre el marco del plano en su hoja y en el comparativo, debajo de las estaciones', async () => {
    const pdf = await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(true) }));
    const hojas = await capasDeCalorPorHoja(pdf);
    const { texto } = await leer(pdf);
    expect(texto).toContain('Mapa murino comparativo');
    // La hoja del plano (Planta baja; el Almacén no tiene estaciones con aura) y los dos mapas del comparativo.
    const conCalor = hojas.flatMap((capas, i) => capas.map((c) => ({ hoja: i, ...c })));
    expect(conCalor.length).toBeGreaterThanOrEqual(2);
    const delPlano = conCalor[0];
    // Cubre el marco del mapa (ancho útil de la hoja), no un halo alrededor de cada estación.
    expect(delPlano.ancho).toBeGreaterThan(400);
    expect(delPlano.alto).toBeGreaterThan(200);
    // Los números de las estaciones se escriben después (encima) de la capa en la misma hoja.
    const documento = await abrir(pdf);
    const { fnArray } = await (await documento.getPage(delPlano.hoja + 1)).getOperatorList();
    const indiceCalor = fnArray.indexOf(pdfjs.OPS.paintImageXObject);
    const ultimoTexto = fnArray.lastIndexOf(pdfjs.OPS.showText);
    expect(indiceCalor).toBeGreaterThan(-1);
    expect(ultimoTexto).toBeGreaterThan(indiceCalor);
  });

  it('una estación anterior a GAF-102 sin tipo elegido figura como trampa sin especificar, también en la leyenda', async () => {
    const visitas = visitasGafer().map((v) => ({
      ...v,
      eventos: v.eventos.map((e) => (e.numero === 3 ? { ...e, tipoDispositivo: 'TRAMPA_SIN_ESPECIFICAR' as const } : e)),
    }));
    const { texto } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: reporteGafer(true, visitas) })));
    expect(leyendaDe(texto)).toContain('Trampa sin especificar');
    expect(texto).toMatch(/E-3 Trampa sin especificar Bloque parafinado 20 g — Sin inspección/);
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
    const historial = texto.slice(texto.indexOf('Historial de consumo ('));
    expect(historial).toMatch(/E-4 \d{2}\/\d{2}\/\d{4} — — Sí — Buenas condiciones/);
    expect(historial).not.toContain('undefined');
  });

  it('sobre la imagen del plano también dibuja la leyenda de GAFER', async () => {
    const base = reporteGafer(true);
    const conImagen = { ...base, planos: [{ ...base.planos[0], imagen: reporteConImagen().planos[0].imagen }] };
    const pdfImagen = await renderer.renderizar(datosBase({ reporteRoedores: conImagen, imagenesPlanos: { 'plano-1': png(40, 20) } }));
    expect(await imagenesDibujadas(pdfImagen)).toHaveLength(2);
    const colores = await coloresDeRelleno(pdfImagen);
    expect(colores).toContain(LEYENDA_TIPO_DISPOSITIVO.TRAMPA_GOMA.color);
    expect(colores).toContain(LEYENDA_ESTADO_VISITA.CAMBIO_CEBO.color);
  });
});

/** El reporte con la leyenda de GAFER y el aura, y el cumplimiento del contrato que agrega la API al crearlo. */
function reporteCompleto(): ReporteRoedores {
  const base = reporte();
  return {
    ...base,
    presentacion: { marcador: 'TIPO_Y_ESTADO', aura: true },
    estadisticas: {
      ...base.estadisticas!,
      cumplimiento: { realizadas: 6, programadas: 12, porcentaje: 50, desde: '2026-03-01', hasta: '2026-12-31' },
    },
  };
}

/** Todo lo que el PDF toma además de la inspección de la visita: técnicos, condiciones, observaciones, fotos y firmas. */
function datosCompletos(extra: Partial<DatosInformePdf> = {}): DatosInformePdf {
  return datosBase({
    personal: [
      { nombre: 'Técnico Demo Uno', cargo: 'TECNICO_OPERADOR' },
      { nombre: 'Supervisora Demo', cargo: 'SUPERVISOR' },
    ],
    inspeccion: { codigo: 'INS-QA-1', fechaEjecucion: '2026-04-05', horaInicio: '10:30:00', horaFin: '10:50:00' },
    registro: {
      origen: 'CAMPO',
      metodos: [],
      condiciones: { temperatura: '24 °C', humedad: '60 %', viento: null },
      diagnostico: { estadoGeneral: null, nivelInfestacion: null, hallazgos: [], detalle: null },
      acciones: [],
      areaTratadaM2: null,
      controlRoedores: null,
      conformidad: { nombre: null, cargo: null, responsableNoDisponible: false, motivo: null },
      certificado: { numero: null, vencimiento: null },
    },
    observaciones: {
      observaciones: ['Excretas frescas junto al almacén'],
      recomendaciones: ['Sellar la puerta del almacén', 'Retirar cartones acumulados'],
    },
    fotos: Array.from({ length: 13 }, (_, i) => ({ imagen: png(40, 30), fecha: '2026-04-05', hora: `10:${String(30 + i)}` })),
    firmasInternas: { tecnico: { firma: png(60, 20), nombre: 'Técnico Demo Uno', cargo: 'Técnico' }, supervisor: null },
    director: { nombre: 'Ing. Director Demo', cip: '84512', firma: png(60, 20) },
    accionesPendientes: [{ recomendacion: 'Sellar la puerta del almacén', desde: '2026-03-15', visitas: 3 }],
    reporteRoedores: reporteCompleto(),
    ...extra,
  });
}

/** Ancho y alto de cada hoja del PDF. */
async function hojas(buffer: Buffer): Promise<Array<{ ancho: number; alto: number }>> {
  const documento = await abrir(buffer);
  const medidas: Array<{ ancho: number; alto: number }> = [];
  for (let n = 1; n <= documento.numPages; n++) {
    const [x0, y0, x1, y1] = (await documento.getPage(n)).view as number[];
    medidas.push({ ancho: x1 - x0, alto: y1 - y0 });
  }
  return medidas;
}

describe('PdfkitReporteRoedoresRenderer · secciones de la spec §6.2 y estadísticas §10.2', () => {
  const renderer = new PdfkitReporteRoedoresRenderer(null);
  let pdf: Buffer;
  let texto: string;
  let paginas: number;

  beforeAll(async () => {
    pdf = await renderer.renderizar(datosCompletos());
    ({ texto, paginas } = await leer(pdf));
  }, 30000);

  const seccion = (desde: string, hasta: string) => texto.slice(texto.indexOf(desde), texto.indexOf(hasta, texto.indexOf(desde)));

  it('lleva las secciones de la spec en orden, con numeración de páginas', () => {
    const titulos = [
      '1. Datos de la inspección',
      '2. Mapa Murino Dinámico',
      '3. Insumos utilizados',
      '4. Personal',
      '5. Historial de consumos',
      '6. Tabla resumen por estación',
      '7. Estadísticas de la inspección',
      '8. Observaciones y recomendaciones',
      '9. Fotografías',
      'Cierre',
    ];
    const posiciones = titulos.map((t) => texto.indexOf(t));
    for (const p of posiciones) expect(p).toBeGreaterThan(-1);
    expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
    expect(texto).toContain(`página ${paginas} de ${paginas}`);
  });

  it('1. datos de la inspección: técnicos, fecha, hora, visita acumulada, período, condiciones y la situación actual', () => {
    const datos = seccion('1. Datos de la inspección', 'Resumen');
    expect(datos).toContain('Técnico(s) Técnico Demo Uno, Supervisora Demo');
    expect(datos).toContain('Fecha de la visita 05/04/2026');
    expect(datos).toContain('Hora 10:30 a 10:50');
    expect(datos).toContain('N° de visita acumulada 6 de 12 programadas');
    expect(datos).toContain('Programa del 01/03/2026 al 31/12/2026');
    expect(datos).toContain('Temperatura: 24 °C · Humedad: 60 %');
    expect(datos).toContain('Se ejecutó el monitoreo de las 4 estaciones de control.');
    expect(datos).toContain('Se evidencia consumo en 2 estaciones de control.');
    expect(datos).toContain('Se repusieron 20 g de cebo en total.');
  });

  it('2. la hoja del mapa va en A4 horizontal (plano más ancho que alto); el resto, en A4 vertical', async () => {
    const medidas = await hojas(pdf);
    expect(medidas[0]).toEqual({ ancho: expect.closeTo(595.28, 1), alto: expect.closeTo(841.89, 1) });
    expect(medidas[1]).toEqual({ ancho: expect.closeTo(841.89, 1), alto: expect.closeTo(595.28, 1) });
    for (const hoja of medidas.slice(2)) expect(hoja.alto).toBeGreaterThan(hoja.ancho);
  });

  it('el cebo se imprime con su nombre, nunca con el código interno', async () => {
    const conCodigo = JSON.parse(JSON.stringify(datosCompletos()).replaceAll('Bloque parafinado', 'BLOQUE_10G')) as DatosInformePdf;
    const { texto: t } = await leer(await renderer.renderizar(conCodigo));
    expect(t).toContain('Bloque de 10 g L-77');
    expect(t).not.toContain('BLOQUE_10G');
  });

  it('3. insumos: el cebo por lote con su vencimiento y la cantidad total repuesta en la visita', () => {
    expect(seccion('3. Insumos utilizados', '4. Personal')).toContain('Bloque parafinado L-77 01/01/2027 4 20 g');
  });

  it('4. personal: nombre y cargo de quienes realizaron la inspección', () => {
    const personal = seccion('4. Personal', '5. Historial');
    expect(personal).toContain('1 Técnico Demo Uno Técnico Operador');
    expect(personal).toContain('2 Supervisora Demo Supervisor de Operaciones');
  });

  it('5. tabla de calor: estaciones en filas y las últimas 6 visitas en columnas, con el consumo en cada una', async () => {
    const calor = seccion('5. Historial de consumos', 'Historial de consumo (');
    expect(calor).toContain('Estación 01/03/2026 08/03/2026 15/03/2026 22/03/2026 29/03/2026 05/04/2026');
    expect(calor).toContain('E-1 Instalada 50% 50% 50% 50% 50%');
    expect(calor).toMatch(/E-4 Instalada 50% 50%/);
    expect(calor).toContain('Sin consumo 25% 50% 75% 100% Sin inspección Instalada');
    expect(await coloresDeRelleno(pdf)).toContain('#f6c48a');
  });

  it('7. estadísticas: evolución, mapa comparativo, consumo por zona, estado actual, cumplimiento y acciones pendientes', () => {
    const e = seccion('7. Estadísticas de la inspección', '8. Observaciones');
    expect(e).toContain('Evolución de actividad por visita');
    expect(e).toContain('Mapa murino comparativo');
    expect(e).toContain('Visita anterior: 29/03/2026');
    expect(e).toContain('Visita actual: 05/04/2026');
    expect(e).toContain('Porcentaje de consumo por estación');
    expect(e).toContain('Estación #1: 50% del total (consumo registrado: 50%)');
    expect(e).toContain('Estación #4: 50% del total (consumo registrado: 50%)');
    expect(e).not.toContain('según la zona (plano)');
    expect(e).toContain('Estado actual de todas las estaciones');
    expect(e).toContain('Con actividad (consumo hoy) 2');
    expect(e).toContain('Aura roja 1');
    expect(e).toContain('6 de 12 visitas programadas realizadas (50%)');
    expect(e).toContain('Acciones correctivas pendientes del cliente');
    expect(e).toContain('Sellar la puerta del almacén (recomendada desde el 15/03/2026; 3 visitas)');
  });

  it('8. observaciones y recomendaciones de la visita', () => {
    const o = seccion('8. Observaciones y recomendaciones', '9. Fotografías');
    expect(o).toContain('Excretas frescas junto al almacén');
    expect(o).toContain('Retirar cartones acumulados');
  });

  it('9. a lo sumo 12 fotos, y el cierre con la firma del técnico responsable y la del Director Técnico', async () => {
    expect(MAX_FOTOS_REPORTE).toBe(12);
    expect(texto).toContain('Foto 12');
    expect(texto).not.toContain('Foto 13');
    // 12 fotos y 2 firmas (sin logo en estas pruebas).
    expect(await imagenesDibujadas(pdf)).toHaveLength(14);
    const cierre = texto.slice(texto.lastIndexOf('Cierre'));
    expect(cierre).toContain('Técnico responsable');
    expect(cierre).toContain('Técnico Demo Uno');
    expect(cierre).toContain('Director Técnico');
    expect(cierre).toContain('Ing. Director Demo CIP 84512');
  });

  it('sin inspección en la visita lo dice en cada sección y deja sin firma al técnico, sin inventar datos', async () => {
    const { texto: t } = await leer(await renderer.renderizar(datosBase()));
    expect(t).toContain('Técnico(s) —');
    expect(t).toContain('La visita no tiene una inspección con personal registrado.');
    expect(t).toContain('No se registraron observaciones ni recomendaciones en la visita.');
    expect(t).toContain('La visita no tiene fotografías registradas.');
    expect(t).toContain('Sin firma del técnico registrada');
    expect(t).toContain('Firma del Director Técnico no configurada');
    expect(t).toContain('No hay recomendaciones de visitas anteriores pendientes.');
  });

  it('un reporte congelado antes de las estadísticas se sigue emitiendo e indica lo que no tiene', async () => {
    const antiguo = reporte();
    delete antiguo.estadisticas;
    for (const p of antiguo.planos) {
      delete p.anterior;
      for (const e of p.estaciones) delete e.tendencia;
    }
    const { texto: t } = await leer(await renderer.renderizar(datosBase({ reporteRoedores: antiguo })));
    expect(t).toContain('No disponible: este reporte se generó antes de incluir las estadísticas para el cliente.');
    expect(t).toMatch(/E-1 Cebo raticida Bloque parafinado 20 g 50% Con consumo Rojo —/);
    expect(t).toContain('N° de visita acumulada —');
  });

  /** Sección 7 con esas estadísticas por zona o por estación. */
  async function seccionConsumo(cambios: Partial<NonNullable<ReporteRoedores['estadisticas']>>): Promise<string> {
    const base = reporteCompleto();
    const { consumoPorEstacion: _porEstacion, ...estadisticas } = base.estadisticas!;
    const { texto: t } = await leer(await renderer.renderizar(datosCompletos({ reporteRoedores: { ...base, estadisticas: { ...estadisticas, ...cambios } } })));
    return t.slice(t.indexOf('Porcentaje de consumo por'), t.indexOf('Estado actual de todas'));
  }

  it('por estación: agrupa el resto y no inventa un porcentaje cuando no se registró', async () => {
    const t = await seccionConsumo({
      consumoPorEstacion: [
        { numero: 3, estaciones: 1, peso: 100, porcentajeConsumo: 100 },
        { numero: 5, estaciones: 1, peso: 1, porcentajeConsumo: null },
        { numero: null, estaciones: 4, peso: 99, porcentajeConsumo: null },
      ],
    });
    expect(t).toContain('Estación #3: 50% del total (consumo registrado: 100%)');
    expect(t).toContain('Estación #5: 1% del total (consumo sin porcentaje registrado)');
    expect(t).toContain('Otras estaciones: 50% del total (4 estaciones)');
  });

  it('por zona (varios planos): cuenta estaciones y su nota habla de planos', async () => {
    const t = await seccionConsumo({ porZona: [{ zona: 'Planta baja', estaciones: 4, conConsumo: 3 }, { zona: 'Almacén', estaciones: 2, conConsumo: 1 }] });
    expect(t).toContain('Porcentaje de consumo por zona del local');
    expect(t).toContain('según la zona (plano)');
    expect(t).toContain('Planta baja: 75% (3)');
  });

  it('un reporte ya congelado con porcentajes en «por zona» se emite como detalle por estación', async () => {
    const t = await seccionConsumo({
      porZona: [
        { zona: 'Estación #3', estaciones: 1, conConsumo: 75 },
        { zona: 'Estación #1', estaciones: 1, conConsumo: 1 },
        { zona: 'Otras estaciones', estaciones: 2, conConsumo: 24 },
      ],
    });
    expect(t).toContain('Porcentaje de consumo por estación');
    expect(t).toContain('Estación #3: 75% del total (consumo registrado: 75%)');
    expect(t).toContain('Estación #1: 1% del total (consumo sin porcentaje registrado)');
    expect(t).toContain('Otras estaciones: 24% del total (2 estaciones)');
    expect(t).not.toContain('según la zona (plano)');
  });

  it('sin consumo en la visita la torta no se dibuja y lo indica', async () => {
    const base = reporteCompleto();
    for (const consumoPorEstacion of [[], undefined]) {
      const sinActividad = {
        ...base,
        estadisticas: { ...base.estadisticas!, porZona: [{ zona: 'Planta baja', estaciones: 4, conConsumo: 0 }], consumoPorEstacion },
      };
      const { texto: t } = await leer(await renderer.renderizar(datosCompletos({ reporteRoedores: sinActividad })));
      expect(t).toContain('Sin actividad en la visita');
    }
  });
});

describe('formatoDeHojaDelPlano (§6.2: A4 horizontal o A3 según el tamaño del local)', () => {
  it('orienta la hoja según la proporción del plano y usa A3 para más de 50 estaciones', () => {
    expect(formatoDeHojaDelPlano(1.5, 10)).toEqual({ size: 'A4', layout: 'landscape' });
    expect(formatoDeHojaDelPlano(0.8, 10)).toEqual({ size: 'A4', layout: 'portrait' });
    expect(formatoDeHojaDelPlano(1.0, 60)).toEqual({ size: 'A3', layout: 'portrait' });
    expect(formatoDeHojaDelPlano(1.3, 100)).toEqual({ size: 'A3', layout: 'landscape' });
  });

  it('un local con más de 50 estaciones dibuja su plano en una hoja A3', async () => {
    const grande = { ...PLANO, puntos: [{ x: 0, y: 0 }, { x: 960, y: 0 }, { x: 960, y: 640 }, { x: 0, y: 640 }] };
    const eventos = Array.from({ length: 60 }, (_, i) =>
      evento(1, null, { estacionId: `g${i + 1}`, numero: i + 1, tipoEstacion: 'CEBO_RATICIDA', posicion: { x: 32 + (i % 10) * 90, y: 32 + Math.floor(i / 10) * 90 } }),
    );
    const datos = reporteRoedores({ proyectoId: 'p', visita: { id: 'g1', fecha: '2026-03-01' }, planos: [{ plano: grande, historial: [{ id: 'g1', fecha: '2026-03-01', tecnico: '', eventos }] }] })!;
    const medidas = await hojas(await new PdfkitReporteRoedoresRenderer(null).renderizar(datosBase({ reporteRoedores: datos })));
    // A3 horizontal: 1190,55 × 841,89 pt.
    expect(medidas[1]).toEqual({ ancho: expect.closeTo(1190.55, 1), alto: expect.closeTo(841.89, 1) });
    expect(medidas[2]).toEqual({ ancho: expect.closeTo(595.28, 1), alto: expect.closeTo(841.89, 1) });
  });
});

describe('Vista previa (borrador) del reporte en revisión (spec §8.3)', () => {
  /** Como lo entrega el cargador mientras está en revisión: sin número; la aprobación, la de una aprobación anterior. */
  const enRevision = () =>
    datosCompletos({
      documento: { id: 'd1', tipo: 'REPORTE', codigo: 'Sin número (se asigna al aprobar)', numeroCorrelativo: null, estado: 'ENVIADO_A_REVISION', fecha: '2026-04-06' },
    });

  it('lleva la marca BORRADOR en cada hoja, sin número y pendiente de aprobación, nunca el aprobador anterior', async () => {
    const borrador = await new RendererBorrador(new PdfkitReporteRoedoresRenderer()).renderizar(enRevision());
    const documento = await abrir(borrador);
    for (let n = 1; n <= documento.numPages; n++) {
      const texto = (await (await documento.getPage(n)).getTextContent()).items.map((i: { str: string }) => i.str).join(' ');
      expect(texto).toContain('BORRADOR');
      expect(texto).toContain(NOTA_VISTA_PREVIA);
    }
    const { texto } = await leer(borrador);
    expect(texto).toContain('REPORTE DE INSPECCIÓN DE ROEDORES');
    expect(texto).toContain('Sin número (se asigna al aprobar)');
    expect(texto).toContain('Pendiente de aprobación');
    expect(texto).not.toContain('Sara Supervisora Demo');
    expect(texto).not.toMatch(/Aprobado (por|en el sistema)/);
  }, 30000);

  // Muestra para revisión visual: `VISTA_PREVIA_MUESTRA_DIR=/ruta pnpm --filter @gafer/worker test -- reporte-roedores`.
  const destino = process.env.VISTA_PREVIA_MUESTRA_DIR;
  (destino ? it : it.skip)('guarda una vista previa (borrador) de muestra', async () => {
    mkdirSync(destino as string, { recursive: true });
    writeFileSync(join(destino as string, 'vista-previa-reporte-roedores.pdf'), await new RendererBorrador(new PdfkitReporteRoedoresRenderer()).renderizar(enRevision()));
  }, 30000);
});
