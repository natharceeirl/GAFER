import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { describirAccion, identidadEntidad, NOMBRE_ACCION, NOMBRE_ENTIDAD, nombreAccion, nombreCampo, nombreEntidad } from './etiquetas';

const API = join(__dirname, '../../../../../api/src');

/** Archivos del API que escriben en `auditoria_eventos`, sin comentarios. */
const escritores = existsSync(API)
  ? readdirSync(API, { recursive: true, encoding: 'utf8' })
      .map((ruta) => ruta.replace(/\\/g, '/'))
      .filter((ruta) => ruta.endsWith('.ts') && !ruta.endsWith('.spec.ts') && !ruta.includes('shared/auditoria/'))
      .map((ruta) => ({ ruta, codigo: readFileSync(join(API, ruta), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '') }))
      .filter(({ codigo }) => /registrarEvento\(|insertInto\('auditoria_eventos'\)|registrarDiferencias\(/.test(codigo))
  : [];

/** Códigos en mayúsculas entre comillas en el valor de `accion`, en las constantes ACCION_* y en las llamadas a `auditar`. */
function accionesDe(codigo: string): string[] {
  // `persistirInspeccionAuditoria` escribe en la bitácora de la inspección, que no es este registro.
  const propio = codigo.replace(/persistirInspeccionAuditoria\(\{[\s\S]*?\n\s*\}\);/g, '');
  const trozos = [
    ...propio.matchAll(/\baccion(?::|\s*=)([^;]*?)(?:,\n|;|\n\s*\w+:)/g),
    ...propio.matchAll(/\bACCION_\w+\s*=([^;]*);/g),
    ...propio.matchAll(/(?<!async )\bauditar\(([^;]*?)\)[;,]/g),
  ].map((m) => m[1].replace(/[!=]== '\w+'/g, ''));
  return trozos.flatMap((t) => [...t.matchAll(/'([A-Z][A-Z0-9_]{3,})'/g)].map((m) => m[1]));
}

describe('nombres del registro de auditoría', () => {
  it('encuentra el código del API y cada archivo que registra eventos aporta sus acciones', () => {
    expect(escritores.length).toBeGreaterThan(20);
    const sinAcciones = escritores.filter(({ codigo }) => accionesDe(codigo).length === 0).map(({ ruta }) => ruta.split('/').at(-1));
    // Recibe la acción de quien lo llama (`ACCION_CORREGIR_CONTENIDO`, `ACCION_SELECCIONAR_CONTENIDO_PDF`).
    expect(sinAcciones).toEqual(['auditoria-diferencias-documento.ts']);
  });

  it('toda acción que registra el API tiene nombre, y no sobra ninguno', () => {
    const emitidas = new Set(escritores.flatMap(({ codigo }) => accionesDe(codigo)));
    expect([...emitidas].filter((a) => !(a in NOMBRE_ACCION)).sort()).toEqual([]);
    expect(Object.keys(NOMBRE_ACCION).filter((a) => !emitidas.has(a)).sort()).toEqual([]);
  });

  it('todo tipo de entidad que registra el API tiene nombre', () => {
    const emitidas = new Set(
      escritores.flatMap(({ codigo }) => [
        ...[...codigo.matchAll(/\bentidad:\s*'(\w+)'/g)].map((m) => m[1].toLowerCase()),
        ...[...codigo.matchAll(/auditar\(\s*usuario,\s*'\w+',\s*'(\w+)'/g)].map((m) => m[1].toLowerCase()),
      ]),
    );
    expect(emitidas.size).toBeGreaterThan(12);
    expect([...emitidas].filter((e) => !(e in NOMBRE_ENTIDAD))).toEqual([]);
  });

  it('un código desconocido se muestra legible', () => {
    expect(nombreAccion('NUEVA_ACCION')).toBe('Nueva accion');
    expect(nombreEntidad('cosa_nueva')).toBe('Cosa nueva');
    expect(nombreCampo('campoNuevo')).toBe('Campo nuevo');
    expect(nombreAccion('constructor')).toBe('Constructor');
  });

  it('los campos de un evento se nombran en español, también los de una corrección de documento', () => {
    expect(nombreCampo('razonSocial')).toBe('Razón social');
    expect(nombreCampo('insumos[0].lote')).toBe('Insumo 1: lote');
    // Una clave que es un dato no se altera.
    expect(nombreCampo('Roedores vivos')).toBe('Roedores vivos');
    expect(nombreCampo('9f1c2d3e-0000-4000-8000-000000000001')).toBe('9f1c2d3e-0000-4000-8000-000000000001');
  });

  it('un cambio de estado dice a cuál pasó el documento', () => {
    expect(describirAccion({ accion: 'TRANSICION', payloadNuevo: { estado: 'APROBADO' } })).toBe('Cambió el estado de un documento: Aprobado');
    expect(describirAccion({ accion: 'TRANSICION', payloadNuevo: null })).toBe('Cambió el estado de un documento');
    expect(describirAccion({ accion: 'CREAR_CLIENTE', payloadNuevo: { estado: 'ACTIVO' } })).toBe('Creó un cliente');
  });

  it('la entidad se reconoce por su nombre; si ya no existe, por un ID corto', () => {
    const base = { entidad: 'cliente', entidadId: '9f1c2d3e-0000-4000-8000-000000000001' };
    expect(identidadEntidad({ ...base, entidadNombre: 'Kappa' })).toBe('Kappa');
    expect(identidadEntidad({ ...base, entidadNombre: null })).toBe('ID 9f1c2d3e…');
    expect(identidadEntidad({ entidad: 'configuracion_sistema', entidadId: 'global', entidadNombre: null })).toBeNull();
  });
});
