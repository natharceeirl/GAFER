import { describe, it, expect } from 'vitest';
import type { Plano } from '@gafer/contracts';
import type { DatosPlanoMapa, PlanoMapa } from './mapa-murino.service';
import { aMarco, contornoDelPlano, desdeMarco, estadoImagenPlano, marcoDelPlano } from './mapa-marco';
import { textoEstadoImagen, TEXTO_PLANO_SIN_FOTO } from '../ui/drt/texto-imagen-plano';

const RECTANGULO = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 60 },
  { x: 0, y: 60 },
];

function plano(extra: Partial<Plano> = {}, local?: PlanoMapa['local']): PlanoMapa {
  const servidor = { id: 'p1', proyectoId: 'x', nombre: 'Nave', puntos: RECTANGULO, cerrado: true, imagen: null, ...extra } as Plano;
  return { id: 'p1', nombre: 'Nave', servidor, local, pendiente: false };
}

const datos = (extra: Partial<DatosPlanoMapa> = {}): DatosPlanoMapa => ({ imagenUri: null, estaciones: [], desactualizado: false, ...extra });
const IMAGEN = { version: 1, url: 'u', contentType: 'image/jpeg', vigenteDesde: '2026-11-01', ubicaciones: [] } as Plano['imagen'];

describe('plano sin foto: contorno y marco', () => {
  it('el contorno de cuadrícula pasa al espacio 0..1 y exige 3 puntos', () => {
    expect(contornoDelPlano(plano())).toEqual([
      { x: 0, y: 0 },
      { x: 0.1, y: 0 },
      { x: 0.1, y: 0.06 },
      { x: 0, y: 0.06 },
    ]);
    expect(contornoDelPlano(plano({ puntos: RECTANGULO.slice(0, 2) }))).toBeNull();
    expect(contornoDelPlano({})).toBeNull();
  });

  it('el marco envuelve el contorno con margen y proyecta ida y vuelta', () => {
    const marco = marcoDelPlano(plano(), datos())!;
    expect(marco.ancho).toBeCloseTo(0.12, 10);
    expect(marco.alto).toBeCloseTo(0.08, 10);
    const centro = aMarco({ x: 0.05, y: 0.03 }, marco);
    expect(centro.x).toBeCloseTo(0.5, 10);
    expect(centro.y).toBeCloseTo(0.5, 10);
    const vuelta = desdeMarco(centro, marco);
    expect(vuelta.x).toBeCloseTo(0.05, 10);
    expect(vuelta.y).toBeCloseTo(0.03, 10);
  });

  it('el marco incluye las estaciones ya ubicadas fuera del contorno y desdeMarco no sale de 0..1', () => {
    const e = { estacionId: 'e', numero: 1, posicion: { x: 0.5, y: 0.5 } } as DatosPlanoMapa['estaciones'][number];
    const marco = marcoDelPlano(plano(), datos({ estaciones: [e] }))!;
    expect(marco.x + marco.ancho).toBeGreaterThan(0.5);
    expect(desdeMarco({ x: 5, y: -5 }, marco)).toEqual({ x: 1, y: 0 });
  });

  it('con imagen (servidor, local o descargada) no hay marco', () => {
    expect(marcoDelPlano(plano({ imagen: IMAGEN }), datos())).toBeNull();
    expect(marcoDelPlano(plano(), datos({ imagenUri: 'file:///a.jpg' }))).toBeNull();
    expect(marcoDelPlano(plano({}, { id: 'p1' } as PlanoMapa['local']), datos())).toBeNull();
  });
});

describe('aviso de la base del plano', () => {
  it('sin foto pero con contorno no avisa nada (se dibuja el contorno)', () => {
    expect(estadoImagenPlano(plano(), datos(), false)).toBe('con-contorno');
    expect(textoEstadoImagen('con-contorno')).toBeNull();
  });

  it('sin foto ni contorno pide tomar una con ＋ Plano', () => {
    const estado = estadoImagenPlano(plano({ puntos: [] }), datos(), false);
    expect(estado).toBe('sin-foto');
    expect(textoEstadoImagen(estado)).toBe(TEXTO_PLANO_SIN_FOTO);
    expect(TEXTO_PLANO_SIN_FOTO).toBe('Este plano no tiene foto. Tome una con ＋ Plano.');
  });

  it('"sin conexión" solo si hay una imagen que no se pudo descargar', () => {
    expect(estadoImagenPlano(plano({ imagen: IMAGEN }), datos(), false)).toBe('sin-conexion');
    expect(textoEstadoImagen('sin-conexion')).toContain('sin conexión');
    expect(estadoImagenPlano(plano({ imagen: IMAGEN }), datos(), true)).toBe('cargando');
    expect(estadoImagenPlano(plano({ imagen: IMAGEN }), datos({ imagenUri: 'file:///a.jpg' }), false)).toBe('con-imagen');
    expect(textoEstadoImagen('con-imagen')).toBeNull();
  });
});
