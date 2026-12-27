import { priorizarFotosReporteRoedores } from './fotos-reporte-roedores';

describe('priorizarFotosReporteRoedores', () => {
  it('deja espacio en las primeras 12 fotos para incidencias descritas en el pie, descripción o metadatos', () => {
    const normales = Array.from({ length: 12 }, (_, i) => ({ id: `normal-${i + 1}`, descripcion: 'Vista general de la estación' }));
    const descripcion = { id: 'consumo', descripcion: 'Consumo en estación #3' };
    const pie = { id: 'extraviada', pie: 'Estación EXTRAVIADA' };
    const metadatos = { id: 'danada', metadatos: { estado: 'ESTACION_DAÑADA' } };
    const fotos = [...normales, descripcion, pie, metadatos];

    const ordenadas = priorizarFotosReporteRoedores(fotos, (foto) => [
      'descripcion' in foto ? foto.descripcion : undefined,
      'pie' in foto ? foto.pie : undefined,
      'metadatos' in foto ? foto.metadatos?.estado : undefined,
    ]);

    expect(ordenadas.slice(0, 12)).toEqual([descripcion, pie, metadatos, ...normales.slice(0, 9)]);
    expect(ordenadas.slice(12)).toEqual(normales.slice(9));
    expect(fotos.slice(0, 12)).toEqual(normales);
  });

  it('reconoce actividad y capturas con o sin tildes e ignora coincidencias dentro de otra palabra', () => {
    const textos = [null, 'Dispositivo desactivado', 'Trampa activada', 'Roedores', 'CAPTURA', 'Punto crítico', 'Estado critico'];
    expect(priorizarFotosReporteRoedores(textos, (texto) => [texto])).toEqual([
      'Trampa activada', 'Roedores', 'CAPTURA', 'Punto crítico', 'Estado critico', null, 'Dispositivo desactivado',
    ]);
  });
});
