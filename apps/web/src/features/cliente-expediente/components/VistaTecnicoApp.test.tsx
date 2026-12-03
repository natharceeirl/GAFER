import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { VistaTecnicoApp } from './VistaTecnicoApp';
import type { ClienteFila } from '../model/clientes-mock';
import type { EstadoVisitasHoy, SedeTecnico } from '../model/vista-tecnico';

const cliente: ClienteFila = {
  id: 'c1',
  codigoCorto: 'DEMO',
  razonSocial: 'Empresa Demo S.A.C.',
  ruc: '20000000001',
  giro: 'Alimentos',
  direccionFiscal: 'Av. Principal 100',
  contacto: { nombre: 'Contacto Demo', cargo: 'Jefe de Planta', telefono: '900 000 001', correo: 'contacto@demo.pe' },
  ultimoServicio: null,
  proximoVencimiento: null,
  anticipacionAlertaDias: 30,
  estado: 'ACTIVO',
};

const sede = (visitasHoy: SedeTecnico['visitasHoy'] = []): SedeTecnico => ({
  id: 'p1',
  nombre: 'CSF_SUNNY',
  direccion: 'Parque Industrial',
  servicios: [],
  visitasHoy,
  estacionesRojo: [],
});

function mostrar(sedes: SedeTecnico[], estadoVisitasHoy: EstadoVisitasHoy) {
  render(<VistaTecnicoApp cliente={cliente} sedes={sedes} tecnico="Técnico Demo" estadoVisitasHoy={estadoVisitasHoy} onCerrar={() => {}} />);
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

describe('VistaTecnicoApp: estaciones en rojo', () => {
  afterEach(cleanup);

  it('lista las estaciones en rojo de la sede (alertas del panel) en un servicio DRT', () => {
    const conDrt: SedeTecnico = {
      ...sede(),
      servicios: [{ id: 's1', tipoId: 'DRT', tipo: 'DRT — Desratización', frecuencia: 'Quincenal', insumos: [], equipos: [], ultimaVisita: null }],
      estacionesRojo: [{ id: 'r1', numero: 4, plano: 'Plano general', proyectoId: 'p1', proyecto: 'CSF_SUNNY', fecha: '2026-11-28' }],
    };
    mostrar([conDrt], 'listo');

    expect(screen.getByText('1 estación en rojo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /CSF_SUNNY/ }));
    fireEvent.click(screen.getByRole('button', { name: /DRT — Desratización/ }));
    expect(screen.getByText('E-04 · Plano general')).toBeInTheDocument();
    expect(screen.getByText(/en rojo desde el 28\W+(de )?nov/i)).toBeInTheDocument();
  });
});
