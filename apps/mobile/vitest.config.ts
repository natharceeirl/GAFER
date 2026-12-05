import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const mock = (archivo: string) => fileURLToPath(new URL(`./src/test-utils/mocks/${archivo}`, import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
  },
  resolve: {
    // Módulos con JSI/worklets nativos: en Node se sustituyen por dobles del harness.
    alias: {
      '@shopify/react-native-skia': mock('react-native-skia.ts'),
      'react-native-reanimated': mock('react-native-reanimated.ts'),
      'lucide-react-native': mock('lucide-react-native.ts'),
    },
  },
});
