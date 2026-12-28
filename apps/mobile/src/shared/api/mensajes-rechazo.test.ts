import { describe, it, expect } from 'vitest';
import { traducirRechazo } from './mensajes-rechazo';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

describe('mensajes de rechazo del servidor (D1)', () => {
  it.each([
    ['VISITA_INEXISTENTE', 'La visita ya no existe en el sistema: toque Descartar.'],
    ['VISITA_DE_OTRO_TECNICO', 'La visita está asignada a otro técnico.'],
    ['SERVICIO_INACTIVO', 'El servicio ya no está activo.'],
    ['NO_PARTICIPA', 'Usted no figura como participante de este servicio.'],
    ['INSPECCION_CERRADA', 'El servicio ya fue cerrado por otro técnico'],
    ['TECNICO_NO_REGISTRADO', 'Su usuario no figura en Personal.'],
    ['INSPECCION_INEXISTENTE', 'El servicio ya no existe en el sistema: toque Descartar.'],
    ['INSPECCION_DE_OTRA_VISITA', 'El servicio tiene abierta la visita de otro técnico'],
  ])('por código %s: dice qué pasó y qué hacer', (codigo, esperado) => {
    const texto = traducirRechazo({ codigo, mensaje: 'La visita 1d2c3b4a-0000-4000-8000-000000000001 no existe' });
    expect(texto).toContain(esperado);
    expect(texto).toMatch(/Descartar|Reintentar/);
    expect(texto).not.toMatch(UUID);
    expect(texto).not.toMatch(/HTTP|\b40\d\b/);
  });

  it.each([
    ['HTTP 400: La visita 1d2c3b4a-0000-4000-8000-000000000001 no existe o no pertenece al servicio 1d2c3b4a-0000-4000-8000-000000000002', 'La visita ya no existe'],
    ['La visita está asignada a otro técnico: no puede abrir ni sumarse a su inspección', 'asignada a otro técnico'],
    ['HTTP 403: El servicio no está activo: no admite atenciones en sede', 'ya no está activo'],
    ['No participa en esta inspección: no puede sincronizarla', 'no figura como participante'],
    ['No tiene permisos para cerrar servicios de otros técnicos', 'no figura como participante'],
    ['HTTP 409: La inspección está cerrada y no acepta más sincronizaciones de campo (Sección 8.2)', 'ya fue cerrado'],
    ['La inspección ya está cerrada y bloqueada contra ediciones', 'ya fue cerrado'],
    ['La persona 1d2c3b4a-0000-4000-8000-000000000001 de la sesión no existe en el personal', 'no figura en Personal'],
    ['El actor con ID 1d2c3b4a-0000-4000-8000-000000000001 en la operación x no existe en el personal', 'no figura en Personal'],
    ['Inspección 1d2c3b4a-0000-4000-8000-000000000001 no encontrada', 'ya no existe en el sistema'],
  ])('sin código (servidor o envío anterior), reconoce «%s»', (mensaje, esperado) => {
    const texto = traducirRechazo({ mensaje });
    expect(texto).toContain(esperado);
    expect(texto).not.toMatch(UUID);
  });

  it('un motivo desconocido se muestra sin UUID ni código HTTP y con la acción a seguir', () => {
    const texto = traducirRechazo({ mensaje: 'HTTP 422: El plano 1d2c3b4a-0000-4000-8000-000000000001 no es válido' });
    expect(texto).toBe('El plano no es válido. Avise a su supervisor y toque Reintentar cuando lo resuelva.');
  });

  it('es idempotente: un mensaje ya traducido no cambia', () => {
    const una = traducirRechazo({ codigo: 'VISITA_INEXISTENTE', mensaje: '' });
    expect(traducirRechazo({ mensaje: una })).toBe(una);
    const otra = traducirRechazo({ mensaje: 'HTTP 422: El plano no es válido' });
    expect(traducirRechazo({ mensaje: otra })).toBe(otra);
  });

  it('sin motivo, un texto claro', () => {
    expect(traducirRechazo({ mensaje: '  ' })).toBe('El servidor rechazó el envío. Avise a su supervisor y toque Reintentar cuando lo resuelva.');
  });
});
