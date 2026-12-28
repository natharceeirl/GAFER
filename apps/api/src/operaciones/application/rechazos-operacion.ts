import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { CodigoRechazoOperacion } from '@gafer/contracts';

const POR_ESTADO = {
  400: { clase: BadRequestException, error: 'Bad Request' },
  403: { clase: ForbiddenException, error: 'Forbidden' },
  404: { clase: NotFoundException, error: 'Not Found' },
  409: { clase: ConflictException, error: 'Conflict' },
} as const;

/**
 * Rechazo con código estable (D1): el cuerpo conserva `statusCode`, `error` y `message` de siempre y suma `codigo`,
 * para que la app muestre qué hacer sin depender del texto (que puede llevar identificadores).
 */
export function rechazoOperacion(
  estado: keyof typeof POR_ESTADO,
  codigo: CodigoRechazoOperacion,
  message: string,
): HttpException {
  const { clase, error } = POR_ESTADO[estado];
  return new clase({ statusCode: estado, error, message, codigo });
}
