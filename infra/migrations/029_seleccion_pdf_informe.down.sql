-- Volver a la regla de 023 solo es posible si ningún certificado se emitió con fechas ingresadas.
ALTER TABLE certificados_saneamiento DROP CONSTRAINT IF EXISTS ck_certificados_saneamiento_fechas;
ALTER TABLE certificados_saneamiento DROP CONSTRAINT IF EXISTS ck_certificados_saneamiento_vigencia;
ALTER TABLE certificados_saneamiento ADD CONSTRAINT ck_certificados_saneamiento_vigencia CHECK (vigente_hasta = fecha_servicio + vigencia_dias);
ALTER TABLE certificados_saneamiento DROP COLUMN IF EXISTS fecha_emision;
DROP TRIGGER IF EXISTS trg_documentos_seleccion_pdf_editable ON documentos_seleccion_pdf;
DROP FUNCTION IF EXISTS documentos_seleccion_pdf_editable();
DROP TABLE IF EXISTS documentos_seleccion_pdf;
