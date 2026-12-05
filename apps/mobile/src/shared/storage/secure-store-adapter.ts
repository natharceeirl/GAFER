/**
 * secure-store-adapter.ts
 * Adaptador de almacenamiento clave-valor cifrado sobre `expo-secure-store` (Keychain / Keystore).
 * Cumple la interfaz StorageAdapter para persistir la sesión de autenticación en dispositivos nativos.
 */

import { StorageAdapter } from './storage-adapter';

export interface ExpoSecureStoreModuleLike {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

const SECURESTORE_KEY_REGEX = /^[A-Za-z0-9._-]+$/;

/**
 * Normaliza claves al conjunto permitido por expo-secure-store:
 * caracteres alfanuméricos, ".", "-" y "_".
 */
export function normalizarClaveSecureStore(key: string): string {
  if (!key || key.trim().length === 0) {
    throw new Error('La clave de SecureStore no puede estar vacía.');
  }
  if (SECURESTORE_KEY_REGEX.test(key)) {
    return key;
  }
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

function cargarModuloExpoSecureStore(): ExpoSecureStoreModuleLike {
  // Referencia estática literal obligatoria para que Metro incluya expo-secure-store en el bundle nativo.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-secure-store') as ExpoSecureStoreModuleLike;
}

export class SecureStoreStorageAdapter implements StorageAdapter {
  private secureStore: ExpoSecureStoreModuleLike | null;

  constructor(secureStore?: ExpoSecureStoreModuleLike) {
    this.secureStore = secureStore ?? null;
  }

  private obtenerModulo(): ExpoSecureStoreModuleLike {
    if (!this.secureStore) {
      this.secureStore = cargarModuloExpoSecureStore();
    }
    return this.secureStore;
  }

  async getItem(key: string): Promise<string | null> {
    const claveValida = normalizarClaveSecureStore(key);
    return this.obtenerModulo().getItemAsync(claveValida);
  }

  async setItem(key: string, value: string): Promise<void> {
    const claveValida = normalizarClaveSecureStore(key);
    await this.obtenerModulo().setItemAsync(claveValida, value);
  }

  async removeItem(key: string): Promise<void> {
    const claveValida = normalizarClaveSecureStore(key);
    await this.obtenerModulo().deleteItemAsync(claveValida);
  }
}
