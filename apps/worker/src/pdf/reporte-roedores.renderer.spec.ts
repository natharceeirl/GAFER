// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
import { estadoDelMapa, reporteRoedores, type DatosInformePdf, type EventoEstacion, type VisitaMapa } from '@gafer/api';
import type { InspeccionRegistrada, ReporteRoedores } from '@gafer/contracts';
import { COLORES_AURA, COLORES_ICONO, PdfkitReporteRoedoresRenderer } from './reporte-roedores.renderer';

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
    director: { nombre: 'Ing. Carlos Medina Ruiz', cip: '84512', firma: null },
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

const AURA_TEXTO: Record<string, string> = { SIN_COLOR: 'Sin aura', VERDE: 'Verde', AMARILLO: 'Amarillo', NARANJA: 'Naranja', ROJO: 'Rojo' };
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('PdfkitReporteRoedoresRenderer (GAF-63)', () => {
  const renderer = new PdfkitReporteRoedoresRenderer();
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
});
