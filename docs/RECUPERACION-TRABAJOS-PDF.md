# Recuperar trabajos de PDF después de una pérdida de Redis

1. Restablece Redis y confirma que la API informe `200` en `GET /api/health`. Verifica que el worker esté conectado a la misma cola y pueda acceder al almacenamiento de PDF.
2. Desde la raíz del repositorio, con la misma configuración de PostgreSQL y `REDIS_URL` que el API, cuenta primero los candidatos sin encolarlos.

   ```sh
   pnpm --filter @gafer/api exec ts-node -r tsconfig-paths/register src/scripts/reencolar-pdfs-pendientes.ts --dry-run
   ```

3. Una vez confirmada la pérdida de los trabajos, ejecuta el reencolado una sola vez por incidente. El umbral predeterminado es de 15 minutos y se puede modificar con `--minutos <N>`.

   ```sh
   pnpm --filter @gafer/api exec ts-node -r tsconfig-paths/register src/scripts/reencolar-pdfs-pendientes.ts --minutos 15
   ```

4. Comprueba que el worker procese los trabajos y que los PDF lleguen al estado `GENERADO`. Si el comando devuelve código `1`, revisa el resumen y corrige la causa. Antes de reintentar, deja que el worker consuma los trabajos ya aceptados y vuelve a ejecutar la simulación.

La selección usa `updated_at` y abarca documentos `APROBADO` o `ENVIADO` con un PDF solicitado en `PENDIENTE`, `ERROR` o `GENERANDO` y con `pdf_storage_key` nula. El comando solo escribe en la cola. Los números de documento, correlativos y archivos emitidos se conservan.
