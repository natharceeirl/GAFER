-- 032_cliente_varios_personas_naturales
-- Spec §7.1: "Para personas naturales: código 12345678910 y serán creados bajo el cliente VARIOS". Las personas
-- naturales no se registran como cliente: cada una es una sede (proyecto) del cliente VARIOS, con su DNI.
--   * Cliente VARIOS predefinido (RUC reservado 12345678910, código corto VARIOS). Si ya existe uno con ese RUC o ese
--     código, no se toca.
--   * proyectos.dni_persona: DNI de 8 dígitos de la persona natural; un mismo DNI no se repite dentro de un cliente.
--     La regla "obligatorio en VARIOS, prohibido en los demás clientes" la aplica la API.
-- Idempotente: el migrador reaplica todas las migraciones en orden.

INSERT INTO clientes (razon_social, ruc, codigo_corto, direccion_fiscal, giro_negocio, contacto_nombre, contacto_cargo,
                      contacto_telefono, contacto_correo)
SELECT 'VARIOS (personas naturales)', '12345678910', 'VARIOS', 'Sin dirección fiscal: cada persona natural es una sede',
       'Personas naturales', 'Personas naturales', 'Titular de cada sede', '000000000', 'personas.naturales@varios.invalid'
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE ruc = '12345678910' OR codigo_corto = 'VARIOS');

ALTER TABLE proyectos ADD COLUMN IF NOT EXISTS dni_persona VARCHAR(8);
ALTER TABLE proyectos DROP CONSTRAINT IF EXISTS chk_proyectos_dni_persona;
ALTER TABLE proyectos ADD CONSTRAINT chk_proyectos_dni_persona CHECK (dni_persona IS NULL OR dni_persona ~ '^[0-9]{8}$');
CREATE UNIQUE INDEX IF NOT EXISTS uq_proyectos_cliente_dni_persona ON proyectos (cliente_id, dni_persona) WHERE dni_persona IS NOT NULL;
