import { claveImagenPlano, esClaveImagenDelPlano, tipoPorFirma, ubicacionesParaVersion, versionParaFecha } from './imagen-plano';

const PLANO = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';

/** Firmas mínimas de PNG y JPEG; no hace falta una imagen completa para reconocer el formato. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);

describe('clave de la imagen del plano', () => {
  it('cada subida usa una clave nueva bajo la carpeta del plano, con la extensión del formato', () => {
    expect(claveImagenPlano(PLANO, 'image/png', ID)).toBe(`planos/${PLANO}/${ID}.png`);
    expect(claveImagenPlano(PLANO, 'image/jpeg', ID)).toBe(`planos/${PLANO}/${ID}.jpg`);
  });

  it('solo acepta claves generadas para ese mismo plano', () => {
    expect(esClaveImagenDelPlano(`planos/${PLANO}/${ID}.png`, PLANO)).toBe(true);
    expect(esClaveImagenDelPlano(`planos/${PLANO}/${ID}.jpg`, PLANO)).toBe(true);
    expect(esClaveImagenDelPlano(`planos/${ID}/${ID}.png`, PLANO)).toBe(false);
    expect(esClaveImagenDelPlano(`planos/${PLANO}/../${ID}.png`, PLANO)).toBe(false);
    expect(esClaveImagenDelPlano(`planos/${PLANO}/${ID}.gif`, PLANO)).toBe(false);
    expect(esClaveImagenDelPlano(`insumos/fichas/${ID}.pdf`, PLANO)).toBe(false);
  });
});

describe('tipoPorFirma', () => {
  it('reconoce PNG y JPEG por sus primeros bytes, no por la extensión', () => {
    expect(tipoPorFirma(PNG)).toBe('image/png');
    expect(tipoPorFirma(JPEG)).toBe('image/jpeg');
  });

  it('cualquier otro contenido no es una imagen admitida', () => {
    expect(tipoPorFirma(new TextEncoder().encode('%PDF-1.7'))).toBeNull();
    expect(tipoPorFirma(Uint8Array.from([0x47, 0x49, 0x46, 0x38]))).toBeNull();
    expect(tipoPorFirma(new Uint8Array())).toBeNull();
  });
});

describe('versionParaFecha', () => {
  const versiones = [
    { version: 1, vigenteDesde: '2026-03-10' },
    { version: 2, vigenteDesde: '2026-06-01' },
    { version: 3, vigenteDesde: '2026-06-01' },
  ];

  it('una visita se ve con la última imagen subida hasta el día de la visita', () => {
    expect(versionParaFecha(versiones, '2026-04-01')).toBe(1);
    expect(versionParaFecha(versiones, '2026-06-01')).toBe(3);
    expect(versionParaFecha(versiones, '2026-12-01')).toBe(3);
  });

  it('las visitas anteriores a la primera imagen se ven con la primera (antes no había imagen que conservar)', () => {
    expect(versionParaFecha(versiones, '2026-01-01')).toBe(1);
  });

  it('sin imagen no hay versión', () => {
    expect(versionParaFecha([], '2026-01-01')).toBeNull();
  });
});

describe('ubicacionesParaVersion', () => {
  const A = 'estacion-a';
  const B = 'estacion-b';
  const C = 'estacion-c';
  const D = 'estacion-d';
  const en = (estacionId: string, x: number, y = x) => ({ estacionId, posicion: { x, y } });
  const versiones = [
    { version: 1, ubicaciones: [en(A, 0.1), en(D, 0.15)] },
    { version: 2, ubicaciones: [en(A, 0.2), en(B, 0.25)] },
    { version: 3, ubicaciones: [en(B, 0.3), en(C, 0.35)] },
  ];

  it('usa las ubicaciones propias de la versión, sin marcarlas como heredadas', () => {
    const resultado = ubicacionesParaVersion(2, versiones);
    expect(resultado.find((u) => u.estacionId === A)).toEqual(en(A, 0.2));
    expect(resultado.find((u) => u.estacionId === B)).toEqual(en(B, 0.25));
  });

  it('una estación sin ubicación en la versión toma la de la versión posterior más cercana que la tenga', () => {
    expect(ubicacionesParaVersion(1, versiones)).toEqual([
      en(A, 0.1),
      en(D, 0.15),
      { ...en(B, 0.25), posicionHeredada: true },
      { ...en(C, 0.35), posicionHeredada: true },
    ]);
  });

  it('si ninguna versión posterior la tiene, toma la de la anterior más cercana', () => {
    expect(ubicacionesParaVersion(3, versiones)).toEqual([
      en(B, 0.3),
      en(C, 0.35),
      { ...en(A, 0.2), posicionHeredada: true },
      { ...en(D, 0.15), posicionHeredada: true },
    ]);
  });

  it('no depende del orden en que llegan las versiones', () => {
    expect(ubicacionesParaVersion(1, [...versiones].reverse())).toEqual(ubicacionesParaVersion(1, versiones));
  });

  it('sin ubicaciones en ninguna versión no hay nada que ubicar', () => {
    expect(ubicacionesParaVersion(1, [{ version: 1, ubicaciones: [] }])).toEqual([]);
  });

  it('no modifica las ubicaciones guardadas de ninguna versión', () => {
    const copia = structuredClone(versiones);
    const resultado = ubicacionesParaVersion(1, versiones);
    resultado[0].posicion.x = 0.99;
    expect(versiones).toEqual(copia);
  });
});
