import { horarioDesdeRegistro } from './registro-servicio';

describe('horarioDesdeRegistro (§4 Identificación: hora de inicio y término)', () => {
  it('toma horaInicio y horaFin del formulario de campo', () => {
    expect(horarioDesdeRegistro('REGISTRO_SERVICIO_CAMPO', { horaInicio: '09:55', horaFin: '10:29' })).toEqual({ horaInicio: '09:55', horaFin: '10:29' });
  });

  it('toma horaInicio y horaTermino del acta DRT', () => {
    expect(horarioDesdeRegistro('REGISTRO_SERVICIO_DRT', { horaInicio: '08:00:00', horaTermino: '09:30' })).toEqual({ horaInicio: '08:00', horaFin: '09:30' });
  });

  it('descarta horas inválidas o vacías y lo que no es un registro del servicio', () => {
    expect(horarioDesdeRegistro('REGISTRO_SERVICIO_CAMPO', { horaInicio: '09:55', horaFin: '' })).toEqual({ horaInicio: '09:55', horaFin: null });
    expect(horarioDesdeRegistro('REGISTRO_SERVICIO_CAMPO', { horaInicio: '25:00', horaFin: 'mañana' })).toBeNull();
    expect(horarioDesdeRegistro('REGISTRO_ESTACION', { horaInicio: '09:55' })).toBeNull();
    expect(horarioDesdeRegistro('REGISTRO_SERVICIO_CAMPO', null)).toBeNull();
  });
});
