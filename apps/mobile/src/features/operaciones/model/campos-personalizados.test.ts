import { describe, it, expect } from 'vitest';
import type { CampoPersonalizado } from '@gafer/contracts';
import {
  bloqueCierreDe,
  cambiarValorCampo,
  cambiarZonaHallazgo,
  erroresCamposPersonalizados,
  sincronizarCamposPersonalizados,
  zonaDeHallazgo,
} from './campos-personalizados';

const def = (extra: Partial<CampoPersonalizado>): CampoPersonalizado => ({
  id: 'c1',
  tipoServicio: null,
  bloque: 'DIAGNOSTICO',
  etiqueta: 'Temperatura de cámara',
  tipo: 'NUMERO',
  requerido: true,
  opciones: [],
  orden: 0,
  activo: true,
  ...extra,
});

describe('Campos personalizados en el formulario de campo (§4.5)', () => {
  it('agrega los campos del servicio con la definición congelada y conserva lo ya respondido', () => {
    const inicial = sincronizarCamposPersonalizados({ tipoServicio: 'DSS' }, [
      def({}),
      def({ id: 'c2', tipoServicio: 'DRT', etiqueta: 'Solo DRT' }),
      def({ id: 'c3', bloque: 'CONFORMIDAD', tipo: 'LISTA', opciones: ['Mañana', 'Tarde'], etiqueta: 'Turno', requerido: false }),
    ]);
    expect(inicial.map((c) => c.campoId)).toEqual(['c1', 'c3']);
    expect(inicial[1]).toEqual({ campoId: 'c3', bloque: 'CONFORMIDAD', etiqueta: 'Turno', tipo: 'LISTA', requerido: false, opciones: ['Mañana', 'Tarde'], valor: null });

    const respondido = cambiarValorCampo(inicial, 'c1', 4);
    const tras = sincronizarCamposPersonalizados({ tipoServicio: 'DSS', camposPersonalizados: respondido }, [def({ etiqueta: 'Temperatura interior' })]);
    expect(tras).toEqual([{ ...respondido[0], etiqueta: 'Temperatura interior' }]);
  });

  it('un campo respondido que ya no se pide se conserva, sin exigirse', () => {
    const respondido = cambiarValorCampo(sincronizarCamposPersonalizados({ tipoServicio: 'DSS' }, [def({})]), 'c1', 3);
    const tras = sincronizarCamposPersonalizados({ tipoServicio: 'DSS', camposPersonalizados: respondido }, []);
    expect(tras).toEqual([{ ...respondido[0], requerido: false }]);
    expect(sincronizarCamposPersonalizados({ tipoServicio: 'DSS', camposPersonalizados: sincronizarCamposPersonalizados({ tipoServicio: 'DSS' }, [def({})]) }, [])).toEqual([]);
  });

  it('sin configuración descargada no cambia nada', () => {
    const actuales = sincronizarCamposPersonalizados({ tipoServicio: 'DSS' }, [def({})]);
    expect(sincronizarCamposPersonalizados({ tipoServicio: 'DSS', camposPersonalizados: actuales }, null)).toBe(actuales);
  });

  it('los obligatorios sin responder dan error en el paso de su bloque', () => {
    const campos = sincronizarCamposPersonalizados({ tipoServicio: 'DSS' }, [
      def({}),
      def({ id: 'c2', bloque: 'METODOS', tipo: 'SI_NO', etiqueta: 'Se ventiló' }),
      def({ id: 'c3', bloque: 'CONFORMIDAD', tipo: 'TEXTO', etiqueta: 'Opcional', requerido: false }),
    ]);
    const { porBloque, porCampo } = erroresCamposPersonalizados(cambiarValorCampo(campos, 'c2', false));
    expect(porBloque).toEqual({ diagnostico: 'Complete: Temperatura de cámara.' });
    expect(porCampo).toEqual({ 'personalizado.c1': 'Este dato es obligatorio.' });
  });

  it('cada bloque del formulario se corrige en un paso', () => {
    expect(bloqueCierreDe('IDENTIFICACION')).toBe('personal');
    expect(bloqueCierreDe('ACCIONES')).toBe('diagnostico');
    expect(bloqueCierreDe('CERTIFICADO')).toBe('conformidad');
    expect(bloqueCierreDe('INSUMOS')).toBe('insumos');
  });
});

describe('Hallazgos por zona (§4.12)', () => {
  it('asigna, cambia y quita la zona de un hallazgo', () => {
    const una = cambiarZonaHallazgo(undefined, 'Excretas', 'Almacén');
    expect(una).toEqual([{ hallazgo: 'Excretas', zona: 'Almacén' }]);
    const cambiada = cambiarZonaHallazgo(una, 'Excretas', 'Cocina');
    expect(zonaDeHallazgo(cambiada, 'Excretas')).toBe('Cocina');
    expect(cambiarZonaHallazgo(cambiada, 'Excretas', '')).toEqual([]);
  });
});
