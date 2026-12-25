import { NotFoundException } from '@nestjs/common';
import { CarpetaClienteResponseSchema, HistorialServiciosResponseSchema, type ServicioHistorial } from '@gafer/contracts';
import { ObtenerCarpetaClienteUseCase, ObtenerHistorialServiciosUseCase } from './expediente-cliente.usecases';
import { DocumentoCarpetaDatos, ExpedienteClienteRepository } from '../domain/ports/expediente-cliente.repository';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const PROYECTO = '77777777-7777-4777-8777-777777777777';

const servicio: ServicioHistorial = {
  inspeccionId: '22222222-2222-4222-8222-222222222222',
  codigoInspeccion: 'INS-0001',
  fecha: '2026-11-20',
  tipoServicio: 'DRT',
  proyectoId: PROYECTO,
  proyectoNombre: 'Planta Norte',
  tecnicos: ['Juan Perez Gomez'],
  estado: 'APROBADO',
  documentoId: null,
  documentoCodigo: null,
};

const documento: DocumentoCarpetaDatos = {
  documentoId: '33333333-3333-4333-8333-333333333333',
  codigo: 'KAPPA-INF-0001',
  tipo: 'INFORME',
  estado: 'APROBADO',
  fecha: '2026-11-20',
  proyectoNombre: 'Planta Norte',
  tipoServicio: 'DRT',
};

function repo(existe = true): jest.Mocked<ExpedienteClienteRepository> {
  return {
    cliente: jest.fn().mockResolvedValue(existe ? { codigoCorto: 'KAPPA' } : null),
    historial: jest.fn().mockResolvedValue({ total: 41, items: [servicio] }),
    carpeta: jest.fn().mockResolvedValue([documento, { ...documento, documentoId: '44444444-4444-4444-8444-444444444444', proyectoNombre: null, tipoServicio: null }]),
  };
}

describe('ObtenerHistorialServiciosUseCase (spec §1 y §3: expediente acumulativo)', () => {
  it('pide al repositorio la página y el orden, y devuelve el total para paginar', async () => {
    const r = repo();
    const consulta = { orden: 'servicio' as const, limit: 20, offset: 20, tipoServicio: 'DRT' as const };

    const resultado = await new ObtenerHistorialServiciosUseCase(r).ejecutar(CLIENTE, consulta);

    expect(r.historial).toHaveBeenCalledWith(CLIENTE, consulta);
    expect(HistorialServiciosResponseSchema.parse(resultado)).toEqual({ total: 41, limit: 20, offset: 20, orden: 'servicio', items: [servicio] });
  });

  it('responde 404 si el cliente no existe', async () => {
    const r = repo(false);
    await expect(new ObtenerHistorialServiciosUseCase(r).ejecutar(CLIENTE, { orden: 'fecha', limit: 20, offset: 0 })).rejects.toBeInstanceOf(NotFoundException);
    expect(r.historial).not.toHaveBeenCalled();
  });
});

describe('ObtenerCarpetaClienteUseCase (spec §3: CLIENTE – PROYECTO – SERVICIO – AÑO)', () => {
  it('arma la ruta de cada documento con el cliente, el proyecto, el servicio y el año', async () => {
    const resultado = await new ObtenerCarpetaClienteUseCase(repo()).ejecutar(CLIENTE);

    expect(CarpetaClienteResponseSchema.parse(resultado)).toEqual(resultado);
    expect(resultado.codigoCorto).toBe('KAPPA');
    expect(resultado.documentos.map((d) => d.ruta)).toEqual(['KAPPA / Planta Norte / DRT / 2026', 'KAPPA / Sin proyecto / Sin servicio / 2026']);
  });

  it('responde 404 si el cliente no existe', async () => {
    await expect(new ObtenerCarpetaClienteUseCase(repo(false)).ejecutar(CLIENTE)).rejects.toBeInstanceOf(NotFoundException);
  });
});
