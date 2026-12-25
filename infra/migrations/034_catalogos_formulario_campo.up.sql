-- 034_catalogos_formulario_campo
-- Spec §4, §7.7 y §13: ningún texto del formulario de campo queda fijo en el código.
--  * Catálogos de texto nuevos (método de aplicación, estado general, nivel y tipo de infestación, causa de malas
--    condiciones de una estación) con los valores que la app traía escritos, para que nada cambie al migrar.
--  * Vínculos de hallazgos y acciones correctivas con tipos de servicio y hallazgos (§7.7.1, §7.7.2).
--  * Etiquetas editables de códigos fijos (presentación de insumo, tipo de equipo, tipo de cebo): el código sigue fijo
--    (restricciones de la base, reglas de negocio y apps instaladas); solo cambia el texto que se muestra.
-- La historia no cambia: lo elegido en campo se guarda como texto en el registro de la inspección, y las etiquetas de
-- los códigos se congelan en el snapshot al cerrar.
-- Idempotente: el migrador reaplica todas las migraciones en orden; las semillas no pisan lo editado.

ALTER TABLE catalogos_texto ADD COLUMN IF NOT EXISTS vinculos JSONB NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO catalogos_texto (id, titulo, items, solo_administrador)
VALUES
('metodos-aplicacion', 'Métodos de aplicación', '["Aspersión", "Nebulización", "Termonebulización", "Cebado", "Fumigación", "Gel", "Espolvoreo"]'::jsonb, false),
('estados-generales', 'Estado general del área', '["Bueno", "Regular", "Deficiente"]'::jsonb, false),
('niveles-infestacion', 'Niveles de infestación', '["Nulo", "Bajo", "Moderado", "Alto"]'::jsonb, false),
('tipos-infestacion', 'Tipos de infestación', '["Roedores", "Insectos rastreros", "Insectos voladores", "Aves", "Microorganismos"]'::jsonb, false),
('causas-malas-condiciones', 'Causas de malas condiciones de una estación', '["Agua", "Polvo", "Calor"]'::jsonb, false)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS catalogos_etiquetas (
    id VARCHAR(64) PRIMARY KEY,
    titulo VARCHAR(120) NOT NULL,
    -- [{ "codigo": "BLOQUE_5G", "etiqueta": "Bloque de 5 g" }, ...] en el orden en que se muestran.
    opciones JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO catalogos_etiquetas (id, titulo, opciones)
VALUES
('presentaciones-insumo', 'Presentaciones de insumo', '[
  {"codigo": "LIQUIDO", "etiqueta": "Líquido"}, {"codigo": "POLVO", "etiqueta": "Polvo"},
  {"codigo": "BLOQUE", "etiqueta": "Bloque"}, {"codigo": "SOBRE", "etiqueta": "Sobre"},
  {"codigo": "GEL", "etiqueta": "Gel"}, {"codigo": "OTRO", "etiqueta": "Otro"}]'::jsonb),
('tipos-equipo', 'Tipos de equipo', '[
  {"codigo": "FUMIGACION", "etiqueta": "Fumigación"}, {"codigo": "NEBULIZACION", "etiqueta": "Nebulización"},
  {"codigo": "ASPERSION", "etiqueta": "Aspersión"}, {"codigo": "LIMPIEZA", "etiqueta": "Limpieza"},
  {"codigo": "MEDICION", "etiqueta": "Medición"}, {"codigo": "PROTECCION", "etiqueta": "Protección"},
  {"codigo": "OTRO", "etiqueta": "Otro"}]'::jsonb),
('tipos-cebo', 'Tipos de cebo', '[
  {"codigo": "BLOQUE_5G", "etiqueta": "Bloque de 5 g"}, {"codigo": "BLOQUE_10G", "etiqueta": "Bloque de 10 g"},
  {"codigo": "PELLETS", "etiqueta": "Pellets"}, {"codigo": "PASTA", "etiqueta": "Pasta"},
  {"codigo": "LIQUIDO", "etiqueta": "Líquido"}, {"codigo": "NINGUNO", "etiqueta": "Ninguno"},
  {"codigo": "OTRO", "etiqueta": "Otro"}]'::jsonb)
ON CONFLICT (id) DO NOTHING;
