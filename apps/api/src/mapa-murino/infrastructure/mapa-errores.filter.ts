import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ConflictoMapaError, LimiteMapaExcedidoError, PermisoMapaError, ReglaMapaError } from '../domain/registro-visita';

const ERROR_HTTP: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.CONFLICT]: 'Conflict',
};

/** Traduce los errores del dominio del mapa a la respuesta HTTP: reglas incumplidas 400, sin permiso 403, límites y choques de estado 409. */
@Catch(ReglaMapaError, PermisoMapaError, LimiteMapaExcedidoError, ConflictoMapaError)
export class MapaErroresFilter implements ExceptionFilter {
  catch(error: ReglaMapaError | PermisoMapaError | LimiteMapaExcedidoError | ConflictoMapaError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const statusCode =
      error instanceof ReglaMapaError ? HttpStatus.BAD_REQUEST : error instanceof PermisoMapaError ? HttpStatus.FORBIDDEN : HttpStatus.CONFLICT;

    response.status(statusCode).json({
      statusCode,
      error: ERROR_HTTP[statusCode],
      message: error.message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
