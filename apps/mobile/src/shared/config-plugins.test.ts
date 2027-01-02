import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import app from '../../app.json';

const requerir = createRequire(import.meta.url);
const { agregarCambios } = requerir('../../plugins/con-cambios-de-pantalla.js') as { agregarCambios: (actuales?: string) => string };

describe('Cambios de pantalla que la actividad maneja sola (H-030)', () => {
  it('agrega tamaño de letra, densidad e idioma a los de la plantilla, sin repetirlos', () => {
    const plantilla = 'keyboard|orientation|smallestScreenSize';
    const resultado = agregarCambios(plantilla);
    expect(resultado).toBe('keyboard|orientation|smallestScreenSize|fontScale|density|locale');
    expect(agregarCambios(resultado)).toBe(resultado);
  });

  it('la configuración de la app usa el complemento', () => {
    expect(app.expo.plugins).toContain('./plugins/con-cambios-de-pantalla');
  });
});
