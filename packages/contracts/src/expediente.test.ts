import { describe, expect, it } from 'vitest';
import {
  CarpetaClienteResponseSchema,
  HistorialServiciosQuerySchema,
  HistorialServiciosResponseSchema,
  rutaCarpetaDocumento,
} from './expediente';
import { esperarFallaEn } from './pruebas';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const PROYECTO = '77777777-7777-4777-8777-777777777777';
const INSPECCION = '22222222-2222-4222-8222-222222222222';
const DOCUMENTO = '33333333-3333-4333-8333-333333333333';

describe('HistorialServiciosQuerySchema (spec §1 y §3: expediente acumulativo)', () => {
  it('por defecto ordena por fecha de servicio y entrega la primera página de 20', () => {
    expect(HistorialServiciosQuerySchema.parse({})).toEqual({ orden: 'fecha', limit: 20, offset: 0 });
  });

  it('acepta ordenar por servicio realizado, filtrar por proyecto y tipo, y paginar con números de la URL', () => {
    expect(
      HistorialServiciosQuerySchema.parse({ orden: 'servicio', limit: '50', offset: '100', proyectoId: PROYECTO, tipoServicio: 'DRT' }),
    ).toEqual({ orden: 'servicio', limit: 50, offset: 100, proyectoId: PROYECTO, tipoServicio: 'DRT' });
  });

  it('rechaza un orden desconocido, páginas fuera de rango y filtros mal formados', () => {
    esperarFallaEn(HistorialServiciosQuerySchema, { orden: 'tecnico' }, 'orden');
    esperarFallaEn(HistorialServiciosQuerySchema, { limit: '0' }, 'limit');
    esperarFallaEn(HistorialServiciosQuerySchema, { limit: '101' }, 'limit');
    esperarFallaEn(HistorialServiciosQuerySchema, { offset: '-1' }, 'offset');
    esperarFallaEn(HistorialServiciosQuerySchema, { proyectoId: 'p1' }, 'proyectoId');
    esperarFallaEn(HistorialServiciosQuerySchema, { tipoServicio: 'XYZ' }, 'tipoServicio');
  });
});

describe('HistorialServiciosResponseSchema', () => {
  const item = {
    inspeccionId: INSPECCION,
    codigoInspeccion: 'INS-0001',
    fecha: '2026-11-20',
    tipoServicio: 'DRT',
    proyectoId: PROYECTO,
    proyectoNombre: 'Planta Norte',
    tecnicos: ['Juan Perez Gomez'],
    estado: 'APROBADO',
    documentoId: DOCUMENTO,
    documentoCodigo: 'KAPPA-INF-0001',
  };

  it('valida una página del historial con su total', () => {
    const respuesta = { total: 41, limit: 20, offset: 20, orden: 'servicio', items: [item, { ...item, documentoId: null, documentoCodigo: null }] };
    expect(HistorialServiciosResponseSchema.parse(respuesta)).toEqual(respuesta);
  });

  it('solo admite inspecciones ejecutadas (cerradas en campo)', () => {
    const respuesta = { total: 1, limit: 20, offset: 0, orden: 'fecha', items: [{ ...item, estado: 'BORRADOR' }] };
    expect(HistorialServiciosResponseSchema.safeParse(respuesta).success).toBe(false);
  });
});

describe('Carpeta PDF del cliente (spec §3: CLIENTE – PROYECTO – SERVICIO – AÑO)', () => {
  it('arma la ruta con el cliente, el proyecto, el servicio y el año del documento', () => {
    expect(rutaCarpetaDocumento({ cliente: 'KAPPA', proyecto: 'Planta Norte', tipoServicio: 'DRT', fecha: '2026-11-20' })).toBe(
      'KAPPA / Planta Norte / DRT / 2026',
    );
  });

  it('marca el proyecto o el servicio que el documento no tiene', () => {
    expect(rutaCarpetaDocumento({ cliente: 'KAPPA', proyecto: null, tipoServicio: null, fecha: '2025-01-02' })).toBe(
      'KAPPA / Sin proyecto / Sin servicio / 2025',
    );
  });

  it('valida la carpeta con los documentos de PDF definitivo', () => {
    const respuesta = {
      clienteId: CLIENTE,
      codigoCorto: 'KAPPA',
      documentos: [
        {
          documentoId: DOCUMENTO,
          codigo: 'KAPPA-INF-0001',
          tipo: 'CERTIFICADO',
          estado: 'APROBADO',
          fecha: '2026-11-20',
          proyectoNombre: 'Planta Norte',
          tipoServicio: 'DRT',
          ruta: 'KAPPA / Planta Norte / DRT / 2026',
        },
      ],
    };
    expect(CarpetaClienteResponseSchema.parse(respuesta)).toEqual(respuesta);
    expect(
      CarpetaClienteResponseSchema.safeParse({ ...respuesta, documentos: [{ ...respuesta.documentos[0], estado: 'BORRADOR' }] }).success,
    ).toBe(false);
  });
});
