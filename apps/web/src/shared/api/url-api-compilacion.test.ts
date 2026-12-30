import { describe, expect, it } from 'vitest';
import { problemaUrlApi } from './url-api-compilacion';

describe('problemaUrlApi (compilación de producción)', () => {
  it.each([true, false])('falla si nadie definió VITE_API_URL (Vercel: %s)', (enVercel) => {
    expect(problemaUrlApi({ url: undefined, enVercel })).toMatch(/Falta VITE_API_URL/);
  });

  it('acepta el valor vacío de las imágenes de infra/prod, pero no en Vercel', () => {
    expect(problemaUrlApi({ url: '', enVercel: false })).toBeNull();
    expect(problemaUrlApi({ url: '', enVercel: true })).toMatch(/está vacía/);
    expect(problemaUrlApi({ url: '  ', enVercel: true })).toMatch(/está vacía/);
  });

  it.each(['https://gafer.example.com', 'https://gafer.example.com/'])('acepta %s', (url) => {
    expect(problemaUrlApi({ url, enVercel: true })).toBeNull();
  });

  it('acepta la API local solo fuera de Vercel', () => {
    expect(problemaUrlApi({ url: 'http://localhost:3000', enVercel: false })).toBeNull();
    expect(problemaUrlApi({ url: 'http://localhost:3000', enVercel: true })).toMatch(/https:/);
    expect(problemaUrlApi({ url: 'https://127.0.0.1', enVercel: true })).toMatch(/pública/);
    expect(problemaUrlApi({ url: 'http://gafer.example.com', enVercel: true })).toMatch(/https:/);
  });

  it.each(['gafer.example.com', 'undefined', 'ftp://gafer.example.com', ' https://gafer.example.com', 'https://gafer.example.com?x=1'])(
    'rechaza «%s»',
    (url) => expect(problemaUrlApi({ url, enVercel: false })).toMatch(/no es una dirección válida/),
  );

  it('rechaza el sufijo /api, que la web agrega sola', () => {
    expect(problemaUrlApi({ url: 'https://gafer.example.com/api', enVercel: false })).toMatch(/no debe terminar en \/api/);
    expect(problemaUrlApi({ url: 'https://gafer.example.com/api/', enVercel: false })).toMatch(/no debe terminar en \/api/);
  });
});
