import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import {
  InspeccionDetalleResponseDto,
  InspeccionResponseDto,
  InspeccionCerradaResponseDto,
  DatosCorreccionResponseDto,
  LoteSyncResponseDto,
} from './dto/operaciones-response.dto';
import {
  BadRequestErrorDto,
  ConflictErrorDto,
  NotFoundErrorDto,
} from '../../shared/infrastructure/dto/error-response.dto';

export function ApiCrearInspeccionDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Registrar nueva inspección en estado BORRADOR',
      description:
        'Crea (o devuelve) el borrador de inspección del servicio. El técnico que llama queda como participante. ' +
        'Con visitaId la inspección se vincula a esa visita programada (del mismo servicio); un borrador abierto sin ' +
        'visita se vincula a ella. Es idempotente: la app lo usa para abrir o sumarse antes de sincronizar. ' +
        'Un Técnico solo abre o se suma a la inspección de una visita de la que es titular, sin titular o de atención ' +
        'en sede (o en la que ya participa); sin visita, el servicio debe estar activo.',
    }),
    ApiResponse({
      status: 201,
      description: 'Inspección creada exitosamente en borrador',
      type: InspeccionResponseDto,
    }),
    ApiResponse({
      status: 400,
      description: 'Datos de inspección inválidos o faltantes, o visita que no pertenece al servicio',
      type: BadRequestErrorDto,
    }),
    ApiResponse({
      status: 409,
      description:
        'La inspección de esa visita ya está cerrada (codigo INSPECCION_CERRADA), o el servicio tiene abierta la de ' +
        'otra visita (codigo INSPECCION_DE_OTRA_VISITA si es de una visita asignada a otro técnico)',
      type: ConflictErrorDto,
    }),
    ApiResponse({
      status: 403,
      description: 'El Técnico no es titular de la visita, o el servicio sin visita no está activo',
    }),
    ApiResponse({
      status: 404,
      description: 'Servicio contratado asociado no encontrado',
      type: NotFoundErrorDto,
    }),
  );
}

export function ApiCerrarInspeccionDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Cerrar inspección y congelar snapshot inmutable (Sección 13)',
      description:
        'Cierra la inspección de campo, bloqueándola permanentemente contra modificaciones y congelando una copia exacta (snapshot JSONB) del catálogo de insumos utilizados. ' +
        'En la misma transacción emite el INFORME de la inspección (cliente y proyecto de su servicio, vinculado a ella para que el PDF lleve sus fotos y la firma del cliente) ' +
        'y lo deja en ENVIADO_A_REVISION, en la cola del Supervisor. Si el informe no se puede emitir, la inspección no se cierra. Una inspección tiene un solo documento. ' +
        'GAF-48: una inspección OBSERVADO (devuelta al técnico al observar su informe) se vuelve a cerrar igual; el snapshot se congela de nuevo con los datos corregidos y el MISMO informe vuelve a ENVIADO_A_REVISION (mismo número).',
    }),
    ApiParam({
      name: 'id',
      description: 'UUID de la inspección a cerrar',
      example: 'insp-1111111-1111-1111-1111-111111111111',
    }),
    ApiResponse({
      status: 200,
      description: 'Inspección cerrada con snapshot inmutable congelado',
      type: InspeccionCerradaResponseDto,
    }),
    ApiResponse({
      status: 400,
      description: 'Parámetros de cierre o consumos de insumo inválidos',
      type: BadRequestErrorDto,
    }),
    ApiResponse({
      status: 404,
      description: 'Inspección no encontrada',
      type: NotFoundErrorDto,
    }),
    ApiResponse({
      status: 409,
      description: 'La inspección ya se encuentra cerrada y bloqueada permanentemente',
      type: ConflictErrorDto,
    }),
  );
}

export function ApiObtenerInspeccionPorIdDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Obtener detalle completo de una inspección por ID',
      description:
        'Retorna estado, participantes y el snapshot_catalogos congelado de la Sección 13. Con estado OBSERVADO (devuelta al ' +
        'técnico, GAF-48) incluye `observacion` con el motivo; en otro estado `observacion` es null.',
    }),
    ApiParam({
      name: 'id',
      description: 'UUID de la inspección',
      example: 'insp-1111111-1111-1111-1111-111111111111',
    }),
    ApiResponse({
      status: 200,
      description: 'Inspección encontrada',
      type: InspeccionDetalleResponseDto,
    }),
    ApiResponse({
      status: 400,
      description: 'UUID de inspección inválido',
      type: BadRequestErrorDto,
    }),
    ApiResponse({
      status: 404,
      description: 'Inspección no encontrada',
      type: NotFoundErrorDto,
    }),
  );
}

export function ApiConsultarInspeccionDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Consultar inspección activa por servicioId (usado por frontend web/móvil)',
      description:
        'Sin visitaId: devuelve la inspección abierta (BORRADOR) del servicio; las cerradas de visitas anteriores no se ' +
        'devuelven y la app abre un borrador nuevo para la visita siguiente. Con visitaId: devuelve la inspección de esa ' +
        'visita, también si ya está cerrada, para que la app bloquee esa visita. Un Técnico solo ve inspecciones en ' +
        'las que participa: con visitaId, la de otro técnico responde 403; sin visitaId, responde null (no bloquea).',
    }),
    ApiQuery({ name: 'servicioId', required: true, description: 'Servicio contratado' }),
    ApiQuery({ name: 'visitaId', required: false, description: 'Visita programada que se atiende (UUID)' }),
    ApiResponse({
      status: 200,
      description: 'Inspección abierta del servicio (o null si no hay ninguna abierta)',
      type: InspeccionResponseDto,
    }),
    ApiResponse({
      status: 400,
      description: 'UUID de servicio contratado inválido',
      type: BadRequestErrorDto,
    }),
  );
}

export function ApiConsultarAuditoriaDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Consultar bitácora de auditoría de una inspección (Sección 8.4 / GAP-03)',
      description:
        'Obtiene el historial de eventos persistidos en inspecciones_auditoria (creación, cierre, guardado) asociados a la inspección.',
    }),
    ApiParam({
      name: 'id',
      description: 'UUID de la inspección',
      example: 'insp-1111111-1111-1111-1111-111111111111',
    }),
    ApiResponse({
      status: 200,
      description: 'Eventos de auditoría de la inspección',
    }),
    ApiResponse({
      status: 400,
      description: 'UUID de inspección inválido',
      type: BadRequestErrorDto,
    }),
  );
}

export function ApiSincronizarInspeccionDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Sincronizar lote de operaciones offline de campo (sync.v1 - GAP-02)',
      description:
        'Recibe y procesa idempotentemente un lote de operaciones capturadas en campo por técnicos, resolviendo colisiones y registrando auditoría. ' +
        'Acepta inspecciones en BORRADOR y en OBSERVADO (devueltas al técnico para corregir, GAF-48).',
    }),
    ApiParam({
      name: 'id',
      description: 'UUID de la inspección a sincronizar',
      example: 'insp-1111111-1111-1111-1111-111111111111',
    }),
    ApiResponse({
      status: 201,
      description: 'Lote de sincronización procesado exitosamente',
      type: LoteSyncResponseDto,
    }),
    ApiResponse({
      status: 400,
      description: 'Parámetros o payload de operación inválidos',
      type: BadRequestErrorDto,
    }),
    ApiResponse({
      status: 404,
      description: 'Inspección no encontrada',
      type: NotFoundErrorDto,
    }),
    ApiResponse({
      status: 409,
      description: 'La inspección no está en BORRADOR ni OBSERVADO (cerrada) y no acepta sincronizaciones',
      type: ConflictErrorDto,
    }),
  );
}

export function ApiListarMisServiciosDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Listar servicios cerrados u observados del técnico autenticado (GAF-104, GAF-48)',
      description:
        'Devuelve las inspecciones CERRADO donde el técnico participó (solo lectura) y las OBSERVADO, devueltas para corregir: ' +
        'estas traen `observacion` {motivo, fecha, autor, documentoId, documentoCodigo}; en las demás `observacion` es null.',
    }),
    ApiResponse({
      status: 200,
      description: 'Listado de servicios del técnico',
    }),
  );
}

export function ApiSolicitarCorreccionDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Solicitar corrección sobre un servicio cerrado a supervisión (GAF-104)',
      description:
        'Permite al operador técnico solicitar una corrección sobre un servicio ya cerrado, registrando el motivo en auditoría para que lo apruebe o gestione supervisión.',
    }),
    ApiParam({
      name: 'id',
      description: 'UUID de la inspección cerrada a corregir',
      example: 'insp-1111111-1111-1111-1111-111111111111',
    }),
    ApiResponse({
      status: 200,
      description: 'Solicitud de corrección registrada y enviada a supervisión',
    }),
    ApiResponse({
      status: 400,
      description: 'Motivo inválido o la inspección no está cerrada',
      type: BadRequestErrorDto,
    }),
    ApiResponse({
      status: 403,
      description: 'El técnico no tiene permisos sobre esta inspección',
    }),
    ApiResponse({
      status: 404,
      description: 'Inspección no encontrada',
      type: NotFoundErrorDto,
    }),
  );
}

export function ApiObtenerDatosCorreccionDoc() {
  return applyDecorators(
    ApiOperation({
      summary: 'Datos para corregir una inspección devuelta (OBSERVADO)',
      description:
        'Devuelve lo último que el técnico envió (formulario de campo y acta DRT, con la ubicación de cada estación en ' +
        'el mapa) y la configuración del servicio (sede, tipo, certificado, insumos y equipos; incluye los del último ' +
        'cierre aunque ya no estén autorizados). La app los usa para reabrir la corrección sin volver a llenarlo todo. ' +
        'El DNI del personal solo vuelve al técnico que envió ese formulario: a otro técnico participante se le ' +
        'devuelve vacío. Un técnico solo consulta inspecciones donde participa.',
    }),
    ApiParam({
      name: 'id',
      description: 'UUID de la inspección en estado OBSERVADO',
      example: 'insp-1111111-1111-1111-1111-111111111111',
    }),
    ApiResponse({ status: 200, description: 'Datos de corrección', type: DatosCorreccionResponseDto }),
    ApiResponse({ status: 400, description: 'UUID de inspección inválido', type: BadRequestErrorDto }),
    ApiResponse({ status: 403, description: 'El técnico no participa en esta inspección' }),
    ApiResponse({ status: 404, description: 'Inspección o servicio no encontrado', type: NotFoundErrorDto }),
    ApiResponse({ status: 409, description: 'La inspección no está en estado OBSERVADO', type: ConflictErrorDto }),
  );
}
