import { createContext, useContext, useState, type ReactNode } from 'react';
import { fechaLocal } from '../../../shared/lib/fecha';
import type { VisitaProgramada } from './programacion';

/**
 * Visitas de ejemplo que aún usan el tablero ("Servicios de hoy") y la vista del técnico del expediente, ambos sobre
 * la cartera de ejemplo. La pantalla de Programación ya trabaja contra el API (GAF-72) y no usa este contexto.
 */
function visitasIniciales(): VisitaProgramada[] {
  const hoy = fechaLocal();
  const manana = fechaLocal(1);
  return [
    { id: 'v1', fecha: hoy, hora: '08:00', clienteId: 'c1', proyectoId: 'p1', servicioId: 's-p1-drt', tecnicoTitularId: 'p2', observaciones: '', estadoCampo: 'EN_REVISION' },
    { id: 'v2', fecha: hoy, hora: '10:30', clienteId: 'c2', proyectoId: 'p2', servicioId: 's-p2-dsf', tecnicoTitularId: 'p3', observaciones: 'Coordinar ingreso con vigilancia.', estadoCampo: 'EN_CURSO' },
    { id: 'v3', fecha: hoy, hora: '15:00', clienteId: 'c1', proyectoId: 'p1', servicioId: 's-p1-lra', tecnicoTitularId: null, observaciones: '', estadoCampo: 'PENDIENTE' },
    { id: 'v4', fecha: manana, hora: '09:00', clienteId: 'c4', proyectoId: 'p2', servicioId: 's-p2-dsf', tecnicoTitularId: 'p2', observaciones: '', estadoCampo: 'PENDIENTE' },
  ];
}

interface ProgramacionContexto {
  visitas: VisitaProgramada[];
}

const Contexto = createContext<ProgramacionContexto | null>(null);

export function ProgramacionProvider({ children }: { children: ReactNode }) {
  const [visitas] = useState<VisitaProgramada[]>(visitasIniciales);
  return <Contexto.Provider value={{ visitas }}>{children}</Contexto.Provider>;
}

export function useProgramacion(): ProgramacionContexto {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error('useProgramacion debe usarse dentro de ProgramacionProvider');
  return ctx;
}
