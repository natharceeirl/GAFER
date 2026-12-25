import { describe, expect, it } from 'vitest';
import { LARGO_MAXIMO_CLAVE_CAMPO, LARGO_MAXIMO_VALOR_CAMPO, camposAdicionalesDe, camposExtraDe, validarCamposAdicionales } from './campos-adicionales';

describe('campos adicionales del cliente (spec §7.1: el Administrador los agrega sin programar)', () => {
  it('separa los campos editables (texto, número o sí/no) de la anticipación y de los datos que no son texto', () => {
    expect(camposAdicionalesDe({ anticipacionAlertaDias: 45, sector: 'Privado', turnos: 3, certificado: true, mapa: { a: 1 } })).toEqual({
      editables: [
        { clave: 'sector', valor: 'Privado' },
        { clave: 'turnos', valor: '3' },
        { clave: 'certificado', valor: 'true' },
      ],
      ocultos: { mapa: { a: 1 } },
    });
    expect(camposAdicionalesDe(undefined)).toEqual({ editables: [], ocultos: {} });
  });

  it('arma camposExtra con los campos recortados, conserva los ocultos y pone la anticipación', () => {
    expect(camposExtraDe([{ clave: ' sector ', valor: ' Privado ' }, { clave: 'Nivel de tensión', valor: '220 kV' }], { mapa: { a: 1 } }, 30)).toEqual({
      mapa: { a: 1 },
      sector: 'Privado',
      'Nivel de tensión': '220 kV',
      anticipacionAlertaDias: 30,
    });
  });

  it('valida nombre y valor obligatorios, nombres únicos, reservados y largos', () => {
    expect(validarCamposAdicionales([])).toBeUndefined();
    expect(validarCamposAdicionales([{ clave: 'sector', valor: 'Privado' }])).toBeUndefined();
    expect(validarCamposAdicionales([{ clave: ' ', valor: 'x' }])).toBe('Cada campo adicional necesita un nombre y un valor.');
    expect(validarCamposAdicionales([{ clave: 'sector', valor: '' }])).toBe('Cada campo adicional necesita un nombre y un valor.');
    expect(validarCamposAdicionales([{ clave: 'Sector', valor: 'a' }, { clave: 'sector ', valor: 'b' }])).toBe('El campo «sector» está repetido.');
    expect(validarCamposAdicionales([{ clave: 'anticipacionAlertaDias', valor: '5' }])).toBe('«anticipacionAlertaDias» es un nombre reservado del sistema.');
    expect(validarCamposAdicionales([{ clave: 'x'.repeat(LARGO_MAXIMO_CLAVE_CAMPO + 1), valor: 'a' }])).toBe(
      `El nombre de un campo admite hasta ${LARGO_MAXIMO_CLAVE_CAMPO} caracteres.`,
    );
    expect(validarCamposAdicionales([{ clave: 'a', valor: 'x'.repeat(LARGO_MAXIMO_VALOR_CAMPO + 1) }])).toBe(
      `El valor de un campo admite hasta ${LARGO_MAXIMO_VALOR_CAMPO} caracteres.`,
    );
  });
});
