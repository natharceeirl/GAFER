-- 042_catalogo_distritos
-- Lista de distritos que se ofrece al registrar una sede: los 29 de la provincia de Arequipa. Es un catálogo de texto
-- más (§7.7), así que se amplía desde el formulario de la sede o en Mantenimiento.
-- Las sedes guardan el distrito como texto: las ya registradas no cambian aunque su distrito no esté en la lista.
-- Idempotente: el migrador reaplica todas las migraciones en orden; la semilla no pisa lo editado.

INSERT INTO catalogos_texto (id, titulo, items, solo_administrador)
VALUES
('distritos', 'Distritos', '[
  "Alto Selva Alegre",
  "Arequipa",
  "Cayma",
  "Cerro Colorado",
  "Characato",
  "Chiguata",
  "Jacobo Hunter",
  "José Luis Bustamante y Rivero",
  "La Joya",
  "Mariano Melgar",
  "Miraflores",
  "Mollebaya",
  "Paucarpata",
  "Pocsi",
  "Polobaya",
  "Quequeña",
  "Sabandía",
  "Sachaca",
  "San Juan de Siguas",
  "San Juan de Tarucani",
  "Santa Isabel de Siguas",
  "Santa Rita de Siguas",
  "Socabaya",
  "Tiabaya",
  "Uchumayo",
  "Vítor",
  "Yanahuara",
  "Yarabamba",
  "Yura"
]'::jsonb, false)
ON CONFLICT (id) DO NOTHING;
