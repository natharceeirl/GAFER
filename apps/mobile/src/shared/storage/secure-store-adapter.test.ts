import { describe, it, expect, vi } from 'vitest';
import {
  SecureStoreStorageAdapter,
  ExpoSecureStoreModuleLike,
  normalizarClaveSecureStore,
} from './secure-store-adapter';
import {
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from '../../features/auth/model/use-auth-store';

function crearMockSecureStore(): {
  modulo: ExpoSecureStoreModuleLike;
  datos: Map<string, string>;
} {
  const datos = new Map<string, string>();
  const modulo: ExpoSecureStoreModuleLike = {
    getItemAsync: vi.fn(async (key: string) => datos.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      datos.set(key, value);
    }),
    deleteItemAsync: vi.fn(async (key: string) => {
      datos.delete(key);
    }),
  };
  return { modulo, datos };
}

describe('SecureStoreStorageAdapter', () => {
  it('mantiene sin cambios claves válidas de SecureStore (incluidas las claves de auth)', () => {
    expect(normalizarClaveSecureStore(TOKEN_STORAGE_KEY)).toBe('gafer_mobile_token_v1');
    expect(normalizarClaveSecureStore(USER_STORAGE_KEY)).toBe('gafer_mobile_user_v1');
    expect(normalizarClaveSecureStore('app.session-v2_key')).toBe('app.session-v2_key');
  });

  it('mapea caracteres no permitidos por SecureStore a guión bajo', () => {
    expect(normalizarClaveSecureStore('gafer:mobile/token@v1')).toBe('gafer_mobile_token_v1');
    expect(normalizarClaveSecureStore('clave con espacios!')).toBe('clave_con_espacios_');
  });

  it('rechaza claves vacías o solo espacios', () => {
    expect(() => normalizarClaveSecureStore('')).toThrow();
    expect(() => normalizarClaveSecureStore('   ')).toThrow();
  });

  it('guarda, lee y elimina valores delegando a expo-secure-store', async () => {
    const { modulo, datos } = crearMockSecureStore();
    const adapter = new SecureStoreStorageAdapter(modulo);

    expect(await adapter.getItem(TOKEN_STORAGE_KEY)).toBeNull();

    await adapter.setItem(TOKEN_STORAGE_KEY, 'jwt-abc-123');
    expect(modulo.setItemAsync).toHaveBeenCalledWith('gafer_mobile_token_v1', 'jwt-abc-123');
    expect(datos.get('gafer_mobile_token_v1')).toBe('jwt-abc-123');

    const valor = await adapter.getItem(TOKEN_STORAGE_KEY);
    expect(valor).toBe('jwt-abc-123');
    expect(modulo.getItemAsync).toHaveBeenCalledWith('gafer_mobile_token_v1');

    await adapter.removeItem(TOKEN_STORAGE_KEY);
    expect(modulo.deleteItemAsync).toHaveBeenCalledWith('gafer_mobile_token_v1');
    expect(await adapter.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('normaliza claves con caracteres inválidos al leer, escribir y eliminar', async () => {
    const { modulo } = crearMockSecureStore();
    const adapter = new SecureStoreStorageAdapter(modulo);

    await adapter.setItem('gafer:sesion/actual', 'valor-1');
    expect(modulo.setItemAsync).toHaveBeenCalledWith('gafer_sesion_actual', 'valor-1');

    expect(await adapter.getItem('gafer:sesion/actual')).toBe('valor-1');
    expect(modulo.getItemAsync).toHaveBeenCalledWith('gafer_sesion_actual');

    await adapter.removeItem('gafer:sesion/actual');
    expect(modulo.deleteItemAsync).toHaveBeenCalledWith('gafer_sesion_actual');
  });
});
