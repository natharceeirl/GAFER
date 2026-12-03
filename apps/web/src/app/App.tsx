import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './providers/query-client';
import { AppShell } from './AppShell';
import { AuditoriaProvider } from '../features/auditoria/model/auditoria-context';

/** Los estados compartidos viven por encima del login para que la demo recorra ambos roles. */
export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuditoriaProvider>
        <AppShell />
      </AuditoriaProvider>
    </QueryClientProvider>
  );
}
