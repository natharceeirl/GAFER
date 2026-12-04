import { describe, expect, it } from 'vitest';
import { avisoDelPlano } from './estado-plano';

const imagen = (ubicaciones: Record<string, { x: number; y: number }> = {}) => ({ ubicaciones });

describe('avisoDelPlano', () => {
  it('sin estaciones (sin visitas o con una visita vacía) avisa que todavía no tiene estaciones', () => {
    expect(avisoDelPlano({ estacionIds: [], imagen: null })).toBe('sin-estaciones');
    expect(avisoDelPlano({ estacionIds: [], imagen: imagen() })).toBe('sin-estaciones');
  });

  it('con estaciones y una imagen en la que ninguna está ubicada, sugiere ubicarlas', () => {
    expect(avisoDelPlano({ estacionIds: ['e1', 'e2'], imagen: imagen() })).toBe('sin-ubicar');
    expect(avisoDelPlano({ estacionIds: ['e1'], imagen: imagen({ otra: { x: 0.1, y: 0.1 } }) })).toBe('sin-ubicar');
  });

  it('con al menos una estación ubicada en la imagen no hay aviso', () => {
    expect(avisoDelPlano({ estacionIds: ['e1', 'e2'], imagen: imagen({ e2: { x: 0.5, y: 0.5 } }) })).toBeNull();
  });

  it('un plano sin imagen con estaciones se ve en la cuadrícula: no hay aviso', () => {
    expect(avisoDelPlano({ estacionIds: ['e1'], imagen: null })).toBeNull();
  });
});
