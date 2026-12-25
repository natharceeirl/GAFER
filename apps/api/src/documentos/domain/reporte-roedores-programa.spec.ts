import { accionesCorrectivasPendientes, cumplimientoDelPrograma, itemsDeRecomendaciones } from './reporte-roedores-programa';

describe('cumplimientoDelPrograma (§10.2 barra de progreso)', () => {
  const visitas = [
    { id: 'v1', fecha: '2026-01-10', ejecutada: true },
    { id: 'v2', fecha: '2026-02-10', ejecutada: false },
    { id: 'v3', fecha: '2026-03-10', ejecutada: true },
    { id: 'v4', fecha: '2026-04-10', ejecutada: false },
    { id: 'v5', fecha: '2026-05-10', ejecutada: true },
  ];

  it('cuenta las visitas realizadas hasta la del reporte sobre todas las programadas del contrato', () => {
    expect(cumplimientoDelPrograma(visitas, { id: 'v3', fecha: '2026-03-10' })).toEqual({
      realizadas: 2,
      programadas: 5,
      porcentaje: 40,
      desde: '2026-01-10',
      hasta: '2026-05-10',
    });
  });

  it('la visita del reporte cuenta como realizada aunque su inspección aún no figure cerrada', () => {
    expect(cumplimientoDelPrograma(visitas, { id: 'v4', fecha: '2026-04-10' })?.realizadas).toBe(3);
  });

  it('sin visitas programadas no hay cumplimiento que mostrar', () => {
    expect(cumplimientoDelPrograma([], { id: 'v1', fecha: '2026-01-10' })).toBeNull();
  });
});

describe('itemsDeRecomendaciones', () => {
  it('separa un texto libre por líneas y viñetas, y descarta lo vacío', () => {
    expect(itemsDeRecomendaciones(['- Sellar la puerta del almacén.\n• Retirar cartones\n\n', 'Mantener el orden'])).toEqual([
      'Sellar la puerta del almacén.',
      'Retirar cartones',
      'Mantener el orden',
    ]);
  });
});

describe('accionesCorrectivasPendientes (§10.2): recomendaciones que se repiten de visitas anteriores', () => {
  const anteriores = [
    { fecha: '2026-01-10', recomendaciones: ['Sellar la puerta del almacén.', 'Retirar cartones'] },
    { fecha: '2026-02-10', recomendaciones: ['sellar  la puerta del almacén', 'Podar el jardín'] },
    { fecha: '2026-03-10', recomendaciones: [] },
  ];

  it('lista las de la visita que ya se habían dado antes, con la primera fecha y cuántas visitas la repiten', () => {
    expect(accionesCorrectivasPendientes(['Sellar la puerta del almacén.', 'Retirar cartones', 'Colocar malla en ductos'], anteriores)).toEqual([
      { recomendacion: 'Sellar la puerta del almacén.', desde: '2026-01-10', visitas: 3 },
      { recomendacion: 'Retirar cartones', desde: '2026-01-10', visitas: 2 },
    ]);
  });

  it('una recomendación que no se repite en la visita actual se da por atendida; sin anteriores no hay pendientes', () => {
    expect(accionesCorrectivasPendientes(['Colocar malla en ductos'], anteriores)).toEqual([]);
    expect(accionesCorrectivasPendientes(['Retirar cartones'], [])).toEqual([]);
  });

  it('compara sin distinguir mayúsculas, espacios ni el punto final, y no repite la misma recomendación', () => {
    expect(accionesCorrectivasPendientes(['PODAR EL JARDÍN.', 'Podar el jardín'], anteriores)).toEqual([
      { recomendacion: 'PODAR EL JARDÍN.', desde: '2026-02-10', visitas: 2 },
    ]);
  });
});
