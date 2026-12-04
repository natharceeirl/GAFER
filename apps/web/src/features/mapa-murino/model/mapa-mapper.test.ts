import { describe, expect, it } from 'vitest';
import { mapaVisitaApi, planoApi, visitaApi, estacionApi, imagenApi } from '../pruebas/api-mapa-simulada';
import { creacionDePlano, mapaDeApi, planoDeApi, puedeCrearPlanos, visitasDeApi } from './mapa-mapper';

describe('mapa-mapper', () => {
  it('planoDeApi conserva el terreno del plano', () => {
    const plano = planoApi({ nombre: 'Almacén', cerrado: false, puntos: [{ x: 1, y: 2 }] });
    expect(planoDeApi(plano)).toEqual({ id: plano.id, nombre: 'Almacén', puntos: [{ x: 1, y: 2 }], cerrado: false, imagen: null });
  });

  it('planoDeApi trae la imagen vigente con las estaciones ubicadas por id (GAF-101)', () => {
    const plano = planoApi({ imagen: imagenApi({ ubicaciones: [{ estacionId: 'e1', posicion: { x: 0.25, y: 0.5 } }] }) });
    expect(planoDeApi(plano).imagen).toEqual({
      version: 1,
      url: 'https://almacen.test/planos/fondo.png',
      vigenteDesde: '2026-10-01',
      ubicaciones: { e1: { x: 0.25, y: 0.5 } },
      heredadas: [],
    });
  });

  it('mapaDeApi trae la imagen con que se ve la visita, o null en un plano de cuadrícula', () => {
    expect(mapaDeApi(mapaVisitaApi()).imagen).toBeNull();
    expect(mapaDeApi(mapaVisitaApi({ imagen: imagenApi({ version: 2 }) })).imagen?.version).toBe(2);
  });

  it('mapaDeApi separa las estaciones cuya ubicación se tomó de otra versión de la imagen', () => {
    const imagen = imagenApi({
      ubicaciones: [
        { estacionId: 'e1', posicion: { x: 0.25, y: 0.5 } },
        { estacionId: 'e2', posicion: { x: 0.7, y: 0.3 }, posicionHeredada: true },
      ],
    });
    expect(mapaDeApi(mapaVisitaApi({ imagen })).imagen).toMatchObject({
      ubicaciones: { e1: { x: 0.25, y: 0.5 }, e2: { x: 0.7, y: 0.3 } },
      heredadas: ['e2'],
    });
  });

  it('visitasDeApi ordena las visitas de la más antigua a la más reciente', () => {
    const vieja = visitaApi({ visitaId: 'b1111111-1111-4111-8111-111111111111', fecha: '2026-10-01', estaciones: 3 });
    const nueva = visitaApi({ visitaId: 'b2222222-2222-4222-8222-222222222222', fecha: '2026-10-15', estaciones: 4 });
    expect(visitasDeApi([nueva, vieja])).toEqual([
      { id: vieja.visitaId, fecha: '2026-10-01', estaciones: 3 },
      { id: nueva.visitaId, fecha: '2026-10-15', estaciones: 4 },
    ]);
  });

  it('mapaDeApi ordena las estaciones por número y separa reubicadas e instaladas', () => {
    const dos = estacionApi({ id: 'e2222222-2222-4222-8222-222222222222', numero: 2, reubicadaDesde: { x: 10, y: 10 } });
    const uno = estacionApi({ id: 'e1111111-1111-4111-8111-111111111111', numero: 1, instaladaEnVisita: true });
    const mapa = mapaDeApi(mapaVisitaApi({ estaciones: [dos, uno] }));

    expect(mapa.estaciones.map((e) => e.estacion.numero)).toEqual([1, 2]);
    expect(mapa.reubicaciones).toEqual([{ id: dos.estacion.id, desde: { x: 10, y: 10 } }]);
    expect(mapa.nuevas).toEqual([uno.estacion.id]);
    expect(mapa.estaciones[0]).toMatchObject({ posicion: uno.posicion, historial: [], instaladaEnVisita: true });
  });

  it('creacionDePlano recorta el nombre y envía el contorno', () => {
    expect(creacionDePlano({ nombre: '  Planta baja ', puntos: [{ x: 0, y: 0 }], cerrado: true })).toEqual({
      nombre: 'Planta baja',
      puntos: [{ x: 0, y: 0 }],
      cerrado: true,
    });
  });

  it('solo Administrador y Supervisor crean planos', () => {
    expect(puedeCrearPlanos('ADMINISTRADOR')).toBe(true);
    expect(puedeCrearPlanos('SUPERVISOR')).toBe(true);
    expect(puedeCrearPlanos('TECNICO_OPERADOR')).toBe(false);
  });
});
