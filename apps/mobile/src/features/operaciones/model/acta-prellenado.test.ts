import { describe, it, expect } from 'vitest';
import type { ActaServicioDrtBorrador } from '@gafer/contracts';
import { prellenarActaDesdeFormulario } from './acta-prellenado';

function acta(parcial: Partial<ActaServicioDrtBorrador> = {}): ActaServicioDrtBorrador {
  return {
    servicioId: '2d28d740-8716-4bd3-8f94-71019c34a493',
    clienteRazonSocial: 'Cliente Demo',
    sedeDireccion: 'Km 12',
    fecha: '',
    horaInicio: '',
    horaTermino: '',
    roedoresDetectados: [],
    resultadosRecomendaciones: '',
    observacionesCliente: '',
    firmas: {
      personalResponsableNombre: 'Juan Perez',
      personalResponsableCargo: 'TECNICO_OPERADOR',
      clienteConformidadNombre: '',
      clienteConformidadCargo: '',
      fecha: '2026-11-30',
      responsableNoDisponible: false,
    },
    planillaEstaciones: [],
    fotos: [],
    ...parcial,
  } as ActaServicioDrtBorrador;
}

describe('prellenarActaDesdeFormulario', () => {
  it('llena fecha y hora de inicio vacías con las del formulario general', () => {
    const r = prellenarActaDesdeFormulario(acta(), { fecha: '2026-11-29', horaInicio: '08:30' });
    expect(r.fecha).toBe('2026-11-29');
    expect(r.horaInicio).toBe('08:30');
    expect(r.horaTermino).toBe('');
  });

  it('nunca pisa un valor que el acta ya tiene', () => {
    const original = acta({ fecha: '2026-11-30', horaInicio: '09:00' });
    const r = prellenarActaDesdeFormulario(original, { fecha: '2026-11-29', horaInicio: '08:30' });
    expect(r).toBe(original);
    expect(r.fecha).toBe('2026-11-30');
    expect(r.horaInicio).toBe('09:00');
  });

  it('completa solo lo que falta y no inventa nada sin formulario', () => {
    const parcial = prellenarActaDesdeFormulario(acta({ fecha: '2026-11-30' }), { fecha: '2026-11-29', horaInicio: '08:30' });
    expect(parcial.fecha).toBe('2026-11-30');
    expect(parcial.horaInicio).toBe('08:30');
    const sinNada = acta();
    expect(prellenarActaDesdeFormulario(sinNada, undefined)).toBe(sinNada);
    expect(prellenarActaDesdeFormulario(sinNada, { fecha: '', horaInicio: '  ' })).toBe(sinNada);
  });

  it('prellena las áreas vacías con el área del formulario o con el nombre de la sede', () => {
    const original = acta({ areas: '  ' });
    expect(prellenarActaDesdeFormulario(original, { areas: ' Almacén ', proyectoNombre: 'Planta Norte' }).areas).toBe('Almacén');
    const desdeSede = prellenarActaDesdeFormulario(original, { areas: ' ', proyectoNombre: 'Planta Norte' });
    expect(desdeSede.areas).toBe('Planta Norte');
    expect(desdeSede.areaTratadaM2).toBeUndefined();
  });

  it('conserva el área registrada por el técnico', () => {
    const original = acta({ areas: 'Perímetro', areaTratadaM2: 250 });
    expect(prellenarActaDesdeFormulario(original, { proyectoNombre: 'Planta Norte' })).toBe(original);
  });
});
