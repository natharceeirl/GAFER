/**
 * datos-demo.ts
 * Datos de prueba para la demo H1 y el entorno de QA (GAF-94). Son ficticios (razones sociales, personas, registros y
 * direcciones inventados con apariencia realista): no corresponden a clientes, sedes, equipos ni insumos reales de GAFER. Este archivo es la fuente de verdad del seed y de su limpieza:
 * `db:seed:demo --limpiar` borra únicamente lo que se declara aquí, por sus claves naturales.
 *
 * Claves naturales (con ellas el seed es idempotente y la limpieza sabe qué filas son suyas):
 *   cliente → codigoCorto y RUC · sede → cliente + nombre · servicio → sede + tipo
 *   insumo → registroDigesa y nombre comercial · equipo → codigoInterno (EQ-001…) · persona → DNI + usuario
 * Ya no hay prefijos "DEMO": `--limpiar` y `seed-operacion-demo` reconocen las filas del seed por estas mismas claves
 * declaradas aquí (ver `CODIGOS_CLIENTE_DEMO` y `NOMBRES_INSUMO_DEMO`), no por un patrón en el texto.
 *
 * Este archivo no guarda contraseñas ni claves; `db:seed:demo` las genera al azar (o usa GAFER_SEED_CLAVE) y las imprime una vez.
 *
 * Historial de versiones
 *   v1.0  2026-10-08  ihuayhuam  Creación del archivo (GAF-94).
 *   v1.1  2026-12-05  csalhuaa   Datos realistas: sin textos "demo"/"ejemplo" visibles.
 */
import type {
  CatalogoTextoId,
  ClienteRegistro,
  DirectorTecnico,
  EquipoRegistro,
  FrecuenciaServicio,
  InsumoRegistro,
  PersonalRegistro,
  ProyectoRegistro,
  TipoServicio,
} from '@gafer/contracts';

export type SedeDemo = Omit<ProyectoRegistro, 'clienteId'> & { clienteCodigo: string };

/** Servicio de una sede; insumos y equipos se refieren por su clave natural y la siembra los traduce a ids. */
export interface ServicioDemo {
  clienteCodigo: string;
  sede: string;
  tipoServicio: TipoServicio;
  frecuencia: FrecuenciaServicio;
  areaTotalM2: number;
  areaTratarM2: number;
  /** Registros DIGESA (claves naturales) de los insumos autorizados. */
  insumos: string[];
  /** Códigos internos de los equipos autorizados. */
  equipos: string[];
  /** Dosis referencial por registro DIGESA del insumo. */
  dosisReferencial: Record<string, string>;
  requiereCertificado: boolean;
  vigenciaDias: number | null;
}

export type PersonalDemo = PersonalRegistro & { usuario: string };

export interface DatosDemo {
  clientes: ClienteRegistro[];
  sedes: SedeDemo[];
  servicios: ServicioDemo[];
  insumos: InsumoRegistro[];
  equipos: EquipoRegistro[];
  personal: PersonalDemo[];
  /** Textos que se AGREGAN a los catálogos que ya siembran las migraciones (no los reemplazan). */
  catalogos: Partial<Record<CatalogoTextoId, string[]>>;
  directorTecnico: DirectorTecnico;
}

const PROVEEDOR = 'Distribuidora Química Andina S.A.C.';

/** Registros sanitarios DIGESA (formato PSP-NNNN-AAAA), uno por insumo y en el mismo orden de `INSUMOS`. */
const REGISTROS_DIGESA = [
  'PSP-1873-2024',
  'PSP-0455-2022',
  'PSP-0467-2022',
  'PSP-0621-2021',
  'PSP-1190-2023',
  'PSP-0338-2021',
  'PSP-0902-2023',
  'PSP-1544-2024',
  'PSP-0716-2022',
  'PSP-1027-2023',
  'PSP-1261-2024',
  'PSP-0589-2022',
];

function insumo(
  n: number,
  nombreComercial: string,
  principioActivo: string,
  presentacion: InsumoRegistro['presentacion'],
  unidadMedida: InsumoRegistro['unidadMedida'],
  concentracion: string,
  dosisEstandar: string,
): InsumoRegistro {
  const registro = REGISTROS_DIGESA[n - 1];
  return {
    nombreComercial,
    principioActivo,
    presentacion,
    unidadMedida,
    registroDigesa: registro,
    concentracion,
    dosisEstandar,
    fichaTecnicaKey: `demo/insumos/${registro}/ficha-tecnica.pdf`,
    hojaMsdsKey: `demo/insumos/${registro}/hoja-msds.pdf`,
    resolucionKey: `demo/insumos/${registro}/resolucion.pdf`,
    proveedor: PROVEEDOR,
  };
}

/**
 * Ficha técnica ficticia de dos insumos: una con el registro vigente y otra con el registro vencido,
 * para ver el aviso de vigencia en Mantenimiento. No copia datos de ninguna ficha real.
 */
const FICHA_CIPER: Partial<InsumoRegistro> = {
  resolucionRegistro: 'R.D. N° 1873-2024/DCEA/DIGESA',
  fechaVencimientoRegistro: '2029-03-31',
  categoriaToxicologica: 'II',
  antidoto: 'Sin antídoto específico; tratamiento sintomático.',
  periodoReingreso: '2 a 4 horas',
  ingredientesActivos: [{ nombre: 'Cipermetrina', concentracion: '25 % p/v' }],
  formulacion: 'Concentrado emulsionable (EC)',
  grupoQuimico: 'Piretroide',
  modoAccion: 'IRAC 3A',
  claseUso: 'Insecticida de uso industrial y salud pública',
  titularRegistro: 'Industrias Químicas Santa Fe S.A.',
  presentacionesComerciales: ['1 L', '4 L'],
};

const FICHA_DELTA: Partial<InsumoRegistro> = {
  resolucionRegistro: 'R.D. N° 0621-2021/DCEA/DIGESA',
  fechaVencimientoRegistro: '2026-01-15',
  categoriaToxicologica: 'III',
  antidoto: 'Sin antídoto específico; tratamiento sintomático.',
  periodoReingreso: '4 horas',
  ingredientesActivos: [{ nombre: 'Deltametrina', concentracion: '5 % p/p' }],
  formulacion: 'Polvo mojable (WP)',
  grupoQuimico: 'Piretroide',
  presentacionesComerciales: ['500 g', '1 kg'],
};

const INSUMOS: InsumoRegistro[] = [
  { ...insumo(1, 'Cipermax 25 EC', 'Cipermetrina', 'LIQUIDO', 'L', '25 % p/v', '10 ml por litro de agua'), ...FICHA_CIPER },
  insumo(2, 'Brodistop Bloque', 'Brodifacoum', 'BLOQUE', 'BLOQUE', '0.005 %', '1 bloque (20 g) por estación'),
  insumo(3, 'Bromatox Bloque', 'Bromadiolona', 'BLOQUE', 'BLOQUE', '0.005 %', '1 bloque (20 g) por estación'),
  { ...insumo(4, 'Deltaprot PM 5', 'Deltametrina', 'POLVO', 'KG', '5 % p/p', '2 g por litro de agua'), ...FICHA_DELTA },
  insumo(5, 'Cucaguard Gel', 'Imidacloprid', 'GEL', 'G', '2.15 % p/p', '1 g por punto de aplicación'),
  insumo(6, 'Hipoclor 5', 'Hipoclorito de sodio', 'LIQUIDO', 'L', '5 % p/v', '5 ml por litro de agua'),
  insumo(7, 'Quatsan 10', 'Cloruro de didecildimetilamonio', 'LIQUIDO', 'L', '10 % p/v', '5 ml por litro de agua'),
  insumo(8, 'Lambdaprot 10 CS', 'Lambda-cihalotrina', 'LIQUIDO', 'ML', '10 % p/v', '4 ml por litro de agua'),
  insumo(9, 'Formigel Plus', 'Fipronil', 'GEL', 'G', '0.05 % p/p', '0.5 g por punto de aplicación'),
  insumo(10, 'Oxidesin 50', 'Peróxido de hidrógeno', 'LIQUIDO', 'L', '50 % p/v', '20 ml por litro de agua'),
  insumo(11, 'Enzigrasa Bio', 'Consorcio enzimático de Bacillus spp.', 'POLVO', 'KG', '1 x 10^9 UFC/g', '50 g por m³ de agua residual'),
  insumo(12, 'Bactilarv Bti', 'Bacillus thuringiensis israelensis', 'SOBRE', 'SOBRE', '1200 UTI/mg', '1 sobre por 20 m² de agua estancada'),
];

const [CIPER, BRODI, BROMA, DELTA, IMIDA, HIPO, CUAT, LAMBDA, FIPRO, PEROX, ENZIM, BTI] = INSUMOS.map(
  (i) => i.registroDigesa,
);

function equipo(
  n: number,
  nombre: string,
  tipo: EquipoRegistro['tipo'],
  marcaModelo: string,
  estadoOperativo: NonNullable<EquipoRegistro['estadoOperativo']>,
  fechas: { adquisicion: string; ultimo: string; proximo: string },
): EquipoRegistro {
  return {
    codigoInterno: `EQ-${String(n).padStart(3, '0')}`,
    nombre,
    tipo,
    marcaModelo,
    estadoOperativo,
    fechaAdquisicion: fechas.adquisicion,
    ultimoMantenimiento: fechas.ultimo,
    proximoMantenimiento: fechas.proximo,
  };
}

const EQUIPOS: EquipoRegistro[] = [
  equipo(1, 'Motomochila fumigadora 20 L', 'FUMIGACION', 'Fumitec MF-20', 'OPERATIVO', { adquisicion: '2024-03-15', ultimo: '2026-08-20', proximo: '2026-11-20' }),
  equipo(2, 'Nebulizador ULV portátil', 'NEBULIZACION', 'Nebutec ULV-100', 'OPERATIVO', { adquisicion: '2024-05-10', ultimo: '2026-07-15', proximo: '2026-10-15' }),
  equipo(3, 'Aspersora manual 10 L', 'ASPERSION', 'Sprayco AM-10', 'OPERATIVO', { adquisicion: '2023-11-02', ultimo: '2026-06-30', proximo: '2026-12-30' }),
  equipo(4, 'Aspersora manual 20 L', 'ASPERSION', 'Sprayco AM-20', 'OPERATIVO', { adquisicion: '2023-11-02', ultimo: '2026-06-30', proximo: '2026-12-30' }),
  equipo(5, 'Hidrolavadora industrial', 'LIMPIEZA', 'Hydroclean HL-2500', 'OPERATIVO', { adquisicion: '2025-01-20', ultimo: '2026-09-01', proximo: '2027-03-01' }),
  equipo(6, 'Aspiradora industrial de sólidos y líquidos', 'LIMPIEZA', 'Vacuflex AS-80', 'FUERA_SERVICIO', { adquisicion: '2022-08-12', ultimo: '2026-02-10', proximo: '2026-08-10' }),
  equipo(7, 'Bomba de succión de lodos', 'LIMPIEZA', 'Vacuflex BL-300', 'OPERATIVO', { adquisicion: '2024-09-05', ultimo: '2026-08-05', proximo: '2027-02-05' }),
  equipo(8, 'Termohigrómetro digital', 'MEDICION', 'Medigral TH-10', 'OPERATIVO', { adquisicion: '2025-06-18', ultimo: '2026-06-18', proximo: '2027-06-18' }),
  equipo(9, 'Medidor de cloro residual', 'MEDICION', 'Hidroquim MC-5', 'MANTENIMIENTO', { adquisicion: '2025-02-14', ultimo: '2026-09-25', proximo: '2026-12-25' }),
  equipo(10, 'Kit de protección personal (respirador, guantes y lentes)', 'PROTECCION', 'Safetyline KP-1', 'OPERATIVO', { adquisicion: '2025-03-03', ultimo: '2026-09-03', proximo: '2027-03-03' }),
  equipo(11, 'Cámara de inspección de tuberías', 'OTRO', 'Inspecta CT-20', 'OPERATIVO', { adquisicion: '2025-10-27', ultimo: '2026-04-27', proximo: '2026-10-27' }),
];

const [MOTOMOCHILA, NEBULIZADOR, ASPERSORA_10, ASPERSORA_20, HIDROLAVADORA, , BOMBA_LODOS, TERMOHIGROMETRO, MEDIDOR_CLORO, KIT_EPP, CAMARA] =
  EQUIPOS.map((e) => e.codigoInterno);

function dosisDe(registros: string[]): Record<string, string> {
  return Object.fromEntries(
    registros.map((registro) => [registro, INSUMOS.find((i) => i.registroDigesa === registro)?.dosisEstandar ?? '']),
  );
}

interface RecursosServicio {
  insumos?: string[];
  equipos?: string[];
  /** Si el servicio emite certificado, su vigencia en días. */
  certificadoDias?: number;
}

function servicio(
  clienteCodigo: string,
  sede: string,
  tipoServicio: TipoServicio,
  frecuencia: FrecuenciaServicio,
  areaTotalM2: number,
  areaTratarM2: number,
  recursos: RecursosServicio = {},
): ServicioDemo {
  const insumos = recursos.insumos ?? [];
  return {
    clienteCodigo,
    sede,
    tipoServicio,
    frecuencia,
    areaTotalM2,
    areaTratarM2,
    insumos,
    equipos: recursos.equipos ?? [],
    dosisReferencial: dosisDe(insumos),
    requiereCertificado: recursos.certificadoDias !== undefined,
    vigenciaDias: recursos.certificadoDias ?? null,
  };
}

interface DatosContacto {
  nombre: string;
  cargo: string;
  telefono: string;
}

function sede(
  clienteCodigo: string,
  nombre: string,
  direccionSede: string,
  ubicacion: { distrito: string; provincia: string; departamento: string },
  contacto: DatosContacto,
  observaciones: string | null = null,
): SedeDemo {
  return {
    clienteCodigo,
    nombre,
    direccionSede,
    ...ubicacion,
    contactoNombre: contacto.nombre,
    contactoCargo: contacto.cargo,
    contactoTelefono: contacto.telefono,
    observaciones,
  };
}

function cliente(
  codigoCorto: string,
  razonSocial: string,
  ruc: string,
  direccionFiscal: string,
  giroNegocio: string,
  contacto: DatosContacto & { correo: string },
): ClienteRegistro {
  return {
    razonSocial,
    ruc,
    codigoCorto,
    direccionFiscal,
    giroNegocio,
    contactoNombre: contacto.nombre,
    contactoCargo: contacto.cargo,
    contactoTelefono: contacto.telefono,
    contactoCorreo: contacto.correo,
  };
}

const PAMPA = 'PAMPADORA';
const ANDES = 'CERROALTO';
const SALUD = 'STAELVIRA';
const RETAIL = 'DELBARRIO';
const EDUCA = 'HORIZONTE';
const HOTEL = 'MIRADOR';
const LOGIS = 'CHASQUI';
const AGRO = 'VALLEVERDE';
const FARMA = 'NOVASALUD';
const ENERGIA = 'SOLARNORTE';
const MUNI = 'PAMPALEGRE';
const RESTO = 'SABORNORTE';

export const DATOS_DEMO: DatosDemo = {
  // RUC ficticios (rango 2099...) con dígito verificador válido; no son de empresas reales.
  clientes: [
    cliente(PAMPA, 'Conservas Pampa Dorada S.A.C.', '20991070011', 'Av. Nicolás Ayllón 4520, Ate, Lima', 'Alimentos', { nombre: 'Rosa Paredes', cargo: 'Jefa de Calidad', telefono: '992168116', correo: 'calidad@pampadorada.com.pe' }),
    cliente(ANDES, 'Minera Cerro Alto S.A.', '20991140027', 'Av. Ramón Castilla 210, Cayma, Arequipa', 'Minería', { nombre: 'Julio Ccama', cargo: 'Superintendente de Seguridad', telefono: '992666240', correo: 'seguridad@mineracerroalto.com.pe' }),
    cliente(SALUD, 'Clínica Santa Elvira S.A.C.', '20991210033', 'Av. Camino Real 320, San Isidro, Lima', 'Salud', { nombre: 'Carmen Valdivia', cargo: 'Jefa de Servicios Generales', telefono: '994563200', correo: 'servicios@clinicasantaelvira.com.pe' }),
    cliente(RETAIL, 'Supermercados Del Barrio S.A.', '20991280040', 'Av. Larco 1450, Miraflores, Lima', 'Retail', { nombre: 'Miguel Soto', cargo: 'Gerente de Operaciones', telefono: '999763712', correo: 'operaciones@supermercadosdelbarrio.com.pe' }),
    cliente(EDUCA, 'Colegio Horizonte Andino E.I.R.L.', '20991350056', 'Jr. Monte Rosa 560, Santiago de Surco, Lima', 'Educación', { nombre: 'Elena Quispe', cargo: 'Directora Administrativa', telefono: '993507200', correo: 'administracion@colegiohorizonteandino.edu.pe' }),
    cliente(HOTEL, 'Hotel Mirador Inka S.A.C.', '20991420062', 'Av. El Sol 670, Cusco', 'Hotelería', { nombre: 'Pedro Huamán', cargo: 'Gerente General', telefono: '996454656', correo: 'gerencia@hotelmiradorinka.com.pe' }),
    cliente(LOGIS, 'Transportes Rápido Chasqui S.A.C.', '20991490079', 'Av. Colonial 780, Callao', 'Transporte', { nombre: 'Sofía Linares', cargo: 'Jefa de Flota', telefono: '998082176', correo: 'flota@transpchasqui.com.pe' }),
    cliente(AGRO, 'Agroexportadora Valle Verde S.A.C.', '20991560085', 'Panamericana Sur km 302, Ica', 'Agroindustria', { nombre: 'Daniel Rojas', cargo: 'Jefe de Inocuidad', telefono: '995648896', correo: 'inocuidad@agrovalleverde.com.pe' }),
    cliente(FARMA, 'Laboratorios Nova Salud S.A.', '20991630091', 'Av. Pachacámac 890, Lurín, Lima', 'Farmacéutica', { nombre: 'Patricia Neyra', cargo: 'Directora Técnica', telefono: '990115712', correo: 'tecnica@labnovasalud.com.pe' }),
    cliente(ENERGIA, 'Energía Solar Norte S.A.C.', '20991700103', 'Av. Grau 910, Piura', 'Energía', { nombre: 'Luis Chávez', cargo: 'Jefe de Planta', telefono: '991842496', correo: 'planta@solarnorte.com.pe' }),
    cliente(MUNI, 'Municipalidad Distrital de Pampa Alegre', '20991770110', 'Plaza de Armas s/n, Huancayo, Junín', 'Sector público', { nombre: 'Gloria Camposano', cargo: 'Gerente de Servicios Públicos', telefono: '990185216', correo: 'servicios@munipampalegre.gob.pe' }),
    cliente(RESTO, 'Restaurantes Sabor Norteño S.A.C.', '20991840126', 'Jr. Pizarro 120, Trujillo, La Libertad', 'Restaurantes', { nombre: 'Andrés Vargas', cargo: 'Administrador', telefono: '995225920', correo: 'admin@sabornortenorestaurantes.com.pe' }),
  ],

  sedes: [
    sede(PAMPA, 'PLANTA_ATE', 'Av. Nicolás Ayllón 4520, Ate', { distrito: 'Ate', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Hugo Ríos', cargo: 'Jefe de Planta', telefono: '955020101' }, 'Ingreso con casco y calzado de seguridad.'),
    sede(PAMPA, 'ALMACEN_CALLAO', 'Av. Néstor Gambetta 3815, Callao', { distrito: 'Callao', provincia: 'Callao', departamento: 'Callao' }, { nombre: 'Marta Ortiz', cargo: 'Jefa de Almacén', telefono: '955020102' }),
    sede(ANDES, 'CAMPAMENTO_BASE', 'Km 45 Carretera Chivay - Caylloma, Caylloma', { distrito: 'Caylloma', provincia: 'Caylloma', departamento: 'Arequipa' }, { nombre: 'Raúl Mamani', cargo: 'Administrador de Campamento', telefono: '955020103' }, 'Requiere inducción de seguridad previa al ingreso.'),
    sede(ANDES, 'COMEDOR_MINA', 'Km 46 Carretera Chivay - Caylloma, Caylloma', { distrito: 'Caylloma', provincia: 'Caylloma', departamento: 'Arequipa' }, { nombre: 'Teresa Flores', cargo: 'Jefa de Comedor', telefono: '955020104' }),
    sede(SALUD, 'CLINICA_CENTRAL', 'Av. Camino Real 320, San Isidro', { distrito: 'San Isidro', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Carmen Valdivia', cargo: 'Jefa de Servicios Generales', telefono: '955020105' }, 'Coordinar el acceso a áreas críticas con Epidemiología.'),
    sede(SALUD, 'LABORATORIO', 'Calle Los Libertadores 322, San Isidro', { distrito: 'San Isidro', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Walter Lazo', cargo: 'Jefe de Laboratorio', telefono: '955020106' }),
    sede(RETAIL, 'TIENDA_MIRAFLORES', 'Av. Larco 1450, Miraflores', { distrito: 'Miraflores', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Natalia Cueva', cargo: 'Gerente de Tienda', telefono: '955020107' }),
    sede(RETAIL, 'TIENDA_SURCO', 'Av. Primavera 1460, Santiago de Surco', { distrito: 'Santiago de Surco', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Óscar Benites', cargo: 'Gerente de Tienda', telefono: '955020108' }),
    sede(RETAIL, 'CENTRO_DISTRIB', 'Antigua Panamericana Sur km 38.5, Lurín', { distrito: 'Lurín', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Iván Salas', cargo: 'Jefe de Distribución', telefono: '955020109' }, 'Ingreso de vehículos con cita previa.'),
    sede(EDUCA, 'SEDE_PRIMARIA', 'Jr. Monte Rosa 560, Santiago de Surco', { distrito: 'Santiago de Surco', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Elena Quispe', cargo: 'Directora Administrativa', telefono: '955020110' }, 'Aplicaciones fuera del horario de clases.'),
    sede(EDUCA, 'SEDE_SECUNDARIA', 'Jr. Monte Rosa 580, Santiago de Surco', { distrito: 'Santiago de Surco', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Víctor Arce', cargo: 'Jefe de Mantenimiento', telefono: '955020111' }),
    sede(HOTEL, 'HOTEL_CUSCO', 'Av. El Sol 670, Cusco', { distrito: 'Cusco', provincia: 'Cusco', departamento: 'Cusco' }, { nombre: 'Rocío Yupanqui', cargo: 'Jefa de Ama de Llaves', telefono: '955020112' }),
    sede(LOGIS, 'PATIO_CALLAO', 'Av. Colonial 780, Callao', { distrito: 'Callao', provincia: 'Callao', departamento: 'Callao' }, { nombre: 'Sofía Linares', cargo: 'Jefa de Flota', telefono: '955020113' }),
    sede(LOGIS, 'TERMINAL_LIMA', 'Av. Aviación 790, La Victoria', { distrito: 'La Victoria', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Jorge Medina', cargo: 'Jefe de Terminal', telefono: '955020114' }),
    sede(AGRO, 'PACKING_ICA', 'Panamericana Sur km 302, Ica', { distrito: 'Ica', provincia: 'Ica', departamento: 'Ica' }, { nombre: 'Daniel Rojas', cargo: 'Jefe de Inocuidad', telefono: '955020115' }, 'Protocolo de higiene obligatorio en el ingreso.'),
    sede(AGRO, 'FUNDO_CHINCHA', 'Camino a Grocio Prado s/n, Chincha Alta', { distrito: 'Chincha Alta', provincia: 'Chincha', departamento: 'Ica' }, { nombre: 'Mario Quiroz', cargo: 'Administrador de Fundo', telefono: '955020116' }),
    sede(FARMA, 'PLANTA_LURIN', 'Av. Pachacámac 890, Lurín', { distrito: 'Lurín', provincia: 'Lima', departamento: 'Lima' }, { nombre: 'Patricia Neyra', cargo: 'Directora Técnica', telefono: '955020117' }, 'Áreas de producción con ingreso controlado.'),
    sede(ENERGIA, 'SUBESTACION_PIURA', 'Carretera Piura - Sullana km 8, Castilla', { distrito: 'Castilla', provincia: 'Piura', departamento: 'Piura' }, { nombre: 'Luis Chávez', cargo: 'Jefe de Planta', telefono: '955020118' }),
    sede(ENERGIA, 'OFICINA_PIURA', 'Av. Grau 910, Piura', { distrito: 'Piura', provincia: 'Piura', departamento: 'Piura' }, { nombre: 'Karina Sandoval', cargo: 'Asistente Administrativa', telefono: '955020119' }),
    sede(MUNI, 'PALACIO_MUNICIPAL', 'Plaza de Armas s/n, Huancayo', { distrito: 'Huancayo', provincia: 'Huancayo', departamento: 'Junín' }, { nombre: 'Gloria Camposano', cargo: 'Gerente de Servicios Públicos', telefono: '955020120' }),
    sede(MUNI, 'MERCADO_MUNICIPAL', 'Jr. Real 230, Huancayo', { distrito: 'Huancayo', provincia: 'Huancayo', departamento: 'Junín' }, { nombre: 'Samuel Poma', cargo: 'Administrador del Mercado', telefono: '955020121' }, 'Atender antes de las 6:00 a. m., con el mercado cerrado.'),
    sede(MUNI, 'CAMAL_MUNICIPAL', 'Camino al Camal s/n, El Tambo', { distrito: 'El Tambo', provincia: 'Huancayo', departamento: 'Junín' }, { nombre: 'Esteban Alanya', cargo: 'Jefe del Camal', telefono: '955020122' }),
    sede(RESTO, 'LOCAL_TRUJILLO', 'Jr. Pizarro 120, Trujillo', { distrito: 'Trujillo', provincia: 'Trujillo', departamento: 'La Libertad' }, { nombre: 'Andrés Vargas', cargo: 'Administrador', telefono: '955020123' }),
  ],

  servicios: [
    servicio(PAMPA, 'PLANTA_ATE', 'DRT', 'MENSUAL', 4500, 4200, { insumos: [BRODI, BROMA], equipos: [KIT_EPP], certificadoDias: 90 }),
    servicio(PAMPA, 'PLANTA_ATE', 'DSS', 'QUINCENAL', 4500, 3800, { insumos: [CIPER, IMIDA], equipos: [MOTOMOCHILA, ASPERSORA_10] }),
    servicio(PAMPA, 'PLANTA_ATE', 'LTG', 'TRIMESTRAL', 60, 40, { insumos: [ENZIM], equipos: [HIDROLAVADORA], certificadoDias: 90 }),
    servicio(PAMPA, 'ALMACEN_CALLAO', 'DRT', 'MENSUAL', 2800, 2600, { insumos: [BRODI], equipos: [KIT_EPP] }),
    servicio(PAMPA, 'ALMACEN_CALLAO', 'DSS', 'MENSUAL', 2800, 2200, { insumos: [DELTA], equipos: [ASPERSORA_20] }),
    servicio(ANDES, 'CAMPAMENTO_BASE', 'DSF', 'SEMANAL', 1800, 1500, { insumos: [CUAT], equipos: [NEBULIZADOR, ASPERSORA_20] }),
    servicio(ANDES, 'CAMPAMENTO_BASE', 'LRA', 'SEMESTRAL', 85, 85, { insumos: [HIPO], equipos: [HIDROLAVADORA, MEDIDOR_CLORO], certificadoDias: 180 }),
    servicio(ANDES, 'CAMPAMENTO_BASE', 'LTS', 'ANUAL', 30, 30, { insumos: [ENZIM, HIPO], equipos: [BOMBA_LODOS, CAMARA], certificadoDias: 365 }),
    servicio(ANDES, 'COMEDOR_MINA', 'DSS', 'QUINCENAL', 650, 600, { insumos: [LAMBDA, IMIDA], equipos: [ASPERSORA_10] }),
    servicio(ANDES, 'COMEDOR_MINA', 'DRT', 'MENSUAL', 650, 650, { insumos: [BROMA], equipos: [KIT_EPP] }),
    servicio(SALUD, 'CLINICA_CENTRAL', 'DSF', 'DIARIA', 3200, 2900, { insumos: [CUAT, PEROX], equipos: [NEBULIZADOR], certificadoDias: 30 }),
    servicio(SALUD, 'CLINICA_CENTRAL', 'DSS', 'MENSUAL', 3200, 3000, { insumos: [IMIDA], equipos: [ASPERSORA_10] }),
    servicio(SALUD, 'CLINICA_CENTRAL', 'LRA', 'SEMESTRAL', 120, 120, { insumos: [HIPO], equipos: [HIDROLAVADORA, MEDIDOR_CLORO], certificadoDias: 180 }),
    servicio(SALUD, 'LABORATORIO', 'DSF', 'SEMANAL', 420, 420, { insumos: [CUAT], equipos: [NEBULIZADOR] }),
    servicio(SALUD, 'LABORATORIO', 'LAM', 'SEMANAL', 420, 400, { insumos: [CUAT] }),
    servicio(RETAIL, 'TIENDA_MIRAFLORES', 'DRT', 'MENSUAL', 1500, 1400, { insumos: [BRODI], equipos: [KIT_EPP] }),
    servicio(RETAIL, 'TIENDA_MIRAFLORES', 'DSS', 'QUINCENAL', 1500, 1300, { insumos: [CIPER, IMIDA], equipos: [MOTOMOCHILA] }),
    servicio(RETAIL, 'TIENDA_SURCO', 'DRT', 'MENSUAL', 1700, 1600, { insumos: [BROMA], equipos: [KIT_EPP] }),
    servicio(RETAIL, 'TIENDA_SURCO', 'LTG', 'TRIMESTRAL', 40, 30, { insumos: [ENZIM], equipos: [HIDROLAVADORA] }),
    servicio(RETAIL, 'CENTRO_DISTRIB', 'DRT', 'QUINCENAL', 12000, 11000, { insumos: [BRODI, BROMA], equipos: [KIT_EPP] }),
    servicio(RETAIL, 'CENTRO_DISTRIB', 'DSS', 'MENSUAL', 12000, 9000, { insumos: [CIPER, DELTA], equipos: [MOTOMOCHILA, NEBULIZADOR] }),
    servicio(RETAIL, 'CENTRO_DISTRIB', 'DSF', 'TRIMESTRAL', 12000, 8000, { insumos: [CUAT], equipos: [NEBULIZADOR], certificadoDias: 90 }),
    servicio(EDUCA, 'SEDE_PRIMARIA', 'DSF', 'MENSUAL', 2400, 2100, { insumos: [CUAT], equipos: [NEBULIZADOR], certificadoDias: 60 }),
    servicio(EDUCA, 'SEDE_PRIMARIA', 'LAM', 'SEMANAL', 2400, 1800, { insumos: [CUAT] }),
    servicio(EDUCA, 'SEDE_SECUNDARIA', 'DSS', 'BIMESTRAL', 3000, 2500, { insumos: [LAMBDA], equipos: [ASPERSORA_20] }),
    servicio(EDUCA, 'SEDE_SECUNDARIA', 'LRA', 'SEMESTRAL', 70, 70, { insumos: [HIPO], equipos: [HIDROLAVADORA], certificadoDias: 180 }),
    servicio(HOTEL, 'HOTEL_CUSCO', 'DSS', 'QUINCENAL', 3600, 3000, { insumos: [CIPER, FIPRO], equipos: [MOTOMOCHILA, ASPERSORA_10] }),
    servicio(HOTEL, 'HOTEL_CUSCO', 'DRT', 'MENSUAL', 3600, 3400, { insumos: [BRODI], equipos: [KIT_EPP] }),
    servicio(HOTEL, 'HOTEL_CUSCO', 'LTG', 'TRIMESTRAL', 50, 40, { insumos: [ENZIM], equipos: [HIDROLAVADORA], certificadoDias: 90 }),
    servicio(LOGIS, 'PATIO_CALLAO', 'DRT', 'QUINCENAL', 8000, 7000, { insumos: [BRODI, BROMA], equipos: [KIT_EPP] }),
    servicio(LOGIS, 'PATIO_CALLAO', 'DSS', 'MENSUAL', 8000, 6000, { insumos: [DELTA], equipos: [MOTOMOCHILA] }),
    servicio(LOGIS, 'TERMINAL_LIMA', 'DSF', 'MENSUAL', 1500, 1300, { insumos: [CUAT], equipos: [NEBULIZADOR] }),
    servicio(LOGIS, 'TERMINAL_LIMA', 'LTS', 'ANUAL', 25, 25, { insumos: [ENZIM], equipos: [BOMBA_LODOS], certificadoDias: 365 }),
    servicio(AGRO, 'PACKING_ICA', 'DRT', 'SEMANAL', 5200, 5000, { insumos: [BRODI, BROMA], equipos: [KIT_EPP] }),
    servicio(AGRO, 'PACKING_ICA', 'DSS', 'QUINCENAL', 5200, 4500, { insumos: [CIPER, IMIDA], equipos: [MOTOMOCHILA, TERMOHIGROMETRO] }),
    servicio(AGRO, 'PACKING_ICA', 'DSF', 'MENSUAL', 5200, 4800, { insumos: [CUAT, PEROX], equipos: [NEBULIZADOR], certificadoDias: 30 }),
    servicio(AGRO, 'FUNDO_CHINCHA', 'DRT', 'MENSUAL', 20000, 15000, { insumos: [BRODI], equipos: [KIT_EPP] }),
    servicio(AGRO, 'FUNDO_CHINCHA', 'DSS', 'TRIMESTRAL', 20000, 5000, { insumos: [BTI], equipos: [ASPERSORA_20] }),
    servicio(FARMA, 'PLANTA_LURIN', 'DSF', 'SEMANAL', 3800, 3800, { insumos: [CUAT, PEROX], equipos: [NEBULIZADOR], certificadoDias: 30 }),
    servicio(FARMA, 'PLANTA_LURIN', 'DRT', 'QUINCENAL', 3800, 3600, { insumos: [BROMA], equipos: [KIT_EPP] }),
    servicio(FARMA, 'PLANTA_LURIN', 'DSS', 'QUINCENAL', 3800, 3200, { insumos: [IMIDA, FIPRO], equipos: [ASPERSORA_10] }),
    servicio(ENERGIA, 'SUBESTACION_PIURA', 'DRT', 'TRIMESTRAL', 900, 900, { insumos: [BRODI], equipos: [KIT_EPP] }),
    servicio(ENERGIA, 'SUBESTACION_PIURA', 'DSS', 'SEMESTRAL', 900, 700, { insumos: [DELTA], equipos: [ASPERSORA_20] }),
    servicio(ENERGIA, 'OFICINA_PIURA', 'LAM', 'SEMANAL', 300, 280, { insumos: [CUAT] }),
    servicio(ENERGIA, 'OFICINA_PIURA', 'DSF', 'MENSUAL', 300, 300, { insumos: [CUAT], equipos: [NEBULIZADOR] }),
    servicio(MUNI, 'PALACIO_MUNICIPAL', 'DSS', 'TRIMESTRAL', 1800, 1500, { insumos: [LAMBDA], equipos: [ASPERSORA_20] }),
    servicio(MUNI, 'PALACIO_MUNICIPAL', 'LRA', 'SEMESTRAL', 60, 60, { insumos: [HIPO], equipos: [HIDROLAVADORA], certificadoDias: 180 }),
    servicio(MUNI, 'MERCADO_MUNICIPAL', 'DRT', 'QUINCENAL', 2200, 2200, { insumos: [BRODI, BROMA], equipos: [KIT_EPP] }),
    servicio(MUNI, 'MERCADO_MUNICIPAL', 'DSS', 'QUINCENAL', 2200, 2000, { insumos: [CIPER], equipos: [MOTOMOCHILA] }),
    servicio(MUNI, 'MERCADO_MUNICIPAL', 'LTG', 'MENSUAL', 80, 60, { insumos: [ENZIM], equipos: [HIDROLAVADORA] }),
    servicio(MUNI, 'CAMAL_MUNICIPAL', 'DSF', 'SEMANAL', 900, 800, { insumos: [HIPO, CUAT], equipos: [NEBULIZADOR] }),
    servicio(MUNI, 'CAMAL_MUNICIPAL', 'DRT', 'MENSUAL', 900, 900, { insumos: [BROMA], equipos: [KIT_EPP] }),
    servicio(MUNI, 'CAMAL_MUNICIPAL', 'DSS', 'PUNTUAL', 900, 900, { insumos: [LAMBDA, BTI], equipos: [MOTOMOCHILA] }),
    servicio(RESTO, 'LOCAL_TRUJILLO', 'DRT', 'MENSUAL', 350, 350, { insumos: [BRODI], equipos: [KIT_EPP] }),
    servicio(RESTO, 'LOCAL_TRUJILLO', 'DSS', 'QUINCENAL', 350, 300, { insumos: [IMIDA], equipos: [ASPERSORA_10] }),
    servicio(RESTO, 'LOCAL_TRUJILLO', 'LTG', 'MENSUAL', 12, 12, { insumos: [ENZIM], equipos: [HIDROLAVADORA] }),
  ],

  insumos: INSUMOS,
  equipos: EQUIPOS,

  // DNI y teléfonos ficticios con apariencia realista; los usuarios son los que usan la demo y QA para entrar con cada rol.
  personal: [
    { dni: '43218765', nombres: 'Marco Antonio', apellidos: 'Quispe Huamán', cargo: 'ADMINISTRADOR', telefono: '991936128', usuario: 'admin' },
    { dni: '41567392', nombres: 'Jorge Luis', apellidos: 'Ramírez Salazar', cargo: 'SUPERVISOR', telefono: '996774784', usuario: 'supervisor' },
    { dni: '45872136', nombres: 'Carlos Alberto', apellidos: 'Mendoza Flores', cargo: 'TECNICO_OPERADOR', telefono: '994772160', usuario: 'tecnico1' },
    { dni: '46931057', nombres: 'Luis Enrique', apellidos: 'Torres Vargas', cargo: 'TECNICO_OPERADOR', telefono: '994968960', usuario: 'tecnico2' },
    { dni: '70284519', nombres: 'Diego Armando', apellidos: 'Paucar Ccori', cargo: 'TECNICO_OPERADOR', telefono: '994604856', usuario: 'tecnico3' },
  ],

  catalogos: {
    hallazgos: [
      'Actividad de roedores en el área de carga',
      'Madrigueras activas en el perímetro exterior',
      'Huellas y marcas de roce en paredes',
      'Excretas antiguas sin actividad reciente',
      'Cebos consumidos parcialmente',
      'Cebos consumidos totalmente',
      'Presencia de cucarachas en cocina',
      'Presencia de moscas en la zona de residuos',
      'Hormigas en la zona de almacenamiento',
      'Infestación leve de insectos rastreros',
      'Trampas de pegamento con captura',
      'Agua estancada con presencia de larvas',
      'Acumulación de grasa en la trampa',
      'Sarro y sedimentos en el reservorio',
    ],
    'acciones-correctivas': [
      'Instalación de estaciones adicionales de monitoreo',
      'Reemplazo de cebo deteriorado',
      'Aplicación focalizada de insecticida residual',
      'Sellado de grietas y rendijas en paredes',
      'Colocación de barrido en puertas',
      'Limpieza profunda de la zona afectada',
      'Retiro de residuos acumulados',
      'Aumento de la frecuencia de visitas',
      'Cambio de trampas de pegamento',
      'Desinfección de la zona intervenida',
      'Aplicación de larvicida en agua estancada',
      'Evacuación de lodos y lavado del tanque',
    ],
    observaciones: [
      'Ingreso restringido por actividad del cliente',
      'Falta de iluminación en la zona de inspección',
      'Producto almacenado directamente sobre el piso',
      'Puertas sin sello inferior',
      'Rejillas de desagüe sin tapa',
      'Personal del cliente acompaña la inspección',
      'Estaciones obstruidas por mercadería',
      'Área en remodelación durante la visita',
      'Condiciones climáticas adversas durante el servicio',
      'Contenedores de basura sin tapa',
      'Se requiere autorización para acceder a la azotea',
      'Equipo del cliente apagado durante la aplicación',
    ],
    recomendaciones: [
      'Mantener las puertas cerradas fuera del horario de operación',
      'Separar los productos del piso y de las paredes',
      'Retirar los residuos al término de cada turno',
      'Instalar mallas en ventanas y ductos',
      'Reparar goteras y fugas de agua',
      'Mantener los contenedores de basura tapados',
      'Limpiar de inmediato los derrames de alimentos',
      'Eliminar materiales en desuso acumulados',
      'Podar la vegetación cercana al perímetro',
      'Mantener libre el acceso a las estaciones de cebado',
      'Programar la limpieza de campanas y trampas de grasa',
      'Limpiar los tanques con la frecuencia indicada',
    ],
    giros: ['Minería', 'Retail', 'Hotelería', 'Agroindustria', 'Farmacéutica', 'Restaurantes'],
  },

  // La migración deja un Director Técnico genérico ("Ing. Director Demo"): el seed lo reemplaza por este; si ya se cambió a mano, no se toca.
  directorTecnico: { nombre: 'Ing. Ricardo Salazar Paredes', cip: '98214' },
};

/** Códigos cortos de los clientes del seed: identifican sus filas (en vez de un prefijo en el texto). */
export const CODIGOS_CLIENTE_DEMO: string[] = DATOS_DEMO.clientes.map((c) => c.codigoCorto);

/** Nombres comerciales de los insumos del seed. */
export const NOMBRES_INSUMO_DEMO: string[] = DATOS_DEMO.insumos.map((i) => i.nombreComercial);
