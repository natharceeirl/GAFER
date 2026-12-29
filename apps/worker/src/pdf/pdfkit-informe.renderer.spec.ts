// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { deflateSync } from 'zlib';
import type { RegistroServicioPdf } from '@gafer/api';
import { PdfkitInformeRenderer } from './pdfkit-informe.renderer';
import { cargarLogoGafer } from './logo-gafer';
import { imagenesPorHoja, type ImagenEnHoja } from '../testing/imagenes-pdf';

type DatosInformePdf = Parameters<PdfkitInformeRenderer['renderizar']>[0];

/** PNG de 1x1 píxel, armado a mano para no depender de archivos binarios en el repositorio. */
function png1x1(): Buffer {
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
  cabecera.writeUInt32BE(1, 0);
  cabecera.writeUInt32BE(1, 4);
  cabecera[8] = 8;
  cabecera[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', cabecera),
    trozo('IDAT', deflateSync(Buffer.from([0, 200, 30, 30]))),
    trozo('IEND', Buffer.alloc(0)),
  ]);
}

function datosBase(extra: Partial<DatosInformePdf> = {}): DatosInformePdf {
  return {
    documento: { id: 'd1', tipo: 'INFORME', codigo: 'INFORME-QA001-001-2026', numeroCorrelativo: 1, estado: 'APROBADO', fecha: '2026-11-24' },
    empresa: { razonSocial: null, ruc: null, direccion: null, telefono: null },
    director: { nombre: 'Ing. Director Demo', cip: '84512', firma: null },
    cliente: {
      razonSocial: 'Cliente Prueba 001 S.A.',
      ruc: '20000000001',
      direccionFiscal: 'Av. Las Palmas 123, Mollendo',
      giroNegocio: 'Generación Eléctrica',
      contactoNombre: 'Carlos Ramos',
      contactoCargo: 'Jefe de SSOMA',
      contactoTelefono: '958123456',
    },
    sede: {
      nombre: 'PLANTA_001',
      direccion: 'Carretera Costanera Km 12',
      distrito: 'Mollendo',
      provincia: 'Islay',
      departamento: 'Arequipa',
      contactoNombre: 'Mario Vargas',
      contactoCargo: 'Supervisor de Planta',
    },
    servicios: [
      {
        tipoServicio: 'DRT',
        frecuencia: 'MENSUAL',
        areaTotalM2: 5000,
        areaTratarM2: 3500,
        equipos: ['Nebulizadora ULV Vector Fog C-150 (EQ-NEB-001)'],
      },
    ],
    insumos: [
      { producto: 'Cipermetrina 25%', principioActivo: 'Cipermetrina', registroDigesa: 'RD-1425-2024/DIGESA/SA', concentracion: '25% p/v', presentacion: 'LIQUIDO' },
    ],
    personal: [{ nombre: 'Juan Perez Gomez', cargo: 'TECNICO_OPERADOR' }],
    observaciones: { observaciones: [], recomendaciones: [] },
    inspeccion: null,
    aprobacion: { usuario: 'SUP.UNO', nombre: 'Sara Supervisora Demo', cargo: 'SUPERVISOR', fecha: '2026-11-25T20:30:00.000Z' },
    firmaCliente: null,
    fotos: [],
    anexos: { conInspeccion: false, insumos: [] },
    ...extra,
  };
}

/** Texto de todas las hojas (pdf.js), para comprobar lo que realmente quedó escrito en el PDF. */
async function leer(buffer: Buffer) {
  const documento = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  let texto = '';
  for (let n = 1; n <= documento.numPages; n++) {
    const contenido = await (await documento.getPage(n)).getTextContent();
    texto += contenido.items.map((i: { str: string; hasEOL?: boolean }) => i.str + (i.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  return { texto, paginas: documento.numPages as number };
}

/** Cantidad de imágenes realmente dibujadas en el PDF (firmas y fotos). */
async function contarImagenes(buffer: Buffer): Promise<number> {
  const documento = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  let total = 0;
  for (let n = 1; n <= documento.numPages; n++) {
    const operadores = await (await documento.getPage(n)).getOperatorList();
    total += operadores.fnArray.filter((f: number) => f === pdfjs.OPS.paintImageXObject).length;
  }
  return total;
}

function registroCampo(extra: Partial<RegistroServicioPdf> = {}): RegistroServicioPdf {
  return {
    origen: 'CAMPO',
    metodos: ['Aspersión', 'Gel'],
    condiciones: { temperatura: '21', humedad: '60', viento: 'Leve' },
    diagnostico: { estadoGeneral: 'Regular', nivelInfestacion: 'Bajo', hallazgos: ['Hallazgo demo A'], detalle: 'Detalle del recorrido (demo)' },
    acciones: ['Acción correctiva demo'],
    areaTratadaM2: null,
    controlRoedores: null,
    conformidad: { nombre: 'Responsable Demo', cargo: 'Jefe de planta (demo)', responsableNoDisponible: false, motivo: null },
    certificado: { numero: null, vencimiento: null },
    ...extra,
  };
}

const normal = (t: string) => t.replace(/\s+/g, ' ');

/** Texto de cada hoja por separado, con espacios normalizados. */
async function hojas(buffer: Buffer): Promise<string[]> {
  const documento = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
  const resultado: string[] = [];
  for (let n = 1; n <= documento.numPages; n++) {
    const contenido = await (await documento.getPage(n)).getTextContent();
    resultado.push(normal(contenido.items.map((i: { str: string }) => i.str).join(' ')));
  }
  return resultado;
}

/** Texto de una sección: desde su título hasta el del siguiente. */
function seccionDe(texto: string, desde: string, hasta: string): string {
  const inicio = texto.indexOf(desde);
  const fin = texto.indexOf(hasta, inicio + desde.length);
  return texto.slice(inicio, fin < 0 ? undefined : fin);
}

const SECCIONES = [
  'Datos del cliente',
  'Datos del servicio',
  '1. Diagnóstico',
  '2. Trabajos realizados',
  '3. Productos utilizados',
  '4. Equipos y método de aplicación',
  '5. Condiciones ambientales',
  '6. Acciones correctivas',
  '7. Observaciones y recomendaciones',
  '8. Personal que intervino',
  '9. Panel fotográfico',
  '10. Conformidad y firmas',
  '11. Anexos',
];

function enOrden(texto: string): boolean {
  const posiciones = SECCIONES.map((t) => texto.indexOf(t));
  return posiciones.every((p) => p >= 0) && posiciones.every((p, i) => i === 0 || p > posiciones[i - 1]);
}

describe('PdfkitInformeRenderer (formato de informe de GAFER, sección 6.1)', () => {
  // Sin logo: estas pruebas cuentan las imágenes de firmas y fotos; el logo tiene su propio bloque al final.
  const renderer = new PdfkitInformeRenderer(null);

  it('genera un PDF válido con el código, el cliente y los datos de GAFER no configurados marcados', async () => {
    const pdf = await renderer.renderizar(datosBase());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-8).toString()).toContain('%%EOF');
    const { texto } = await leer(pdf);
    expect(texto).toContain('INFORME DE SERVICIO');
    expect(texto).toContain('INFORME-QA001-001-2026');
    expect(texto).toContain('Cliente Prueba 001 S.A.');
    expect(texto).toContain('20000000001');
    expect(texto).toContain('Ing. Director Demo');
    expect(texto).toContain('84512');
    expect(texto).toMatch(/Razón social:\s*No configurado/);
    expect(texto).toMatch(/Resolución sanitaria:\s*No configurado/);
    expect(texto).not.toContain('Logo GAFER');
  });

  it('repite el membrete en cada hoja: razón social, RUC y resolución de la configuración, título, código y "Página X de Y"', async () => {
    const muchos = Array.from({ length: 60 }, (_, i) => ({
      producto: `Producto ${i + 1}`,
      principioActivo: 'Activo',
      registroDigesa: `RD-${i + 1}`,
      concentracion: '10%',
      presentacion: 'LIQUIDO',
    }));
    const datos = datosBase({
      empresa: { razonSocial: 'GAFER DEMO S.A.C.', ruc: '20999999991', direccion: 'Calle Demo 1', telefono: '999000111', resolucionSanitaria: 'RS-DEMO-0001' },
      insumos: muchos,
    });
    const pdf = await renderer.renderizar(datos);
    const paginas = await hojas(pdf);
    expect(paginas.length).toBeGreaterThan(1);
    paginas.forEach((hoja, i) => {
      expect(hoja).toContain('GAFER DEMO S.A.C.');
      expect(hoja).toContain('RUC: 20999999991');
      expect(hoja).toContain('Resolución sanitaria: RS-DEMO-0001');
      expect(hoja).toContain('Teléfono: 999000111');
      expect(hoja).toContain('INFORME DE SERVICIO');
      expect(hoja).toContain('N° INFORME-QA001-001-2026');
      expect(hoja).toContain(`Página ${i + 1} de ${paginas.length}`);
    });
    expect(paginas.join(' ')).toContain('Producto 60');
  });

  it('con hojas posteriores (índice y anexos que se unen después) el total "de Y" las incluye', async () => {
    const pdf = await renderer.renderizar(datosBase(), { paginasPosteriores: 5 });
    const paginas = await hojas(pdf);
    paginas.forEach((hoja, i) => expect(hoja).toContain(`Página ${i + 1} de ${paginas.length + 5}`));
  });

  it('sigue el orden de secciones del modelo de GAFER, con tildes y ñ legibles', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase()));
    expect(enOrden(texto)).toBe(true);
  });

  it('el orden de secciones se mantiene con fotos (el panel ocupa hojas propias)', async () => {
    const fotos = Array.from({ length: 5 }, (_, i) => ({ imagen: png1x1(), fecha: '2026-11-24', hora: `0${i + 1}:30` }));
    const { texto } = await leer(await renderer.renderizar(datosBase({ fotos })));
    expect(enOrden(texto)).toBe(true);
  });

  it('datos del cliente y del servicio: usuario, RUC, giro, sede, inspección, fecha, horas, frecuencia y áreas', async () => {
    const datos = datosBase({ inspeccion: { codigo: 'INSP-DEMO-1', fechaEjecucion: '2026-11-20', horaInicio: '09:15', horaFin: '11:40' } });
    const texto = normal((await leer(await renderer.renderizar(datos))).texto);
    const cliente = seccionDe(texto, 'Datos del cliente', 'Datos del servicio');
    expect(cliente).toContain('Usuario Cliente Prueba 001 S.A.');
    expect(cliente).toContain('Generación Eléctrica');
    expect(cliente).toContain('PLANTA_001');
    expect(cliente).toContain('Carretera Costanera Km 12, Mollendo, Islay, Arequipa');
    const servicio = seccionDe(texto, 'Datos del servicio', '1. Diagnóstico');
    expect(servicio).toContain('INSP-DEMO-1');
    expect(servicio).toContain('Desratización');
    expect(servicio).toContain('20/11/2026');
    expect(servicio).toContain('Hora de inicio 09:15');
    expect(servicio).toContain('Hora de término 11:40');
    expect(servicio).toContain('Mensual');
    expect(servicio).toMatch(/Área total 5[,.]000 m²/);
    expect(servicio).toMatch(/3[,.]500 m² \(según contrato\)/);
  });

  it('la frecuencia de 10 días (spec §2) se imprime con su etiqueta', async () => {
    const base = datosBase();
    const datos = { ...base, servicios: base.servicios.map((s) => ({ ...s, frecuencia: 'DECADAL' })) };
    const servicio = seccionDe(normal((await leer(await renderer.renderizar(datos))).texto), 'Datos del servicio', '1. Diagnóstico');
    expect(servicio).toContain('Cada 10 días');
    expect(servicio).not.toContain('DECADAL');
  });

  it('el área tratada registrada en el acta reemplaza a la del contrato', async () => {
    const datos = datosBase({ registro: registroCampo({ areaTratadaM2: 1200 }) });
    const servicio = seccionDe(normal((await leer(await renderer.renderizar(datos))).texto), 'Datos del servicio', '1. Diagnóstico');
    expect(servicio).toMatch(/Área tratada 1[,.]200 m²/);
    expect(servicio).not.toContain('según contrato');
  });

  it.each([null, undefined, 0])('muestra guiones cuando las áreas contratadas son %s', async (area) => {
    const datos = datosBase();
    datos.servicios = datos.servicios.map((s) => ({ ...s, areaTotalM2: area, areaTratarM2: area }));
    const texto = normal((await leer(await renderer.renderizar(datos))).texto);
    const servicio = seccionDe(texto, 'Datos del servicio', '1. Diagnóstico');
    const trabajos = seccionDe(texto, '2. Trabajos realizados', '3. Productos utilizados');

    expect(servicio).toContain('Área total — Área tratada —');
    expect(servicio).not.toContain('según contrato');
    expect(trabajos).toContain('Desratización Mensual — —');
    expect(texto).not.toContain('m²');
  });

  it('calcula el máximo de cada área con los servicios que tienen esa medición', async () => {
    const datos = datosBase({
      servicios: [
        { tipoServicio: 'DRT', frecuencia: 'MENSUAL', equipos: [], areaTotalM2: null, areaTratarM2: null },
        { tipoServicio: 'DSF', frecuencia: 'PUNTUAL', equipos: [], areaTotalM2: 800, areaTratarM2: 600 },
        { tipoServicio: 'DSS', frecuencia: 'PUNTUAL', equipos: [], areaTotalM2: 750, areaTratarM2: 700 },
      ],
    });
    const texto = normal((await leer(await renderer.renderizar(datos))).texto);
    const servicio = seccionDe(texto, 'Datos del servicio', '1. Diagnóstico');
    const trabajos = seccionDe(texto, '2. Trabajos realizados', '3. Productos utilizados');

    expect(servicio).toContain('Área total 800 m² Área tratada 700 m² (según contrato)');
    expect(trabajos).toContain('Desratización Mensual — —');
    expect(trabajos).toContain('Desinfección Puntual 800 m² 600 m²');
    expect(trabajos).toContain('Desinsectación Puntual 750 m² 700 m²');
  });

  it('trabajos realizados marca con X los servicios del documento, en el orden del modelo', async () => {
    const texto = normal((await leer(await renderer.renderizar(datosBase()))).texto);
    const seccion = seccionDe(texto, '2. Trabajos realizados', '3. Productos utilizados');
    expect(seccion).toMatch(/Desinfección \( \) Desinsectación \( \) Desratización \( X \)/);
    expect(seccion).toContain('Servicio Frecuencia Área total Área a tratar');
  });

  it('la tabla de productos trae sus columnas en orden y los datos congelados (DIGESA, concentración, dosis, lote, vencimiento, cantidad, zonas)', async () => {
    const datos = datosBase({
      insumos: [
        {
          producto: 'Producto Demo 10 EC',
          principioActivo: 'Producto Demo 10 EC',
          registroDigesa: 'RD-DEMO-0001',
          concentracion: '10%',
          presentacion: 'LIQUIDO',
          dosis: '10 ml/L',
          lote: 'L-DEMO-26',
          vencimiento: '2027-04-30',
          cantidad: '2.5 L',
          zonas: 'Almacén',
        },
        { producto: 'Producto Demo Sin Campo', principioActivo: 'Producto Demo Sin Campo', registroDigesa: 'RD-DEMO-0002', concentracion: '5%', presentacion: 'POLVO' },
      ],
    });
    const seccion = seccionDe(normal((await leer(await renderer.renderizar(datos))).texto), '3. Productos utilizados', '4. Equipos');
    expect(seccion).toContain('Producto Reg. DIGESA Concentración Dosis Lote Vencim. Cantidad Zonas');
    expect(seccion).toContain('Producto Demo 10 EC RD-DEMO-0001 10% 10 ml/L L-DEMO-26 30/04/2027 2.5 L Almacén');
    expect(seccion).toContain('Producto Demo Sin Campo RD-DEMO-0002 5% — — — — —');
  });

  it('imprime una fila por cada lote del mismo producto y su ficha de seguridad una sola vez', async () => {
    const producto = { producto: 'Raticida Demo', principioActivo: 'Raticida Demo', registroDigesa: 'RD-DEMO-0003', concentracion: '0.005%', presentacion: 'BLOQUE', antidoto: 'Vitamina K1' };
    const datos = datosBase({
      insumos: [
        { ...producto, lote: 'L-A', vencimiento: '2027-06-30', cantidad: '2 bloque' },
        { ...producto, lote: 'L-B', vencimiento: '2028-01-31', cantidad: '4 bloque' },
      ],
    });
    const seccion = seccionDe(normal((await leer(await renderer.renderizar(datos))).texto), '3. Productos utilizados', '4. Equipos');
    expect(seccion).toContain('L-A 30/06/2027 2 bloque');
    expect(seccion).toContain('L-B 31/01/2028 4 bloque');
    expect(seccion.match(/Vitamina K1/g)).toHaveLength(1);
  });

  it('D2b: la visita declarada «sin aplicación» lo dice, sin tabla vacía', async () => {
    const seccion = seccionDe(normal((await leer(await renderer.renderizar(datosBase({ insumos: [], sinAplicacion: true })))).texto), '3. Productos utilizados', '4. Equipos');
    expect(seccion).toContain('Sin aplicación de productos en esta visita.');
    expect(seccion).not.toContain('Sin información registrada');
    expect(seccion).not.toContain('Reg. DIGESA');
  });

  it('sin insumos y sin declaración del técnico no afirma que no se aplicó producto: «Sin información registrada»', async () => {
    for (const extra of [{}, { sinAplicacion: false }]) {
      const seccion = seccionDe(normal((await leer(await renderer.renderizar(datosBase({ insumos: [], ...extra })))).texto), '3. Productos utilizados', '4. Equipos');
      expect(seccion).toContain('Sin información registrada');
      expect(seccion).not.toContain('Sin aplicación de productos');
    }
  });

  it('muestra el principio activo bajo el nombre del producto cuando difiere', async () => {
    const seccion = seccionDe(normal((await leer(await renderer.renderizar(datosBase()))).texto), '3. Productos utilizados', '4. Equipos');
    expect(seccion).toMatch(/Cipermetrina 25% Cipermetrina RD-1425-2024\/ ?DIGESA\/SA 25% p\/v/);
  });

  it('imprime la ficha de seguridad del producto (categoría OMS, antídoto, reingreso) y marca con — lo que no consta', async () => {
    const datos = datosBase();
    datos.insumos = [
      {
        producto: 'Producto Demo 20 EC',
        principioActivo: 'Ingrediente Demo A',
        registroDigesa: 'DIGESA-0000-DEMO',
        concentracion: '20%',
        presentacion: 'LIQUIDO',
        categoriaToxicologica: 'II',
        antidoto: 'Tratamiento sintomático (demo)',
        periodoReingreso: '2 a 4 horas',
      },
      { producto: 'Producto Demo Sin Ficha', principioActivo: 'Ingrediente Demo B', registroDigesa: 'DIGESA-0001-DEMO', concentracion: '5%', presentacion: 'POLVO' },
    ];
    const texto = normal((await leer(await renderer.renderizar(datos))).texto);
    expect(texto).toContain('Ficha de seguridad de los productos');
    expect(texto).toContain('Producto Reg. DIGESA Cat. toxicológica (OMS) Antídoto Período de reingreso');
    expect(texto).toContain('II — Moderadamente peligroso');
    expect(texto).toContain('Tratamiento sintomático (demo)');
    expect(texto).toContain('2 a 4 horas');
    expect(texto).toContain('Producto Demo Sin Ficha DIGESA-0001-DEMO — — —');
  });

  it('diagnóstico, equipos y método, condiciones ambientales y acciones correctivas salen del registro de campo', async () => {
    const texto = normal((await leer(await renderer.renderizar(datosBase({ registro: registroCampo() })))).texto);
    const diagnostico = seccionDe(texto, '1. Diagnóstico', '2. Trabajos realizados');
    expect(diagnostico).toContain('Estado general de áreas Regular');
    expect(diagnostico).toContain('Nivel de infestación Bajo');
    expect(diagnostico).toContain('Hallazgo demo A');
    expect(diagnostico).toContain('Detalle del recorrido (demo)');
    const equipos = seccionDe(texto, '4. Equipos y método de aplicación', '5. Condiciones ambientales');
    expect(equipos).toContain('Nebulizadora ULV Vector Fog C-150 (EQ-NEB-001)');
    expect(equipos).toContain('Método de aplicación Aspersión, Gel');
    const condiciones = seccionDe(texto, '5. Condiciones ambientales', '6. Acciones correctivas');
    expect(condiciones).toContain('Temperatura 21 °C');
    expect(condiciones).toContain('Humedad relativa 60 %');
    expect(condiciones).toContain('Viento Leve');
    expect(seccionDe(texto, '6. Acciones correctivas', '7. Observaciones')).toContain('Acción correctiva demo');
  });

  it('sin registro de campo, diagnóstico, método, condiciones y acciones dicen que no hay información', async () => {
    const texto = normal((await leer(await renderer.renderizar(datosBase()))).texto);
    for (const [desde, hasta] of [
      ['1. Diagnóstico', '2. Trabajos realizados'],
      ['5. Condiciones ambientales', '6. Acciones correctivas'],
      ['6. Acciones correctivas', '7. Observaciones'],
    ]) {
      expect(seccionDe(texto, desde, hasta)).toContain('Sin información registrada');
    }
    expect(seccionDe(texto, '4. Equipos y método de aplicación', '5. Condiciones')).toContain('Método de aplicación Sin información registrada');
  });

  it('acta DRT: conteos de cebos y trampas en trabajos realizados y especies detectadas en el diagnóstico', async () => {
    const registro = registroCampo({
      origen: 'DRT',
      metodos: [],
      condiciones: { temperatura: null, humedad: null, viento: null },
      diagnostico: { estadoGeneral: null, nivelInfestacion: null, hallazgos: [], detalle: null },
      acciones: [],
      areaTratadaM2: 800,
      controlRoedores: {
        actividad: 'MONITOREO',
        tipoCebo: 'BLOQUE_10G',
        cebosInstalados: 10,
        cebosConsumidos: 2,
        cebosRepuestos: 2,
        tipoTrampa: 'PEGATINA',
        trampasInstaladas: 4,
        trampasActivadas: 1,
        especies: ['MUS_MUSCULUS'],
      },
    });
    const texto = normal((await leer(await renderer.renderizar(datosBase({ registro })))).texto);
    expect(seccionDe(texto, '1. Diagnóstico', '2. Trabajos realizados')).toContain('Roedores detectados Mus musculus (ratón doméstico)');
    const trabajos = seccionDe(texto, '2. Trabajos realizados', '3. Productos utilizados');
    expect(trabajos).toContain('Control de roedores (acta de servicio DRT)');
    expect(trabajos).toContain('Actividad Monitoreo');
    expect(trabajos).toContain('Tipo de cebo Bloque de 10 g');
    expect(trabajos).toContain('Cebos instalados / consumidos / repuestos 10 / 2 / 2');
    expect(trabajos).toContain('Trampas instaladas / activadas 4 / 1');
  });

  it('diagnóstico con tipo de infestación y hallazgos por zona (§4.12)', async () => {
    const registro = registroCampo({
      diagnostico: {
        estadoGeneral: 'Regular',
        nivelInfestacion: 'Bajo',
        tipoInfestacion: 'Roedores',
        hallazgos: ['Hallazgo demo A', 'Hallazgo demo B'],
        hallazgosZona: [{ hallazgo: 'Hallazgo demo A', zona: 'Almacén' }],
        detalle: null,
      },
    });
    const diagnostico = seccionDe(normal((await leer(await renderer.renderizar(datosBase({ registro })))).texto), '1. Diagnóstico', '2. Trabajos');
    expect(diagnostico).toContain('Tipo de infestación Roedores');
    expect(diagnostico).toContain('Hallazgo demo A (zona: Almacén)');
    expect(diagnostico).toContain('Hallazgo demo B');
  });

  it('el tipo de cebo usa la etiqueta congelada al cierre cuando existe (§13)', async () => {
    const registro = registroCampo({
      origen: 'DRT',
      controlRoedores: {
        actividad: 'MONITOREO',
        tipoCebo: 'PELLETS',
        tipoCeboEtiqueta: 'Pellet granulado',
        cebosInstalados: 1,
        cebosConsumidos: 0,
        cebosRepuestos: 0,
        tipoTrampa: null,
        trampasInstaladas: null,
        trampasActivadas: null,
        especies: [],
      },
    });
    const texto = normal((await leer(await renderer.renderizar(datosBase({ registro })))).texto);
    expect(seccionDe(texto, '2. Trabajos realizados', '3. Productos utilizados')).toContain('Tipo de cebo Pellet granulado');
  });

  it('imprime los campos personalizados en la sección de su bloque (§4.5)', async () => {
    const registro = registroCampo({
      camposPersonalizados: [
        { bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', valor: '4' },
        { bloque: 'METODOS', etiqueta: 'Boquilla usada', valor: 'Cónica' },
        { bloque: 'CONDICIONES', etiqueta: 'Lluvia reciente', valor: 'No' },
        { bloque: 'ACCIONES', etiqueta: 'Acción extra', valor: 'Sí' },
        { bloque: 'OBSERVACIONES', etiqueta: 'Nota extra', valor: 'Texto demo' },
      ],
    });
    const texto = normal((await leer(await renderer.renderizar(datosBase({ registro })))).texto);
    expect(seccionDe(texto, '1. Diagnóstico', '2. Trabajos')).toContain('Temperatura de cámara 4');
    expect(seccionDe(texto, '4. Equipos y método de aplicación', '5. Condiciones')).toContain('Boquilla usada Cónica');
    expect(seccionDe(texto, '5. Condiciones ambientales', '6. Acciones')).toContain('Lluvia reciente No');
    expect(seccionDe(texto, '6. Acciones correctivas', '7. Observaciones')).toContain('Acción extra Sí');
    expect(seccionDe(texto, '7. Observaciones', '8. Personal')).toContain('Nota extra Texto demo');
  });

  it('el personal que intervino lleva número, nombre y cargo', async () => {
    const texto = normal((await leer(await renderer.renderizar(datosBase()))).texto);
    expect(seccionDe(texto, '8. Personal que intervino', '9. Panel fotográfico')).toContain('N° Nombre Cargo 1 Juan Perez Gomez Técnico Operador');
  });

  it('indica las firmas ausentes y omite los anexos sin fuente configurada', async () => {
    const pdf = await renderer.renderizar(datosBase());
    const texto = normal((await leer(pdf)).texto);
    expect(await contarImagenes(pdf)).toBe(0);
    const firmas = seccionDe(texto, '10. Conformidad y firmas', '11. Anexos');
    expect(firmas).toContain('Director Técnico');
    expect(firmas).toContain('Firma del Director Técnico no configurada');
    expect(firmas).toContain('CIP 84512');
    expect(firmas).toContain('Supervisor de Operaciones');
    expect(firmas).toContain('Conformidad del cliente');
    expect(firmas).toContain('Responsable no disponible');
    expect(firmas).toContain('N° de certificado — Vencimiento —');
    expect(texto).not.toContain('Firma pendiente');
    const anexos = texto.slice(texto.indexOf('11. Anexos'));
    expect(anexos).toContain('Anexo 2: Certificado de saneamiento ambiental — Pendiente de emisión');
    expect(anexos).not.toContain('Hoja de conformidad de servicios');
    expect(anexos).not.toContain('Resolución de licencia');
  });

  it('muestra el número de resolución y el estado del archivo cuando solo se configuró el número', async () => {
    const d = datosBase();
    d.empresa.resolucionSanitaria = 'RS-DEMO-0001';
    const texto = normal((await leer(await renderer.renderizar(d))).texto);
    expect(texto).toContain('Resolución de licencia RS-DEMO-0001 — Archivo no configurado.');
  });

  it('con certificado emitido por el sistema, la sección 10 y los anexos usan ese certificado (no el de campo)', async () => {
    const registro = registroCampo({ certificado: { numero: 'CERT-DEMO-7', vencimiento: '2027-01-31' } });
    const certificadoAnexo = { codigo: 'CERTIFICADO-007-2026', vigenteHasta: '2027-02-18', storageKey: 'documentos/c1/cert.pdf' };
    const texto = normal((await leer(await renderer.renderizar(datosBase({ registro, certificadoAnexo })))).texto);
    const firmas = seccionDe(texto, '10. Conformidad y firmas', '11. Anexos');
    expect(firmas).toContain('N° de certificado CERTIFICADO-007-2026');
    expect(firmas).toContain('Vencimiento 18/02/2027');
    expect(firmas).not.toContain('CERT-DEMO-7');
    expect(texto.slice(texto.indexOf('11. Anexos'))).toContain(
      'Anexo 2: Certificado de saneamiento ambiental N° CERTIFICADO-007-2026 (vigente hasta el 18/02/2027) — Adjunto al final, según el índice de anexos',
    );
  });

  it('la conformidad del cliente muestra a quien firmó y el certificado registrado en campo', async () => {
    const registro = registroCampo({ certificado: { numero: 'CERT-DEMO-7', vencimiento: '2027-01-31' } });
    const pdf = await renderer.renderizar(datosBase({ registro, firmaCliente: png1x1() }));
    const firmas = seccionDe(normal((await leer(pdf)).texto), '10. Conformidad y firmas', '11. Anexos');
    expect(firmas).toContain('N° de certificado CERT-DEMO-7');
    expect(firmas).toContain('Vencimiento 31/01/2027');
    expect(firmas).toContain('Responsable Demo');
    expect(firmas).toContain('Jefe de planta (demo)');
    expect(firmas).not.toContain('Responsable no disponible');
    expect(await contarImagenes(pdf)).toBe(1);
  });

  it('el detalle propio del servicio (DSS) figura en la sección 4 con sus trampas de luz', async () => {
    const registro = registroCampo({
      detalle: {
        tipo: 'DSS',
        campos: [
          { etiqueta: 'Volumen de solución', valor: '10 L' },
          { etiqueta: 'Insecto objetivo', valor: 'Hormigas, Otros: Pulgas' },
        ],
        dispositivos: [{ titulo: 'Trampas de luz', filas: [{ codigo: 'TL-01', ubicacion: 'Cocina', estado: 'Instalada', capturas: 4 }, { codigo: null, ubicacion: null, estado: null, capturas: null }] }],
      },
    });
    const texto = normal((await leer(await renderer.renderizar(datosBase({ registro })))).texto);
    const seccion = seccionDe(texto, '4. Equipos y método de aplicación', '5. Condiciones ambientales');
    expect(seccion).toContain('Detalle del servicio: Desinsectación');
    expect(seccion).toContain('Volumen de solución 10 L');
    expect(seccion).toContain('Insecto objetivo Hormigas, Otros: Pulgas');
    expect(seccion).toContain('Trampas de luz (2)');
    expect(seccion).toContain('TL-01');
    expect(seccion).toContain('Cocina');
    expect(seccion).toContain('Instalada');
  });

  it('sin detalle registrado la sección 4 no lo menciona', async () => {
    const texto = normal((await leer(await renderer.renderizar(datosBase({ registro: registroCampo() })))).texto);
    expect(seccionDe(texto, '4. Equipos y método de aplicación', '5. Condiciones ambientales')).not.toContain('Detalle del servicio');
  });

  it('la conformidad muestra si se entregó el certificado solo cuando se respondió', async () => {
    const conRespuesta = registroCampo({ certificado: { numero: null, vencimiento: null, entregado: false } });
    const firmas = seccionDe(normal((await leer(await renderer.renderizar(datosBase({ registro: conRespuesta })))).texto), '10. Conformidad y firmas', '11. Anexos');
    expect(firmas).toContain('Entregado al cliente No');
    const sinRespuesta = seccionDe(normal((await leer(await renderer.renderizar(datosBase({ registro: registroCampo() })))).texto), '10. Conformidad y firmas', '11. Anexos');
    expect(sinRespuesta).not.toContain('Entregado al cliente');
  });

  it('responsable no disponible: no dibuja firma, lo dice y muestra el motivo registrado', async () => {
    const registro = registroCampo({ conformidad: { nombre: null, cargo: null, responsableNoDisponible: true, motivo: 'Fuera de turno (demo)' } });
    const pdf = await renderer.renderizar(datosBase({ registro, firmaCliente: png1x1() }));
    const firmas = seccionDe(normal((await leer(pdf)).texto), '10. Conformidad y firmas', '11. Anexos');
    expect(firmas).toContain('Responsable no disponible al momento del servicio');
    expect(firmas).toContain('Motivo: Fuera de turno (demo)');
    expect(firmas).toContain('Cliente: Cliente Prueba 001 S.A.');
    expect(await contarImagenes(pdf)).toBe(0);
  });

  it('el índice de anexos remite a los documentos de los insumos consumidos; sin inspección dice que no se adjuntan (GAF-50)', async () => {
    const normalizar = async (d: DatosInformePdf) => normal((await leer(await renderer.renderizar(d))).texto);
    const sinInspeccion = await normalizar(datosBase());
    expect(sinInspeccion).toContain('Anexo 1: Documentos de los productos — Documento sin inspección vinculada: no se adjuntan anexos de insumos.');

    const conInspeccion = await normalizar(
      datosBase({ anexos: { conInspeccion: true, insumos: [{ producto: 'P', registroDigesa: 'R', claves: { FICHA_TECNICA: 'f', HOJA_MSDS: null, RESOLUCION: null } }] } }),
    );
    expect(conInspeccion).toContain(
      'Fichas técnicas, hojas de seguridad (MSDS) y resoluciones DIGESA de los insumos consumidos: se adjuntan al final, según el índice de anexos.',
    );
  });

  it('el Supervisor de Operaciones aparece con nombre, rol y fecha/hora de aprobación en hora de Lima (GAF-55)', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase()));
    expect(texto).toContain('Sara Supervisora Demo');
    expect(texto).toContain('SUP.UNO');
    expect(texto).toContain('Supervisor');
    expect(texto).toContain('25/11/2026 15:30');
  });

  it('sin aprobación registrada lo dice y no inventa persona', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase({ aprobacion: null })));
    expect(texto).toContain('Aprobador no registrado');
    expect(texto).not.toContain('Sara Supervisora Demo');
  });

  it('estampa la firma del Director Técnico y la del responsable del cliente cuando existen (GAF-55)', async () => {
    const solo = datosBase({ director: { nombre: 'Ing. Director Demo', cip: '84512', firma: png1x1() } });
    const pdfDirector = await renderer.renderizar(solo);
    expect(await contarImagenes(pdfDirector)).toBe(1);
    const textoDirector = (await leer(pdfDirector)).texto;
    expect(textoDirector).not.toContain('Firma del Director Técnico no configurada');
    expect(textoDirector).toContain('Responsable no disponible');

    const ambas = datosBase({ director: { nombre: 'Ing. Director Demo', cip: '84512', firma: png1x1() }, firmaCliente: png1x1() });
    const pdfAmbas = await renderer.renderizar(ambas);
    expect(await contarImagenes(pdfAmbas)).toBe(2);
    expect((await leer(pdfAmbas)).texto).not.toContain('Responsable no disponible');
  });

  it('una firma corrupta no tumba el PDF: queda la marca de ausencia', async () => {
    const pdf = await renderer.renderizar(datosBase({ firmaCliente: Buffer.from('no es una imagen') }));
    expect(await contarImagenes(pdf)).toBe(0);
    expect((await leer(pdf)).texto).toContain('Responsable no disponible');
  });

  it('la sección 7 imprime las observaciones y recomendaciones registradas en la inspección (GAF-109)', async () => {
    const datos = datosBase({
      observaciones: { observaciones: ['Acceso normal a las zonas (demo)', 'Nota libre del técnico'], recomendaciones: ['Mantener orden en almacén'] },
    });
    const seccion = seccionDe(normal((await leer(await renderer.renderizar(datos))).texto), '7. Observaciones y recomendaciones', '8. Personal');
    expect(seccion).toContain('Observaciones • Acceso normal a las zonas (demo) • Nota libre del técnico Recomendaciones • Mantener orden en almacén');
    expect(seccion).not.toContain('Sin información registrada');
  });

  it('la sección 7 sin textos registrados dice que no hay información, sin texto de relleno (GAF-109)', async () => {
    const seccion = seccionDe(normal((await leer(await renderer.renderizar(datosBase()))).texto), '7. Observaciones y recomendaciones', '8. Personal');
    expect(seccion).toContain('Sin información registrada.');
  });

  it('las secciones sin datos dicen que no hay información en vez de quedar vacías', async () => {
    const texto = normal((await leer(await renderer.renderizar(datosBase({ servicios: [], personal: [], insumos: [], sede: null })))).texto);
    expect(seccionDe(texto, '3. Productos utilizados', '4. Equipos')).toContain('Sin información registrada');
    expect(seccionDe(texto, '8. Personal que intervino', '9. Panel')).toContain('Sin información registrada');
    expect(seccionDe(texto, '4. Equipos y método de aplicación', '5. Condiciones')).toContain('Sin equipos registrados');
  });

  it('Spec §6.1: el encabezado de cada hoja lleva el nombre y el CIP del Director Técnico; la firma sigue al final', async () => {
    const muchos = Array.from({ length: 60 }, (_, i) => ({ producto: `Producto ${i + 1}`, principioActivo: 'A', registroDigesa: 'R', concentracion: '1%', presentacion: 'LIQUIDO' }));
    const paginas = await hojas(await renderer.renderizar(datosBase({ insumos: muchos })));
    expect(paginas.length).toBeGreaterThan(1);
    for (const hoja of paginas) expect(hoja).toContain('Director Técnico: Ing. Director Demo · CIP 84512');
    expect(seccionDe(paginas.join(' '), '10. Conformidad y firmas', '11. Anexos')).toContain('CIP 84512');

    const sinDirector = await hojas(await renderer.renderizar(datosBase({ director: { nombre: '', cip: '', firma: null } })));
    expect(sinDirector[0]).toContain('Director Técnico: No configurado · CIP No configurado');
  });

  it('Spec §6.1: cada foto lleva fecha, hora y el logo de GAFER (la empresa es GAFER), sin datos del cliente', async () => {
    const fotos = Array.from({ length: 2 }, (_, i) => ({ imagen: png1x1(), fecha: '2026-11-24', hora: `0${i + 1}:30` }));
    const conLogo = new PdfkitInformeRenderer();
    const pdf = await conLogo.renderizar(datosBase({ fotos }));
    const panel = (await hojas(pdf)).find((h) => h.includes('9. Panel fotográfico')) ?? '';
    expect(panel).toMatch(/Foto 1 24\/11\/2026 01:30 .*Foto 2 24\/11\/2026 02:30/);
    expect(panel).not.toContain('Cliente Prueba 001 S.A.');
    const hojaPanel = (await hojas(pdf)).findIndex((h) => h.includes('9. Panel fotográfico'));
    const imagenes = (await imagenesPorHoja(pdf))[hojaPanel];
    // Membrete + por cada foto, la foto y el logo de su rótulo.
    const logos = imagenes.filter((img) => Math.abs(img.ancho / img.alto - 480 / 282) < 0.1);
    expect(logos).toHaveLength(1 + fotos.length);
    expect(logos.filter((img) => img.y > 98).every((img) => img.alto <= 20)).toBe(true);
  });

  it('Spec §6.1: el panel dice de dónde salen las fotos, sin atribuir una selección que no ocurrió', async () => {
    const fotos = [{ imagen: png1x1(), fecha: '2026-11-24', hora: '10:00' }];
    const texto = async (extra: Partial<DatosInformePdf>) => (await leer(await renderer.renderizar(datosBase(extra)))).texto.replace(/\s+/g, ' ');

    const elegidas = await texto({ fotos, origenFotos: 'SELECCION', fotosRegistradas: 5 });
    expect(elegidas).toContain('Fotografías elegidas en la revisión del informe: 1 de 5 registradas en campo.');
    const porCaptura = await texto({ fotos, origenFotos: 'CAPTURA', fotosRegistradas: 1 });
    expect(porCaptura).toContain('Fotografías registradas en campo, por orden de captura.');
    const primeras = await texto({ fotos: Array.from({ length: 20 }, () => fotos[0]), fotosRegistradas: 25 });
    expect(primeras).toContain('Las primeras 20 de 25 fotografías registradas en campo, por orden de captura.');
    for (const t of [elegidas, porCaptura, primeras]) expect(t).not.toContain('seleccionadas por el Supervisor');

    expect(await texto({ fotosRegistradas: 0 })).toContain('La inspección no registró fotografías.');
    expect(await texto({ origenFotos: 'SELECCION', fotosRegistradas: 4 })).toContain('No se eligieron fotografías para este informe.');
    expect(await texto({})).not.toContain('seleccionadas por el Supervisor');
  });

  it('Spec §9: con anexos quitados en la revisión, la sección de anexos lo dice', async () => {
    const insumo = { producto: 'P', registroDigesa: 'R', claves: { FICHA_TECNICA: 'f', HOJA_MSDS: 'm', RESOLUCION: null } };
    const todos = (await leer(await renderer.renderizar(datosBase({ anexos: { conInspeccion: true, insumos: [insumo] } })))).texto.replace(/\s+/g, ' ');
    expect(todos).toContain('de los insumos consumidos: se adjuntan al final');
    const elegidos = (await leer(await renderer.renderizar(datosBase({
      anexos: { conInspeccion: true, insumos: [{ ...insumo, excluidos: ['HOJA_MSDS'] }] },
    })))).texto.replace(/\s+/g, ' ');
    expect(elegidos).toContain('de los insumos consumidos, según la selección de la revisión del informe: se adjuntan al final');
  });

  it('panel fotográfico: 4 fotos por hoja, numeradas, con fecha y hora; las firmas siguen en hoja nueva', async () => {
    const fotos = Array.from({ length: 5 }, (_, i) => ({ imagen: png1x1(), fecha: '2026-11-24', hora: `0${i + 1}:30` }));
    const pdf = await renderer.renderizar(datosBase({ fotos }));
    const paginas = await hojas(pdf);
    const conFotos = paginas.map((h, i) => [h, i] as const).filter(([h]) => h.includes('9. Panel fotográfico'));
    expect(conFotos).toHaveLength(2);
    expect(conFotos[0][0]).toMatch(/Foto 1 .*Foto 2 .*Foto 3 .*Foto 4 /);
    expect(conFotos[0][0]).not.toContain('Foto 5');
    expect(conFotos[1][0]).toContain('9. Panel fotográfico (continuación)');
    expect(conFotos[1][0]).toContain('Foto 5 24/11/2026 05:30');
    expect(await contarImagenes(pdf)).toBe(5);
    expect(paginas.findIndex((h) => h.includes('10. Conformidad y firmas'))).toBe(conFotos[1][1] + 1);
  });

  it('GAF-39: si alguna foto no llegó al servidor, el panel lo dice ("foto pendiente") en vez de omitirla en silencio', async () => {
    const sin = await leer(await renderer.renderizar(datosBase()));
    expect(sin.texto).not.toContain('foto pendiente');
    const una = await leer(await renderer.renderizar(datosBase({ fotosPendientes: 1 })));
    expect(una.texto).toContain('1 foto pendiente');
    const fotos = [{ imagen: png1x1(), fecha: '2026-11-24', hora: '10:00' }];
    const varias = await leer(await renderer.renderizar(datosBase({ fotos, fotosPendientes: 3 })));
    expect(varias.texto).toContain('3 fotos pendientes');
    expect(varias.texto).toContain('Foto 1');
  });

  it('una foto corrupta no tumba el PDF: queda un aviso en su lugar', async () => {
    const { texto } = await leer(await renderer.renderizar(datosBase({ fotos: [{ imagen: Buffer.from('no es una imagen'), fecha: '2026-11-24', hora: '10:00' }] })));
    expect(texto).toContain('Foto 1');
    expect(texto).toContain('imagen no disponible');
  });

  it('un documento de otro tipo que pasa por este renderizador lleva su propio título', async () => {
    const datos = datosBase();
    datos.documento = { ...datos.documento, tipo: 'REPORTE', codigo: 'REPORTE-QA001-001-2026' };
    const { texto } = await leer(await renderer.renderizar(datos));
    expect(texto).toContain('REPORTE DE INSPECCIÓN');
    expect(texto).not.toContain('INFORME DE SERVICIO');
  });
});

describe('PdfkitInformeRenderer: logo de GAFER en el membrete', () => {
  const muchos = Array.from({ length: 60 }, (_, i) => ({
    producto: `Producto ${i + 1}`,
    principioActivo: 'Activo',
    registroDigesa: `RD-${i + 1}`,
    concentracion: '10%',
    presentacion: 'LIQUIDO',
  }));
  /** El membrete ocupa la franja superior, sobre el margen superior de 98 pt. */
  const enMembrete = (img: ImagenEnHoja) => img.y >= 20 && img.y + img.alto <= 80;
  const conLogo = (logo: Buffer) => datosBase({ empresa: { ...datosBase().empresa, logo } });

  it('dibuja el logo empaquetado a la izquierda del membrete en cada hoja, de unos 40 pt de alto', async () => {
    const hojas = await imagenesPorHoja(await new PdfkitInformeRenderer().renderizar(datosBase({ insumos: muchos })));
    expect(hojas.length).toBeGreaterThan(1);
    for (const imagenes of hojas) {
      const logos = imagenes.filter(enMembrete);
      expect(logos).toHaveLength(1);
      expect(logos[0].x).toBeCloseTo(48, 0);
      expect(logos[0].alto).toBeGreaterThanOrEqual(34);
      expect(logos[0].alto).toBeLessThanOrEqual(42);
      expect(logos[0].ancho / logos[0].alto).toBeCloseTo(480 / 282, 1);
    }
  });

  it('prefiere el logo configurado en la empresa; uno ilegible cae al empaquetado sin romper el PDF', async () => {
    const renderer = new PdfkitInformeRenderer();
    const propio = (await imagenesPorHoja(await renderer.renderizar(conLogo(png1x1()))))[0].filter(enMembrete);
    expect(propio).toHaveLength(1);
    expect(propio[0].ancho / propio[0].alto).toBeCloseTo(1, 1);

    const roto = (await imagenesPorHoja(await renderer.renderizar(conLogo(Buffer.from('no es una imagen')))))[0].filter(enMembrete);
    expect(roto).toHaveLength(1);
    expect(roto[0].ancho / roto[0].alto).toBeCloseTo(480 / 282, 1);
  });

  it('sin archivo de logo el membrete queda solo con texto, sin fallar', async () => {
    expect(cargarLogoGafer('/no/existe/logo-gafer.png')).toBeNull();
    const pdf = await new PdfkitInformeRenderer(cargarLogoGafer('/no/existe/logo-gafer.png')).renderizar(datosBase());
    expect((await imagenesPorHoja(pdf))[0].filter(enMembrete)).toHaveLength(0);
    expect((await leer(pdf)).texto).toMatch(/Razón social:\s*No configurado/);
  });

  // Muestra para revisión visual: `INFORME_MUESTRA_DIR=/ruta pnpm --filter @gafer/worker test -- pdfkit-informe`.
  const destino = process.env.INFORME_MUESTRA_DIR;
  (destino ? it : it.skip)('guarda un informe de muestra', async () => {
    mkdirSync(destino as string, { recursive: true });
    const pdf = await new PdfkitInformeRenderer().renderizar(
      datosBase({
        empresa: { razonSocial: 'GAFER SANEAMIENTO AMBIENTAL S.A.C.', ruc: '20999999991', direccion: 'Av. Demo 123, Arequipa', telefono: '999000111', resolucionSanitaria: 'R.D. N° 0000-2026/DEMO' },
        insumos: muchos,
        fotos: Array.from({ length: 6 }, (_, i) => ({ imagen: png1x1(), fecha: '2026-11-24', hora: `1${i}:05` })),
        origenFotos: 'SELECCION',
        fotosRegistradas: 9,
        anexos: { conInspeccion: true, insumos: [{ producto: 'Producto 1', registroDigesa: 'RD-1', claves: { FICHA_TECNICA: 'f', HOJA_MSDS: 'm', RESOLUCION: null }, excluidos: ['HOJA_MSDS'] }] },
      }),
    );
    writeFileSync(join(destino as string, 'informe-muestra.pdf'), pdf);
  });
});

describe('PdfkitInformeRenderer: requisitos del cliente (sección 8)', () => {
  const renderer = new PdfkitInformeRenderer(null);
  const texto = async (d: DatosInformePdf) => normal((await leer(await renderer.renderizar(d))).texto);

  it('firmas del técnico encargado y del supervisor de campo, y fecha y hora de la firma del cliente (requisito 18)', async () => {
    const registro = registroCampo({
      conformidad: { nombre: 'Responsable Demo', cargo: 'Jefe de planta (demo)', responsableNoDisponible: false, motivo: null, firmadoEn: '2026-11-25T20:30:00.000Z' },
    });
    const pdf = await renderer.renderizar(
      datosBase({
        registro,
        firmaCliente: png1x1(),
        firmasInternas: {
          tecnico: { firma: png1x1(), nombre: 'Persona Técnica', cargo: 'Técnico' },
          supervisor: { firma: null, nombre: 'Persona Supervisora', cargo: 'Supervisor de campo' },
        },
      }),
    );
    const firmas = seccionDe(normal((await leer(pdf)).texto), '10. Conformidad y firmas', '11. Anexos');
    expect(firmas).toContain('Técnico encargado');
    expect(firmas).toContain('Persona Técnica');
    expect(firmas).toContain('Supervisor de campo');
    expect(firmas).toContain('Persona Supervisora');
    expect(firmas).toContain('Sin firma del supervisor de campo');
    expect(firmas).toContain('Firmado el 25/11/2026 15:30');
    expect(await contarImagenes(pdf)).toBe(2);
  });

  it('sin firmas internas registradas no agrega esas cajas', async () => {
    const firmas = seccionDe(await texto(datosBase()), '10. Conformidad y firmas', '11. Anexos');
    expect(firmas).not.toContain('Técnico encargado');
    expect(firmas).not.toContain('Supervisor de campo');
  });

  it('observaciones del cliente aparte de las del catálogo (requisito 15)', async () => {
    const t = await texto(datosBase({ observaciones: { observaciones: ['Del catálogo'], recomendaciones: [], observacionesCliente: 'Conforme con el servicio' } }));
    const seccion = seccionDe(t, '7. Observaciones y recomendaciones', '8. Personal que intervino');
    expect(seccion).toContain('Del catálogo');
    expect(seccion).toContain('Observaciones del cliente Conforme con el servicio');
  });

  it('personal con DNI y rol cuando se registraron (requisitos 17 y 21)', async () => {
    const t = await texto(
      datosBase({
        personal: [
          { nombre: 'Persona Uno', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' },
          { nombre: 'Persona Dos', cargo: 'Supervisor de campo', rol: 'SUPERVISOR_CAMPO' },
        ],
      }),
    );
    const seccion = seccionDe(t, '8. Personal que intervino', '9. Panel fotográfico');
    expect(seccion).toContain('N° Nombre Cargo DNI Rol');
    expect(seccion).toContain('1 Persona Uno Técnico 12345678 Operador técnico');
    expect(seccion).toContain('2 Persona Dos Supervisor de campo — Supervisor de campo');
  });

  it('acta DRT: componente activo, dos lotes, cebo "otro" y capturas por especie (requisito 10)', async () => {
    const registro = registroCampo({
      controlRoedores: {
        actividad: 'MONITOREO',
        tipoCebo: 'OTRO',
        tipoCeboOtro: 'Gel demo',
        componenteActivo: 'Principio demo',
        lotes: [
          { lote: 'L-1', vencimiento: '2027-05-01' },
          { lote: 'L-2', vencimiento: null },
        ],
        cebosInstalados: 10,
        cebosConsumidos: 2,
        cebosRepuestos: 2,
        tipoTrampa: 'NINGUNA',
        trampasInstaladas: 0,
        trampasActivadas: 0,
        especies: ['MUS_MUSCULUS'],
        capturas: [{ especie: 'MUS_MUSCULUS', cantidad: 3 }],
      },
    });
    const t = await texto(datosBase({ registro }));
    const trabajos = seccionDe(t, '2. Trabajos realizados', '3. Productos utilizados');
    expect(trabajos).toContain('Tipo de cebo Otro: Gel demo');
    expect(trabajos).toContain('Componente activo Principio demo');
    expect(trabajos).toContain('Lotes L-1 (vence 01/05/2027); L-2');
    expect(seccionDe(t, '1. Diagnóstico', '2. Trabajos realizados')).toContain('Roedores capturados Mus musculus (ratón doméstico): 3');
  });

  it('las áreas atendidas figuran en los datos del servicio (requisitos 5-7)', async () => {
    const t = await texto(datosBase({ registro: registroCampo({ areas: 'Almacén y cocina' }) }));
    expect(seccionDe(t, 'Datos del servicio', '1. Diagnóstico')).toContain('Áreas atendidas Almacén y cocina');
  });

  it('portada, resumen y casillas incluyen el nombre completo en servicios de limpieza (LRA)', async () => {
    const t = await texto(
      datosBase({
        servicios: [
          {
            tipoServicio: 'LRA',
            frecuencia: 'SEMESTRAL',
            areaTotalM2: 0,
            areaTratarM2: 0,
            equipos: [],
          },
        ],
      }),
    );
    expect(t).toContain('LIMPIEZA DE RESERVORIOS DE AGUA POTABLE');
    expect(seccionDe(t, '2. Trabajos realizados', '3. Productos utilizados')).toContain(
      'Limpieza de reservorios de agua potable ( X )',
    );
  });
});
