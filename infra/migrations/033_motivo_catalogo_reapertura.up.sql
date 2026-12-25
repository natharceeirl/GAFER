-- 033_motivo_catalogo_reapertura
-- Spec §7.7: "Motivos de modificación (Administrador): razones predefinidas para justificar cambios post-cierre". La
-- reapertura de un documento aprobado elige un motivo del catálogo (y un detalle opcional). La transición guarda el
-- motivo predefinido aparte; `motivo` sigue llevando el texto completo que se muestra en el historial.
-- Agregar la columna no toca filas: el historial sigue siendo de solo inserción (migración 030).
-- Idempotente: el migrador reaplica todas las migraciones en orden.

ALTER TABLE documentos_transiciones ADD COLUMN IF NOT EXISTS motivo_catalogo VARCHAR(200);
