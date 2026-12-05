import { describe, it, expect } from 'vitest';
import { resolverApiUrl, URL_API_NO_CONFIGURADA } from './api-url';

describe('resolverApiUrl', () => {
  describe('sin URL configurada', () => {
    it.each([undefined, '', '   '])('falla con un motivo claro en release (%j)', (valor) => {
      const r = resolverApiUrl({ valor, esDesarrollo: false });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toMatch(/EXPO_PUBLIC_API_URL/);
    });

    it('falla también en desarrollo: no hay IP de respaldo escrita en el código', () => {
      const r = resolverApiUrl({ valor: undefined, esDesarrollo: true });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toMatch(/\.env/);
    });
  });

  describe('en release (APK de preview o producción)', () => {
    it('acepta una URL HTTPS y quita la barra final', () => {
      expect(resolverApiUrl({ valor: ' https://api.gafer.pe/ ', esDesarrollo: false })).toEqual({
        ok: true,
        url: 'https://api.gafer.pe',
      });
    });

    it('conserva puerto y ruta base', () => {
      expect(resolverApiUrl({ valor: 'https://gafer.pe:8443/backend//', esDesarrollo: false })).toEqual({
        ok: true,
        url: 'https://gafer.pe:8443/backend',
      });
    });

    it('rechaza HTTP: Android bloquea el tráfico sin cifrar en release', () => {
      const r = resolverApiUrl({ valor: 'http://192.168.18.205:3000', esDesarrollo: false });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toMatch(/HTTPS/);
    });

    it.each(['https://reemplazar-dominio-api.invalid', 'https://api.example', 'https://api.example.com'])(
      'rechaza el dominio de ejemplo sin reemplazar (%s)',
      (valor) => {
        const r = resolverApiUrl({ valor, esDesarrollo: false });
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.motivo).toMatch(/ejemplo/);
      },
    );
  });

  describe('en desarrollo', () => {
    it('acepta HTTP hacia la PC de desarrollo tal como está en el .env', () => {
      expect(resolverApiUrl({ valor: 'http://192.168.1.50:3000/', esDesarrollo: true })).toEqual({
        ok: true,
        url: 'http://192.168.1.50:3000',
      });
    });

    it('no reescribe 10.0.2.2 ni localhost a una IP fija', () => {
      expect(resolverApiUrl({ valor: 'http://10.0.2.2:3000', esDesarrollo: true })).toEqual({
        ok: true,
        url: 'http://10.0.2.2:3000',
      });
      expect(resolverApiUrl({ valor: 'http://localhost:3000', esDesarrollo: true })).toEqual({
        ok: true,
        url: 'http://localhost:3000',
      });
    });
  });

  it.each(['api.gafer.pe', 'ftp://api.gafer.pe', 'https://', 'https://api gafer.pe', 'https://usuario:clave@api.gafer.pe'])(
    'rechaza valores que no son una URL HTTP(S) válida (%s)',
    (valor) => {
      const r = resolverApiUrl({ valor, esDesarrollo: true });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toMatch(/no es una URL válida/);
    },
  );

  it('la URL de reemplazo para configuración inválida nunca resuelve (dominio .invalid)', () => {
    expect(URL_API_NO_CONFIGURADA).toMatch(/^https:\/\/[a-z0-9-]+\.invalid$/);
  });
});
