import { describe, expect, it } from 'vitest';
import { ClienteActualizacionSchema, type ClienteDetalle } from '@gafer/contracts';
import { ErrorApi } from '../../../shared/api/errores';
import {
  ANTICIPACION_ALERTA_POR_DEFECTO,
  actualizacionDeDatos,
  anticipacionDe,
  camposDeError,
  conResumen,
  periodoDelResumen,
  datosDeFila,
  filaDeApi,
  listadoDeApi,
  registroDeDatos,
} from './cliente-mapper';
import type { DatosCliente } from './validaciones';

const detalle: ClienteDetalle = {
  id: '3f0c6d5e-0d1a-4f43-9d0e-2f3a8f6f9a11',
  razonSocial: 'Kappa Energía S.A.',
  ruc: '20512345671',
  codigoCorto: 'KAPPA',
  direccionFiscal: 'Av. Víctor Andrés Belaúnde 147',
  giroNegocio: 'Energía',
  contactoNombre: 'Rosa Quiroz',
  contactoCargo: 'Jefa de Planta',
  contactoTelefono: '959 214 380',
  contactoCorreo: 'rquiroz@kappa.pe',
  estado: 'ACTIVO',
  camposExtra: { anticipacionAlertaDias: 45, otro: 'x' },
};

const datos: DatosCliente = {
  razonSocial: '  Muestra Alimentos S.A.C. ',
  ruc: '20611122242',
  codigoCorto: 'MUESTRA',
  direccionFiscal: ' Av. Ejército 101 ',
  giro: 'Alimentos',
  contactoNombre: 'Carla Pinto ',
  contactoCargo: 'Jefa de Calidad',
  contactoTelefono: ' 959 123 456',
  contactoCorreo: ' cpinto@muestra.pe ',
  estado: 'ACTIVO',
};

describe('mapeo API ↔ modelo de vista de clientes', () => {
  it('filaDeApi arma la ficha del cliente con el contacto agrupado y la anticipación en días', () => {
    expect(filaDeApi(detalle)).toEqual({
      id: detalle.id,
      codigoCorto: 'KAPPA',
      razonSocial: 'Kappa Energía S.A.',
      ruc: '20512345671',
      giro: 'Energía',
      direccionFiscal: 'Av. Víctor Andrés Belaúnde 147',
      contacto: { nombre: 'Rosa Quiroz', cargo: 'Jefa de Planta', telefono: '959 214 380', correo: 'rquiroz@kappa.pe' },
      ultimoServicio: null,
      proximoVencimiento: null,
      anticipacionAlertaDias: 45,
      camposExtra: { anticipacionAlertaDias: 45, otro: 'x' },
      estado: 'ACTIVO',
    });
  });

  it('listadoDeApi usa solo lo que el listado del API trae', () => {
    const fila = listadoDeApi({
      id: detalle.id,
      razonSocial: 'Phi Industrial S.A.',
      ruc: '20567123481',
      codigoCorto: 'PHI',
      estado: 'INACTIVO',
      giroNegocio: 'Construcción',
      contactoNombre: 'Hugo Díaz',
      contactoTelefono: '954 227 118',
      contactoCorreo: 'hdiaz@phi.pe',
      createdAt: '2026-12-20T15:00:00.000Z',
    });
    expect(fila).toEqual({
      id: detalle.id,
      codigoCorto: 'PHI',
      razonSocial: 'Phi Industrial S.A.',
      ruc: '20567123481',
      giro: 'Construcción',
      ultimoServicio: null,
      proximoVencimiento: null,
      estado: 'INACTIVO',
      creadoEn: '2026-12-20T15:00:00.000Z',
    });
  });

  describe('anticipacionDe', () => {
    it('lee los días de camposExtra', () => {
      expect(anticipacionDe({ anticipacionAlertaDias: 60 })).toBe(60);
    });
    it.each([[undefined], [{}], [{ anticipacionAlertaDias: 'abc' }], [{ anticipacionAlertaDias: 0 }], [{ anticipacionAlertaDias: -5 }], [{ anticipacionAlertaDias: 2.5 }]])(
      'usa 30 días si el dato falta o no es válido (%j)',
      (extra) => {
        expect(anticipacionDe(extra)).toBe(ANTICIPACION_ALERTA_POR_DEFECTO);
        expect(ANTICIPACION_ALERTA_POR_DEFECTO).toBe(30);
      },
    );
  });

  it('datosDeFila devuelve los datos del formulario de la ficha', () => {
    expect(datosDeFila(filaDeApi(detalle))).toEqual({
      razonSocial: 'Kappa Energía S.A.',
      ruc: '20512345671',
      codigoCorto: 'KAPPA',
      direccionFiscal: 'Av. Víctor Andrés Belaúnde 147',
      giro: 'Energía',
      contactoNombre: 'Rosa Quiroz',
      contactoCargo: 'Jefa de Planta',
      contactoTelefono: '959 214 380',
      contactoTelefonoOriginal: '959 214 380',
      contactoCorreo: 'rquiroz@kappa.pe',
      estado: 'ACTIVO',
      camposAdicionales: [{ clave: 'otro', valor: 'x' }],
      camposExtraOcultos: {},
    });
  });

  it('la edición solo manda el teléfono si cambió (un teléfono guardado con la regla anterior no bloquea la ficha)', () => {
    const formulario = datosDeFila(filaDeApi({ ...detalle, contactoTelefono: '12345678901234567890' }));
    const sinCambio = actualizacionDeDatos({ ...formulario, razonSocial: 'Kappa Energía Perú S.A.' }, 30);
    expect(sinCambio).not.toHaveProperty('contactoTelefono');
    expect(ClienteActualizacionSchema.safeParse(sinCambio).success).toBe(true);
    expect(actualizacionDeDatos({ ...formulario, contactoTelefono: ' 987 654 321 ' }, 30).contactoTelefono).toBe('987 654 321');
  });

  it('spec §7.1: la edición guarda los campos adicionales del formulario junto con la anticipación', () => {
    const formulario = datosDeFila(filaDeApi({ ...detalle, camposExtra: { anticipacionAlertaDias: 45, otro: 'x', lista: [1, 2] } }));
    const cuerpo = actualizacionDeDatos({ ...formulario, camposAdicionales: [{ clave: 'sector', valor: 'Privado' }] }, 15);
    expect(cuerpo.camposExtra).toEqual({ lista: [1, 2], sector: 'Privado', anticipacionAlertaDias: 15 });
    expect(registroDeDatos({ ...datos, camposAdicionales: [{ clave: 'turno', valor: 'Noche' }] }, 30).camposExtra).toEqual({
      turno: 'Noche',
      anticipacionAlertaDias: 30,
    });
  });

  it('registroDeDatos arma el cuerpo del alta con textos recortados y la anticipación en camposExtra', () => {
    expect(registroDeDatos(datos, 60)).toEqual({
      razonSocial: 'Muestra Alimentos S.A.C.',
      ruc: '20611122242',
      codigoCorto: 'MUESTRA',
      direccionFiscal: 'Av. Ejército 101',
      giroNegocio: 'Alimentos',
      contactoNombre: 'Carla Pinto',
      contactoCargo: 'Jefa de Calidad',
      contactoTelefono: '959 123 456',
      contactoCorreo: 'cpinto@muestra.pe',
      camposExtra: { anticipacionAlertaDias: 60 },
    });
  });

  it('actualizacionDeDatos no envía el RUC ni el código corto ni el estado', () => {
    const cuerpo = actualizacionDeDatos(datos, 15);
    expect(cuerpo).not.toHaveProperty('ruc');
    expect(cuerpo).not.toHaveProperty('codigoCorto');
    expect(cuerpo).not.toHaveProperty('estado');
    expect(cuerpo).toMatchObject({ razonSocial: 'Muestra Alimentos S.A.C.', giroNegocio: 'Alimentos', camposExtra: { anticipacionAlertaDias: 15 } });
  });

  describe('camposDeError', () => {
    it('traduce las rutas del API a los campos del formulario (giroNegocio → giro)', () => {
      const error = new ErrorApi({
        tipo: 'validacion',
        mensaje: 'Los datos enviados no son válidos.',
        status: 400,
        campos: { giroNegocio: 'Obligatorio', contactoCorreo: 'Correo inválido', 'camposExtra.x': 'ignorado' },
      });
      expect(camposDeError(error)).toEqual({
        campos: { giro: 'Obligatorio', contactoCorreo: 'Correo inválido' },
        general: 'Los datos enviados no son válidos.',
      });
    });

    it('un 409 por RUC repetido se marca en el campo RUC', () => {
      const error = new ErrorApi({ tipo: 'conflicto', mensaje: 'Ya existe un cliente registrado con el RUC: 20611122242', status: 409 });
      expect(camposDeError(error)).toEqual({
        campos: { ruc: 'Ya hay un cliente registrado con ese RUC.' },
        general: null,
      });
    });

    it('un 409 por código corto repetido se marca en el código corto', () => {
      const error = new ErrorApi({ tipo: 'conflicto', mensaje: 'Ya existe un cliente con el código corto: MUESTRA', status: 409 });
      expect(camposDeError(error)).toEqual({
        campos: { codigoCorto: 'Ese código ya lo usa otro cliente.' },
        general: null,
      });
    });

    it('cualquier otro error queda como mensaje general', () => {
      const error = new ErrorApi({ tipo: 'red', mensaje: 'No se pudo conectar con el servidor.' });
      expect(camposDeError(error)).toEqual({ campos: {}, general: 'No se pudo conectar con el servidor.' });
      expect(camposDeError(new Error('x'))).toEqual({ campos: {}, general: expect.any(String) });
    });
  });
});

describe('conResumen (último servicio y próximo vencimiento del resumen de clientes, GAF-71)', () => {
  const fila = { id: 'a', ultimoServicio: null, proximoVencimiento: null, otro: 'x' };
  const resumen = [
    {
      clienteId: 'a',
      codigoCorto: 'DEMO',
      razonSocial: 'Empresa Demo S.A.C.',
      ultimoServicio: '2026-11-20',
      proximaVisita: null,
      proximoVencimiento: '2027-05-19',
      visitasProgramadas: 0,
      visitasEjecutadas: 0,
      cumplimiento: null,
      consumosRecientes: [],
    },
  ];

  it('completa las fechas del cliente con las del resumen', () => {
    expect(conResumen(fila, resumen)).toEqual({ ...fila, ultimoServicio: '2026-11-20', proximoVencimiento: '2027-05-19' });
  });

  it('sin resumen o sin el cliente en él deja la fila como estaba', () => {
    expect(conResumen(fila, undefined)).toBe(fila);
    expect(conResumen({ ...fila, id: 'b' }, resumen)).toEqual({ ...fila, id: 'b' });
  });

  it('periodoDelResumen pide el último año hasta hoy (las fechas no dependen del período)', () => {
    expect(periodoDelResumen('2026-12-03')).toEqual({ desde: '2025-12-03', hasta: '2026-12-03' });
  });
});
