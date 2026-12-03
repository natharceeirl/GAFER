import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { VistaTecnicoApp } from './VistaTecnicoApp';
import { CLIENTES_MOCK } from '../model/clientes-mock';
import type { EstadoVisitasHoy, SedeTecnico } from '../model/vista-tecnico';

const cliente = CLIENTES_MOCK.find((c) => c.codigoCorto === 'KALLPA')!;

const sede = (visitasHoy: SedeTecnico['visitasHoy'] = []): SedeTecnico => ({
  id: 'p1',
  nombre: 'CSF_SUNNY',
  direccion: 'Parque Industrial',
  servicios: [],
  visitasHoy,
  estacionesRojo: [],
});

function mostrar(sedes: SedeTecnico[], estadoVisitasHoy: EstadoVisitasHoy) {
  render(<VistaTecnicoApp cliente={cliente} sedes={sedes} tecnico="Juan Perez Gomez" estadoVisitasHoy={estadoVisitasHoy} onCerrar={() => {}} />);
}

describe('VistaTecnicoApp: visitas de hoy', () => {
  beforeAll(() => {
    // jsdom no implementa showModal.
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    }
  });
  afterEach(cleanup);

  it('avisa mientras se cargan las visitas de hoy', () => {
    mostrar([sede()], 'cargando');
    expect(screen.getByRole('status')).toHaveTextContent('Cargando las visitas de hoy…');
  });

  it('avisa si no se pudieron cargar las visitas de hoy', () => {
    mostrar([sede()], 'error');
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar las visitas de hoy.');
  });

  it('indica que no hay visitas hoy cuando ninguna sede tiene una', () => {
    mostrar([sede()], 'listo');
    expect(screen.getByText('Sin visitas programadas para hoy.')).toBeInTheDocument();
  });

  it('marca la hora de cada visita de hoy en su sede', () => {
    mostrar([sede([{ id: 'v1', hora: '08:30' }])], 'listo');
    expect(screen.getByText('Hoy 08:30')).toBeInTheDocument();
    expect(screen.queryByText('Sin visitas programadas para hoy.')).not.toBeInTheDocument();
  });
});
