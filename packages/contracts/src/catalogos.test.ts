import { describe, expect, it } from 'vitest';
import {
  CambioEstadoEquipoSchema,
  CatalogoTextoSchema,
  CatalogoTextoActualizacionSchema,
  AgregarItemCatalogoTextoSchema,
  DirectorTecnicoSchema,
  ConfiguracionSistemaSchema,
  ConfiguracionSistemaActualizacionSchema,
  EquipoActualizacionSchema,
  EquipoRegistroSchema,
  EquipoSchema,
  InsumoActualizacionSchema,
  InsumoRegistroSchema,
  InsumoSchema,
  PersonalActualizacionSchema,
  PersonalRegistroSchema,
  PersonalSchema,
} from './catalogos';
import { LARGO_MAXIMO_OBSERVACIONES } from './comun';
import { esperarFallaEn } from './pruebas';

const id = '11111111-1111-1111-1111-111111111111';

const insumo = {
  id,
  nombreComercial: 'Producto X Bloque',
  principioActivo: 'Brodifacoum',
  presentacion: 'BLOQUE',
  unidadMedida: 'BLOQUE',
  registroDigesa: 'HS-2020-0001',
  concentracion: '0.005%',
  dosisEstandar: '1 bloque por estación',
  fichaTecnicaKey: 'insumos/producto-x/ficha.pdf',
  hojaMsdsKey: 'insumos/producto-x/msds.pdf',
  estado: 'ACTIVO',
};

describe('InsumoSchema (Spec §7.5)', () => {
  it('acepta un insumo con campos opcionales ausentes o nulos', () => {
    expect(InsumoSchema.safeParse(insumo).success).toBe(true);
    expect(InsumoSchema.safeParse({ ...insumo, resolucionKey: null, proveedor: null }).success).toBe(true);
  });
  it('rechaza una unidad fuera del catálogo', () => {
    esperarFallaEn(InsumoSchema, { ...insumo, unidadMedida: 'LITRO' }, 'unidadMedida');
  });
  it('exige ficha técnica y hoja MSDS', () => {
    esperarFallaEn(InsumoSchema, { ...insumo, fichaTecnicaKey: '' }, 'fichaTecnicaKey');
    const { hojaMsdsKey: _o, ...sinMsds } = insumo;
    esperarFallaEn(InsumoSchema, sinMsds, 'hojaMsdsKey');
  });
  it('el registro no lleva id ni estado', () => {
    const { id: _i, estado: _e, ...nuevo } = { ...insumo, resolucionKey: 'insumos/producto-x/resolucion.pdf' };
    expect(InsumoRegistroSchema.safeParse(nuevo).success).toBe(true);
  });
  it('spec §7.4: el alta exige la autorización DIGESA (resolución directoral) en PDF', () => {
    const { id: _i, estado: _e, ...nuevo } = insumo;
    esperarFallaEn(InsumoRegistroSchema, nuevo, 'resolucionKey');
    esperarFallaEn(InsumoRegistroSchema, { ...nuevo, resolucionKey: '' }, 'resolucionKey');
    esperarFallaEn(InsumoRegistroSchema, { ...nuevo, resolucionKey: null }, 'resolucionKey');
  });
  it('un insumo ya registrado sin resolución sigue siendo legible y editable', () => {
    expect(InsumoSchema.safeParse({ ...insumo, resolucionKey: null }).success).toBe(true);
    expect(InsumoActualizacionSchema.safeParse({ concentracion: '1%' }).success).toBe(true);
  });
});

const equipo = {
  id,
  codigoInterno: 'EQ-NEB-01',
  nombre: 'Nebulizadora ULV',
  tipo: 'NEBULIZACION',
  estadoOperativo: 'OPERATIVO',
};

describe('EquipoSchema', () => {
  it('spec §7.5: acepta observaciones opcionales y limita su largo', () => {
    expect(EquipoSchema.safeParse({ ...equipo, observaciones: 'Cambiar boquilla cada 200 h' }).success).toBe(true);
    expect(EquipoSchema.safeParse({ ...equipo, observaciones: null }).success).toBe(true);
    esperarFallaEn(EquipoSchema, { ...equipo, observaciones: 'x'.repeat(LARGO_MAXIMO_OBSERVACIONES + 1) }, 'observaciones');
    expect(EquipoActualizacionSchema.parse({ observaciones: '  Revisar motor  ' })).toEqual({ observaciones: 'Revisar motor' });
  });
  it('acepta un equipo con y sin fechas de mantenimiento', () => {
    expect(EquipoSchema.safeParse(equipo).success).toBe(true);
    expect(
      EquipoSchema.safeParse({ ...equipo, marcaModelo: 'Igeba TF-35', fechaAdquisicion: '2024-02-29', ultimoMantenimiento: '2026-08-01', proximoMantenimiento: null }).success,
    ).toBe(true);
  });
  it('rechaza estado operativo con la etiqueta de pantalla en vez del código', () => {
    esperarFallaEn(EquipoSchema, { ...equipo, estadoOperativo: 'EN_MANTENIMIENTO' }, 'estadoOperativo');
    expect(EquipoSchema.safeParse({ ...equipo, estadoOperativo: 'MANTENIMIENTO' }).success).toBe(true);
    expect(EquipoSchema.safeParse({ ...equipo, estadoOperativo: 'FUERA_SERVICIO' }).success).toBe(true);
  });
  it('rechaza fechas mal formadas o imposibles', () => {
    esperarFallaEn(EquipoSchema, { ...equipo, ultimoMantenimiento: '01/08/2026' }, 'ultimoMantenimiento');
    esperarFallaEn(EquipoSchema, { ...equipo, proximoMantenimiento: '2027-02-30' }, 'proximoMantenimiento');
  });
  it('rechaza un código interno vacío', () => {
    esperarFallaEn(EquipoSchema, { ...equipo, codigoInterno: '' }, 'codigoInterno');
  });
  it.each(['NEBULIZACION', 'DRON_1', 'A1', 'A'.repeat(40)])('acepta el código de tipo %j al leer, registrar y actualizar', (tipo) => {
    expect(EquipoSchema.parse({ ...equipo, tipo }).tipo).toBe(tipo);
    expect(EquipoRegistroSchema.parse({ ...equipo, tipo }).tipo).toBe(tipo);
    expect(EquipoActualizacionSchema.parse({ tipo })).toEqual({ tipo });
  });
  it.each(['', 'A', 'A'.repeat(41), 'dron', 'DRON-1', ' DRON_1'])('rechaza el código de tipo %j al leer, registrar y actualizar', (tipo) => {
    esperarFallaEn(EquipoSchema, { ...equipo, tipo }, 'tipo');
    esperarFallaEn(EquipoRegistroSchema, { ...equipo, tipo }, 'tipo');
    esperarFallaEn(EquipoActualizacionSchema, { tipo }, 'tipo');
  });
  it('el registro no lleva id', () => {
    const { id: _i, ...nuevo } = equipo;
    expect(EquipoRegistroSchema.safeParse(nuevo).success).toBe(true);
  });
  it('el registro no exige el estado operativo: un equipo nuevo parte como OPERATIVO', () => {
    const { id: _i, estadoOperativo: _e, ...nuevo } = equipo;
    expect(EquipoRegistroSchema.safeParse(nuevo).success).toBe(true);
    esperarFallaEn(EquipoRegistroSchema, { ...nuevo, estadoOperativo: 'ROTO' }, 'estadoOperativo');
  });
});

const personal = { id, dni: '45678912', nombres: 'Luis', apellidos: 'Quispe Mamani', cargo: 'TECNICO_OPERADOR', telefono: '958123456', estado: 'ACTIVO' };

describe('PersonalSchema (Spec §7.6)', () => {
  it('acepta técnicos, supervisores y administradores, con usuario opcional', () => {
    expect(PersonalSchema.safeParse(personal).success).toBe(true);
    expect(PersonalSchema.safeParse({ ...personal, cargo: 'SUPERVISOR', usuario: 'lquispe' }).success).toBe(true);
    expect(PersonalSchema.safeParse({ ...personal, cargo: 'ADMINISTRADOR', usuario: 'admin' }).success).toBe(true);
    expect(PersonalSchema.safeParse({ ...personal, usuario: null }).success).toBe(true);
  });
  it('rechaza DNI que no tiene 8 dígitos y cargo desconocido', () => {
    esperarFallaEn(PersonalSchema, { ...personal, dni: '1234567' }, 'dni');
    esperarFallaEn(PersonalSchema, { ...personal, cargo: 'Técnico Operador' }, 'cargo');
  });
  it('rechaza nombres vacíos', () => {
    esperarFallaEn(PersonalSchema, { ...personal, nombres: '' }, 'nombres');
    esperarFallaEn(PersonalSchema, { ...personal, apellidos: '' }, 'apellidos');
  });
  it('el registro no lleva id ni estado', () => {
    const { id: _i, estado: _e, ...nuevo } = personal;
    expect(PersonalRegistroSchema.safeParse(nuevo).success).toBe(true);
  });
});

describe('CatalogoTextoSchema (Spec §7.7)', () => {
  const catalogo = { id: 'hallazgos', titulo: 'Hallazgos', items: ['Presencia de roedores'] };
  it('acepta un catálogo, con la marca opcional de solo administrador', () => {
    expect(CatalogoTextoSchema.safeParse(catalogo).success).toBe(true);
    expect(CatalogoTextoSchema.safeParse({ ...catalogo, id: 'motivos-modificacion', soloAdministrador: true }).success).toBe(true);
  });
  it('acepta una lista vacía de ítems', () => expect(CatalogoTextoSchema.safeParse({ ...catalogo, items: [] }).success).toBe(true));
  it('rechaza un catálogo desconocido o ítems vacíos', () => {
    esperarFallaEn(CatalogoTextoSchema, { ...catalogo, id: 'chistes' }, 'id');
    esperarFallaEn(CatalogoTextoSchema, { ...catalogo, items: ['ok', ''] }, 'items.1');
  });
});

describe('InsumoActualizacionSchema', () => {
  it('acepta cualquier subconjunto de los datos del insumo, incluso vacío', () => {
    expect(InsumoActualizacionSchema.safeParse({}).success).toBe(true);
    expect(InsumoActualizacionSchema.safeParse({ concentracion: '50% p/v', presentacion: 'LIQUIDO' }).success).toBe(true);
  });

  it('descarta el id y el estado, que no se editan por esta vía', () => {
    expect(InsumoActualizacionSchema.parse({ proveedor: 'Proveedor Demo S.A.', id, estado: 'INACTIVO' })).toEqual({ proveedor: 'Proveedor Demo S.A.' });
  });

  it('mantiene las reglas del alta en los campos que llegan', () => {
    esperarFallaEn(InsumoActualizacionSchema, { nombreComercial: '' }, 'nombreComercial');
    esperarFallaEn(InsumoActualizacionSchema, { unidadMedida: 'LITRO' }, 'unidadMedida');
  });
});

describe('CambioEstadoEquipoSchema', () => {
  it.each(['OPERATIVO', 'MANTENIMIENTO', 'FUERA_SERVICIO'])('acepta %j', (estado) =>
    expect(CambioEstadoEquipoSchema.safeParse({ estadoOperativo: estado }).success).toBe(true),
  );
  it('rechaza un estado desconocido o ausente', () => {
    esperarFallaEn(CambioEstadoEquipoSchema, { estadoOperativo: 'ROTO' }, 'estadoOperativo');
    esperarFallaEn(CambioEstadoEquipoSchema, {}, 'estadoOperativo');
  });
});

describe('EquipoActualizacionSchema', () => {
  it('acepta cualquier subconjunto de los datos del equipo, incluso vacío', () => {
    expect(EquipoActualizacionSchema.safeParse({}).success).toBe(true);
    expect(
      EquipoActualizacionSchema.safeParse({
        nombre: 'Termonebulizadora Portátil',
        marcaModelo: 'VectorFog H200',
        estadoOperativo: 'MANTENIMIENTO',
      }).success,
    ).toBe(true);
  });

  it('descarta id si se envía en el payload', () => {
    const parseado = EquipoActualizacionSchema.parse({
      nombre: 'Nuevo Nombre',
      id,
    });
    expect(parseado).toEqual({ nombre: 'Nuevo Nombre' });
  });

  it('mantiene las reglas de validación de los campos que llegan', () => {
    esperarFallaEn(EquipoActualizacionSchema, { codigoInterno: '' }, 'codigoInterno');
    esperarFallaEn(EquipoActualizacionSchema, { estadoOperativo: 'INEXISTENTE' }, 'estadoOperativo');
  });
});

describe('PersonalActualizacionSchema', () => {
  it('acepta cualquier subconjunto de los datos del personal, incluso vacío', () => {
    expect(PersonalActualizacionSchema.safeParse({}).success).toBe(true);
    expect(
      PersonalActualizacionSchema.safeParse({
        nombres: 'Carlos Alberto',
        cargo: 'SUPERVISOR',
        telefono: '999888777',
      }).success,
    ).toBe(true);
  });

  it('descarta id y estado si se envían en el payload', () => {
    const parseado = PersonalActualizacionSchema.parse({
      telefono: '999888777',
      id,
      estado: 'INACTIVO',
    });
    expect(parseado).toEqual({ telefono: '999888777' });
  });

  it('mantiene las reglas de validación de los campos que llegan', () => {
    esperarFallaEn(PersonalActualizacionSchema, { dni: '123' }, 'dni');
    esperarFallaEn(PersonalActualizacionSchema, { cargo: 'GERENTE' }, 'cargo');
    esperarFallaEn(PersonalActualizacionSchema, { nombres: '' }, 'nombres');
  });
});

describe('CatalogoTextoActualizacionSchema y AgregarItemCatalogoTextoSchema (GAF-23)', () => {
  it('valida actualización completa de items', () => {
    expect(
      CatalogoTextoActualizacionSchema.safeParse({
        items: ['Roedores vivos', 'Excretas frescas'],
      }).success,
    ).toBe(true);

    esperarFallaEn(CatalogoTextoActualizacionSchema, { items: 'invalido' }, 'items');
    esperarFallaEn(CatalogoTextoActualizacionSchema, { items: [''] }, 'items.0');
  });

  it('valida agregar un item de texto al catálogo', () => {
    expect(
      AgregarItemCatalogoTextoSchema.safeParse({
        item: 'Nuevo hallazgo observado',
      }).success,
    ).toBe(true);

    esperarFallaEn(AgregarItemCatalogoTextoSchema, { item: '' }, 'item');
  });
});

describe('DirectorTecnicoSchema y ConfiguracionSistemaSchema (Spec §6.1, C7 / GAF-23)', () => {
  it('valida Director Técnico con CIP numérico de 4 a 7 dígitos', () => {
    expect(
      DirectorTecnicoSchema.safeParse({
        nombre: 'Ing. Director Demo',
        cip: '84512',
        firma: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAE...',
      }).success,
    ).toBe(true);

    esperarFallaEn(DirectorTecnicoSchema, { nombre: '', cip: '84512' }, 'nombre');
    esperarFallaEn(DirectorTecnicoSchema, { nombre: 'Ing.', cip: '12' }, 'cip');
    esperarFallaEn(DirectorTecnicoSchema, { nombre: 'Ing.', cip: 'ABCDE' }, 'cip');
  });

  it('valida configuración global con valores por defecto', () => {
    const config = ConfiguracionSistemaSchema.parse({});
    expect(config.id).toBe('global');
    expect(config.resolucionSanitaria).toBe('0023-2024-DESA/MINSA');
    expect(config.parametros).toEqual({});
  });

  it('valida actualización parcial de configuración del sistema', () => {
    expect(
      ConfiguracionSistemaActualizacionSchema.safeParse({
        resolucionSanitaria: '0045-2026-DIGESA',
        parametros: { diasAnticipacionAlertaCertificado: 45 },
      }).success,
    ).toBe(true);
    expect(
      ConfiguracionSistemaActualizacionSchema.safeParse({
        director: null,
      }).success,
    ).toBe(true);
  });
});


describe('createdAt en los listados (0.4)', () => {
  it('el insumo y el personal aceptan la fecha de alta, opcional, y el alta no la pide', async () => {
    const { InsumoRegistroSchema, PersonalSchema, PersonalRegistroSchema } = await import('./catalogos');
    const persona = { id: '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f', dni: '45892312', nombres: 'Ana', apellidos: 'Ramos', cargo: 'TECNICO_OPERADOR', telefono: '958123456', estado: 'ACTIVO' };
    expect(PersonalSchema.safeParse(persona).success).toBe(true);
    expect(PersonalSchema.safeParse({ ...persona, createdAt: '2026-12-22T09:30:00.000Z' }).success).toBe(true);
    expect(PersonalSchema.safeParse({ ...persona, createdAt: null }).success).toBe(true);
    expect('createdAt' in PersonalRegistroSchema.shape).toBe(false);
    expect('createdAt' in InsumoRegistroSchema.shape).toBe(false);
  });
});
