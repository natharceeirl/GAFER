import { describe, expect, it } from 'vitest';
import { InsumoActualizacionSchema, InsumoRegistroSchema, type Insumo } from '@gafer/contracts';
import { ErrorApi } from '../../../shared/api/errores';
import { FICHA_TECNICA_VACIA, actualizacionDeInsumo, camposDeErrorInsumo, campoDeRutaInsumo, datosDeInsumo, registroDeInsumo, type DatosInsumo } from './insumo-mapper';

const insumo: Insumo = {
  id: '11111111-1111-4111-8111-111111111111',
  nombreComercial: 'Brodifacoum 0.005% bloque',
  principioActivo: 'Brodifacoum',
  presentacion: 'BLOQUE',
  unidadMedida: 'BLOQUE',
  registroDigesa: 'DIG-2451-SA',
  concentracion: '0.005%',
  dosisEstandar: '1 bloque por estación',
  fichaTecnicaKey: 'insumos/ficha-tecnica/a.pdf',
  hojaMsdsKey: 'insumos/hoja-msds/b.pdf',
  resolucionKey: null,
  proveedor: null,
  estado: 'ACTIVO',
};

const datos: DatosInsumo = {
  nombreComercial: '  Brodifacoum 0.005% bloque ',
  principioActivo: 'Brodifacoum',
  presentacion: 'BLOQUE',
  unidadMedida: 'BLOQUE',
  registroDigesa: 'DIG-2451-SA',
  concentracion: '0.005%',
  dosisEstandar: '1 bloque por estación',
  proveedor: '',
  fichaTecnicaKey: 'insumos/ficha-tecnica/a.pdf',
  hojaMsdsKey: 'insumos/hoja-msds/b.pdf',
  resolucionKey: '',
  ...FICHA_TECNICA_VACIA,
};

describe('insumo-mapper', () => {
  it('lleva el insumo del API a los datos del formulario (proveedor nulo es texto vacío)', () => {
    expect(datosDeInsumo(insumo)).toEqual({ ...datos, nombreComercial: 'Brodifacoum 0.005% bloque' });
  });

  it('arma un cuerpo de alta que cumple el esquema compartido, sin espacios sobrantes y con proveedor nulo si está vacío', () => {
    const cuerpo = registroDeInsumo({ ...datos, resolucionKey: 'insumos/resolucion-directoral/c.pdf' });
    expect(cuerpo.resolucionKey).toBe('insumos/resolucion-directoral/c.pdf');
    expect(cuerpo.nombreComercial).toBe('Brodifacoum 0.005% bloque');
    expect(cuerpo.proveedor).toBeNull();
    expect(InsumoRegistroSchema.safeParse(cuerpo).success).toBe(true);
  });

  it('spec §7.4: lleva la resolución directoral; al editar un insumo antiguo sin ella no la manda', () => {
    expect(datosDeInsumo({ ...insumo, resolucionKey: 'insumos/resolucion-directoral/c.pdf' }).resolucionKey).toBe('insumos/resolucion-directoral/c.pdf');
    expect(actualizacionDeInsumo(datos)).not.toHaveProperty('resolucionKey');
    expect(actualizacionDeInsumo({ ...datos, resolucionKey: 'insumos/resolucion-directoral/c.pdf' }).resolucionKey).toBe('insumos/resolucion-directoral/c.pdf');
    expect(campoDeRutaInsumo('resolucionKey')).toBe('resolucionKey');
  });

  it('manda el proveedor cuando se indica', () => {
    expect(registroDeInsumo({ ...datos, proveedor: ' Proveedor Demo ' }).proveedor).toBe('Proveedor Demo');
  });

  it('arma un cuerpo de edición que cumple el esquema de actualización', () => {
    expect(InsumoActualizacionSchema.safeParse(actualizacionDeInsumo(datos)).success).toBe(true);
  });

  it('traduce las rutas del API a campos del formulario', () => {
    expect(campoDeRutaInsumo('registroDigesa')).toBe('registroDigesa');
    expect(campoDeRutaInsumo('fichaTecnicaKey')).toBe('fichaTecnicaKey');
    expect(campoDeRutaInsumo('estado')).toBeNull();
  });

  it('reparte un 400 por campo', () => {
    const error = new ErrorApi({ tipo: 'validacion', mensaje: 'Los datos enviados no son válidos.', campos: { concentracion: 'Requerido' } });
    expect(camposDeErrorInsumo(error).campos).toEqual({ concentracion: 'Requerido' });
  });

  it('un 409 por registro DIGESA repetido marca ese campo', () => {
    const error = new ErrorApi({ tipo: 'conflicto', mensaje: 'Ya existe un insumo registrado con el código DIGESA: DIG-1' });
    const { campos, general } = camposDeErrorInsumo(error);
    expect(campos.registroDigesa).toMatch(/registro DIGESA/i);
    expect(general).toBeNull();
  });

  it('un 409 por cambiar la unidad de un insumo con movimientos se muestra en ese campo', () => {
    const mensaje = 'No se puede cambiar la unidad de medida: el insumo ya tiene movimientos de inventario.';
    expect(camposDeErrorInsumo(new ErrorApi({ tipo: 'conflicto', mensaje }))).toMatchObject({ campos: { unidadMedida: mensaje }, general: null });
  });

  describe('ficha técnica (datos ficticios)', () => {
    const conFicha: Insumo = {
      ...insumo,
      resolucionRegistro: 'R.D. N° 0000-2026/DEMO',
      fechaVencimientoRegistro: '2029-06-20',
      categoriaToxicologica: 'II',
      antidoto: 'Tratamiento sintomático (demo)',
      periodoReingreso: '2 a 4 horas',
      ingredientesActivos: [
        { nombre: 'Ingrediente Demo A', concentracion: '20%' },
        { nombre: 'Sinergista Demo', concentracion: '2%' },
      ],
      formulacion: 'Concentrado Emulsionable (EC)',
      grupoQuimico: 'Grupo Demo',
      modoAccion: 'IRAC 0Z (demo)',
      claseUso: 'Uso industrial',
      titularRegistro: 'Titular Demo S.A.C.',
      presentacionesComerciales: ['1 L', '4 L'],
    };

    it('un insumo sin ficha llega al formulario con todo vacío', () => {
      expect(datosDeInsumo(insumo)).toMatchObject(FICHA_TECNICA_VACIA);
    });

    it('ida y vuelta: del API al formulario y de vuelta al cuerpo, sin perder datos', () => {
      const formulario = datosDeInsumo(conFicha);
      expect(formulario.presentacionesComerciales).toBe('1 L, 4 L');
      expect(formulario.categoriaToxicologica).toBe('II');
      const esperado: Record<string, unknown> = { ...conFicha, proveedor: null };
      for (const ausente of ['id', 'estado', 'resolucionKey']) delete esperado[ausente];
      expect(actualizacionDeInsumo(formulario)).toEqual(esperado);
    });

    it('los textos vacíos viajan como nulo para poder borrar el dato, y las filas de ingrediente vacías se descartan', () => {
      const cuerpo = actualizacionDeInsumo({
        ...datos,
        antidoto: '   ',
        categoriaToxicologica: '',
        fechaVencimientoRegistro: '',
        presentacionesComerciales: ' 1 L ,, 4 L ',
        ingredientesActivos: [
          { nombre: ' Ingrediente Demo A ', concentracion: ' 20% ' },
          { nombre: ' ', concentracion: '' },
        ],
      });
      expect(cuerpo).toMatchObject({
        antidoto: null,
        categoriaToxicologica: null,
        fechaVencimientoRegistro: null,
        presentacionesComerciales: ['1 L', '4 L'],
        ingredientesActivos: [{ nombre: 'Ingrediente Demo A', concentracion: '20%' }],
      });
      expect(InsumoActualizacionSchema.safeParse(cuerpo).success).toBe(true);
    });

    it('traduce las rutas de la ficha a sus campos', () => {
      expect(campoDeRutaInsumo('categoriaToxicologica')).toBe('categoriaToxicologica');
      expect(campoDeRutaInsumo('ingredientesActivos')).toBe('ingredientesActivos');
    });
  });
});
