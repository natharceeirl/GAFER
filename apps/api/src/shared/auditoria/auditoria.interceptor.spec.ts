import { CallHandler, ExecutionContext, Logger } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { AuditoriaInterceptor } from './auditoria.interceptor';
import { AuditoriaService } from './auditoria.service';

const ID_INSPECCION = '11111111-1111-4111-8111-111111111111';
const ID_CONSUMO = '22222222-2222-4222-8222-222222222222';
const ID_ACTOR = '33333333-3333-4333-8333-333333333333';

const cuerpo = {
  dni: '45678912',
  firmante: 'Rosa Quispe',
  firma: 'data:image/png;base64,FIRMASECRETA',
  consumos: [{ insumoId: ID_CONSUMO, cantidad: 2 }],
};

function contexto(peticion: object, handler: string): ExecutionContext {
  return {
    getHandler: () => ({ name: handler }),
    switchToHttp: () => ({ getRequest: () => peticion }),
  } as unknown as ExecutionContext;
}

describe('AuditoriaInterceptor (H-006)', () => {
  let log: jest.SpyInstance;
  let db: { insertInto: jest.Mock; values: jest.Mock; execute: jest.Mock };
  let interceptor: AuditoriaInterceptor;

  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    db = {
      insertInto: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue(undefined),
    };
    const personal = { buscarPorId: jest.fn().mockResolvedValue({ id: ID_ACTOR }) };
    interceptor = new AuditoriaInterceptor(new AuditoriaService(db as never, personal as never));
  });

  afterEach(() => log.mockRestore());

  const peticion = {
    method: 'PATCH',
    url: `/api/operaciones/inspecciones/${ID_INSPECCION}/cerrar?buscar=Rosa%20Quispe`,
    route: { path: '/api/operaciones/inspecciones/:id/cerrar' },
    params: { id: ID_INSPECCION, texto: 'Rosa Quispe' },
    body: cuerpo,
    user: { id: ID_ACTOR, usuario: 'TEC1' },
  };
  const responde = (valor: unknown): CallHandler => ({ handle: () => of(valor) });

  it('escribe actor, acción, método, ruta e identificadores, y ningún valor del cuerpo ni de la consulta', async () => {
    await firstValueFrom(interceptor.intercept(contexto(peticion, 'cerrar'), responde({ id: ID_INSPECCION })));

    expect(log).toHaveBeenCalledTimes(1);
    const linea = log.mock.calls[0][0] as string;
    expect(JSON.parse(linea.replace('[auditoria] ', ''))).toEqual({
      actor: 'TEC1',
      handler: 'cerrar',
      metodo: 'PATCH',
      ruta: '/api/operaciones/inspecciones/:id/cerrar',
      ids: { id: ID_INSPECCION, idRespuesta: ID_INSPECCION },
      timestamp: expect.any(String),
      camposModificados: expect.objectContaining({ tipo: 'object' }),
    });
    for (const dato of ['45678912', 'Rosa', 'FIRMASECRETA', ID_CONSUMO]) expect(linea).not.toContain(dato);
  });

  it('la auditoría de la base conserva lo mismo de siempre', async () => {
    await firstValueFrom(interceptor.intercept(contexto(peticion, 'registrarFirma'), responde({ id: ID_INSPECCION })));

    expect(db.values).toHaveBeenCalledWith({
      inspeccion_id: ID_INSPECCION,
      actor_id: ID_ACTOR,
      accion: 'OPERACION',
      payload_anterior: null,
      payload_nuevo: JSON.stringify(cuerpo),
    });
  });
});
