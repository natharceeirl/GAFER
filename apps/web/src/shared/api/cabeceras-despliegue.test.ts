import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = join(process.cwd(), '..', '..');
const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), 'utf8');

interface ReglaVercel { source: string; headers: { key: string; value: string }[] }

const reglas = (JSON.parse(leer('vercel.json')) as { headers: ReglaVercel[] }).headers;
const vercel = new Map(reglas.filter((r) => r.source === '/(.*)').flatMap((r) => r.headers.map((h) => [h.key, h.value] as const)));

describe('cabeceras de seguridad de la web', () => {
  it.each(['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy'])('Vercel envía %s igual que los dos Caddyfile', (cabecera) => {
    const valor = vercel.get(cabecera);
    expect(valor).toBeTruthy();
    for (const archivo of ['infra/prod/caddy/Caddyfile', 'infra/prod/caddy/Caddyfile.dokploy']) {
      expect(leer(archivo)).toContain(`${cabecera} "${valor}"`);
    }
  });

  // Los visores de PDF usan un iframe con una dirección blob:, que hereda la política de contenido de la página.
  it('no define una política de contenido que bloquee los visores de PDF ni las llamadas a la API y al almacenamiento', () => {
    expect([...vercel.keys()].map((k) => k.toLowerCase())).not.toContain('content-security-policy');
  });
});
