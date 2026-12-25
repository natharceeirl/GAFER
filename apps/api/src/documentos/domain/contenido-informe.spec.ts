import { proyectarContenidoInforme } from './contenido-informe';
import { registroDesdeServicio } from './contenido-pdf-inspeccion';

describe('proyectarContenidoInforme: formulario configurable (§4.5, §4.12, §13)', () => {
  const vacio = { observaciones: [], recomendaciones: [] };

  it('lleva tipo de infestación, hallazgos por zona y campos personalizados', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', {
      tipoInfestacion: 'Roedores',
      hallazgos: ['Excretas frescas'],
      hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
      camposPersonalizados: [{ campoId: 'c1', bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', tipo: 'NUMERO', valor: 4 }],
    });
    const contenido = proyectarContenidoInforme(null, null, {}, [], registro, vacio, null);
    expect(contenido.diagnostico).toMatchObject({ tipoInfestacion: 'Roedores', hallazgosZona: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }] });
    expect(contenido.camposPersonalizados).toEqual([{ bloque: 'DIAGNOSTICO', etiqueta: 'Temperatura de cámara', valor: '4' }]);
  });

  it('el tipo de cebo usa la etiqueta congelada en el snapshot', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_DRT', { tipoCebo: 'PELLETS' });
    const snapshot = { etiquetas: { 'tipos-cebo': { PELLETS: 'Pellet granulado' } } };
    expect(proyectarContenidoInforme(null, null, snapshot, [], registro, vacio, null).drt?.tipoCeboEtiqueta).toBe('Pellet granulado');
    expect(proyectarContenidoInforme(null, null, {}, [], registro, vacio, null).drt?.tipoCeboEtiqueta).toBe('Pellets');
  });

  it('sin campos personalizados no agrega la lista', () => {
    const registro = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', { hallazgos: [] });
    expect(proyectarContenidoInforme(null, null, {}, [], registro, vacio, null)).not.toHaveProperty('camposPersonalizados');
  });
});
