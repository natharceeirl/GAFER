import * as fs from 'fs';
import * as path from 'path';
import { ClaveNuevaSchema } from '@gafer/contracts';
import { verificarClave } from '../../auth/domain/clave-hash';
import { CredencialDemo, formatearCredenciales, generarClaveDemo, leerClaveUnica } from './claves-demo';

describe('Claves de los usuarios de ejemplo', () => {
  jest.setTimeout(25000);
  it('se generan al azar, con al menos 16 caracteres y aptas para la política de claves', () => {
    const claves = Array.from({ length: 500 }, () => generarClaveDemo());

    for (const clave of claves) {
      expect(clave.length).toBeGreaterThanOrEqual(16);
      expect(ClaveNuevaSchema.safeParse(clave).success).toBe(true);
      expect(clave).toMatch(/^[A-Za-z0-9_-]+$/);
    }
    expect(new Set(claves).size).toBe(claves.length);
  });

  it('el hash que guarda db:crear-usuario verifica la clave generada (mismo algoritmo, sin duplicarlo)', async () => {
    const { crearOActualizarUsuario } = await import('../crear-usuario');
    const clave = generarClaveDemo();
    const guardado: Array<Record<string, unknown>> = [];
    const db = {
      selectFrom: () => ({ selectAll: () => ({ where: () => ({ executeTakeFirst: async () => undefined }) }) }),
      insertInto: () => ({
        values: (valores: Record<string, unknown>) => {
          guardado.push(valores);
          return { returning: () => ({ executeTakeFirstOrThrow: async () => ({ id: 'x', usuario: 'ADMIN', cargo: 'ADMINISTRADOR', estado: 'ACTIVO' }) }) };
        },
      }),
    };

    await crearOActualizarUsuario(db as never, {
      usuario: 'admin',
      cargo: 'ADMINISTRADOR',
      dni: '43218765',
      nombres: 'Marco Antonio',
      apellidos: 'Quispe Huamán',
      telefono: '987412365',
      clave,
    });

    expect(await verificarClave(clave, guardado[0].clave_hash as string)).toBe(true);
  });

  describe('clave única GAFER_SEED_CLAVE', () => {
    it('sin la variable devuelve undefined (se conservan las claves al azar)', () => {
      expect(leerClaveUnica({})).toBeUndefined();
    });

    it('acepta una clave legible que cumple la política (12 a 128 caracteres)', () => {
      expect(leerClaveUnica({ GAFER_SEED_CLAVE: 'Gafer2026Prueba' })).toBe('Gafer2026Prueba');
    });

    it('rechaza con un mensaje claro una clave de menos de 12 caracteres o vacía', () => {
      expect(() => leerClaveUnica({ GAFER_SEED_CLAVE: 'corta' })).toThrow(/GAFER_SEED_CLAVE no es válida.*12 caracteres/);
      expect(() => leerClaveUnica({ GAFER_SEED_CLAVE: '' })).toThrow(/GAFER_SEED_CLAVE no es válida/);
    });
  });

  it('la tabla impresa lista usuario, cargo y clave, y avisa que se muestra una sola vez', () => {
    const credenciales: CredencialDemo[] = [
      { usuario: 'admin', cargo: 'ADMINISTRADOR', clave: 'clave-uno-generada-0001', motivo: 'creado' },
      { usuario: 'supervisor', cargo: 'SUPERVISOR', clave: 'clave-dos-generada-0002', motivo: 'regenerada' },
    ];

    const tabla = formatearCredenciales(credenciales);

    expect(tabla).toContain('admin');
    expect(tabla).toContain('ADMINISTRADOR');
    expect(tabla).toContain('clave-uno-generada-0001');
    expect(tabla).toContain('supervisor');
    expect(tabla).toMatch(/una sola vez/i);
    expect(tabla).toMatch(/TECNICO_OPERADOR.*(móvil|mobile)|(móvil|mobile).*TECNICO_OPERADOR/is);
  });

  it('no hay ninguna clave ni contraseña escrita en los archivos del seed ni en el comando', () => {
    const carpeta = __dirname;
    const archivos = fs
      .readdirSync(carpeta)
      .filter((nombre) => nombre.endsWith('.ts') && !nombre.endsWith('.spec.ts'))
      .map((nombre) => path.join(carpeta, nombre));
    expect(archivos.length).toBeGreaterThanOrEqual(5);

    const asignacionLiteral = /\b(clave|password|passwd|contrasena|contraseña|secret|secreto|token)\w*\s*[:=]\s*['"`][^'"`]+['"`]/i;
    for (const archivo of archivos) {
      const contenido = fs.readFileSync(archivo, 'utf-8');
      expect({ archivo: path.basename(archivo), asignacion: asignacionLiteral.exec(contenido)?.[0] }).toEqual({
        archivo: path.basename(archivo),
        asignacion: undefined,
      });
      expect({ archivo: path.basename(archivo), hash: /scrypt\$\d+\$/.test(contenido) }).toEqual({
        archivo: path.basename(archivo),
        hash: false,
      });
    }
  });
});
