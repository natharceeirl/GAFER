import { anexosConInsumoDesdeSnapshot } from './contenido-pdf-inspeccion';
import { CorreccionNoPermitidaError, RolSinCorreccionError } from './correccion-contenido';
import {
  aplicarSeleccionAnexos,
  construirSeleccion,
  diferenciasSeleccion,
  disponiblesDe,
  exigirSeleccionPermitida,
  fotosDelPdf,
  incluidosDe,
  SELECCION_POR_DEFECTO,
  SeleccionInvalidaError,
  type SeleccionPdf,
} from './seleccion-pdf';

const INSUMO_A = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';
const INSUMO_B = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e60';
const foto = (n: number) => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, etiqueta: `Foto ${n}` });
const fotos = Array.from({ length: 25 }, (_, i) => foto(i + 1));

const anexos = anexosConInsumoDesdeSnapshot({
  insumos: [
    { insumoId: INSUMO_A, nombreHistorico: 'Cipermetrina 25', registroDigesa: 'D-1', fichaTecnicaKey: 'a/ficha.pdf', hojaMsdsKey: 'a/msds.pdf', resolucionKey: null },
    { insumoId: INSUMO_B, nombreHistorico: 'Deltametrina 5', registroDigesa: 'D-2', fichaTecnicaKey: 'b/ficha.pdf', hojaMsdsKey: 'b/msds.pdf', resolucionKey: 'b/res.pdf' },
    // Registro antiguo sin id: no se puede elegir, siempre lleva sus anexos.
    { nombreHistorico: 'Producto antiguo', registroDigesa: 'D-0', fichaTecnicaKey: 'x/ficha.pdf', hojaMsdsKey: null, resolucionKey: null },
  ],
});

describe('Selección de anexos y fotografías del PDF (dominio, Spec §4, §6.1, §9)', () => {
  describe('permisos', () => {
    const informe = (estado: string) => ({ tipo: 'INFORME' as const, estado: estado as never, inspeccionId: 'insp-1' });

    it.each(['CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO'])('el Administrador y el Supervisor eligen en %s', (estado) => {
      expect(() => exigirSeleccionPermitida(informe(estado), 'SUPERVISOR')).not.toThrow();
      expect(() => exigirSeleccionPermitida(informe(estado), 'ADMINISTRADOR')).not.toThrow();
    });

    it('el técnico no elige (403)', () => {
      expect(() => exigirSeleccionPermitida(informe('ENVIADO_A_REVISION'), 'TECNICO_OPERADOR')).toThrow(RolSinCorreccionError);
    });

    it.each(['APROBADO', 'ENVIADO', 'ANULADO'])('un informe %s no se cambia (409)', (estado) => {
      expect(() => exigirSeleccionPermitida(informe(estado), 'ADMINISTRADOR')).toThrow(CorreccionNoPermitidaError);
    });

    it('un reporte no lleva esta selección (409)', () => {
      expect(() => exigirSeleccionPermitida({ tipo: 'REPORTE', estado: 'ENVIADO_A_REVISION', inspeccionId: 'insp-1' }, 'SUPERVISOR'))
        .toThrow(CorreccionNoPermitidaError);
    });
  });

  describe('anexos', () => {
    it('por defecto el PDF lleva todos los anexos disponibles (comportamiento anterior)', () => {
      expect(anexos.map(disponiblesDe)).toEqual([['FICHA_TECNICA', 'HOJA_MSDS'], ['FICHA_TECNICA', 'HOJA_MSDS', 'RESOLUCION'], ['FICHA_TECNICA']]);
      expect(anexos.map((a) => incluidosDe(a, SELECCION_POR_DEFECTO))).toEqual(anexos.map(disponiblesDe));
      expect(aplicarSeleccionAnexos(anexos, SELECCION_POR_DEFECTO)).toEqual(anexos.map((a) => a.anexo));
    });

    it('marca como excluidos los anexos que se quitaron, sin perder sus claves', () => {
      const seleccion: SeleccionPdf = { ...SELECCION_POR_DEFECTO, anexosExcluidos: { [INSUMO_B]: ['FICHA_TECNICA', 'RESOLUCION'] } };
      const [a, b, antiguo] = aplicarSeleccionAnexos(anexos, seleccion);
      expect(a).toEqual(anexos[0].anexo);
      expect(b).toEqual({ ...anexos[1].anexo, excluidos: ['FICHA_TECNICA', 'RESOLUCION'] });
      expect(antiguo).toEqual(anexos[2].anexo);
      expect(incluidosDe(anexos[1], seleccion)).toEqual(['HOJA_MSDS']);
    });

    it('guarda lo que se excluye de cada insumo y conserva los demás', () => {
      const actual: SeleccionPdf = { ...SELECCION_POR_DEFECTO, anexosExcluidos: { [INSUMO_A]: ['HOJA_MSDS'] } };
      const nueva = construirSeleccion(actual, { version: 0, anexos: [{ insumoId: INSUMO_B, incluidos: ['HOJA_MSDS'] }] }, anexos, fotos);
      expect(nueva.anexosExcluidos).toEqual({ [INSUMO_A]: ['HOJA_MSDS'], [INSUMO_B]: ['FICHA_TECNICA', 'RESOLUCION'] });
      const todos = construirSeleccion(nueva, { version: 1, anexos: [{ insumoId: INSUMO_A, incluidos: ['HOJA_MSDS', 'FICHA_TECNICA'] }] }, anexos, fotos);
      expect(todos.anexosExcluidos).toEqual({ [INSUMO_B]: ['FICHA_TECNICA', 'RESOLUCION'] });
    });

    it('rechaza un insumo que no está en el informe o un anexo que no está en la biblioteca (400)', () => {
      expect(() => construirSeleccion(SELECCION_POR_DEFECTO, { version: 0, anexos: [{ insumoId: 'otro', incluidos: [] }] }, anexos, fotos))
        .toThrow(SeleccionInvalidaError);
      expect(() => construirSeleccion(SELECCION_POR_DEFECTO, { version: 0, anexos: [{ insumoId: INSUMO_A, incluidos: ['RESOLUCION'] }] }, anexos, fotos))
        .toThrow(/no tiene resolución/i);
    });
  });

  describe('fotografías', () => {
    it('por defecto, las primeras 20 por orden de captura', () => {
      expect(fotosDelPdf(fotos, SELECCION_POR_DEFECTO)).toEqual(fotos.slice(0, 20).map((f) => f.id));
    });

    it('con selección, las elegidas en su orden', () => {
      const elegidas = [fotos[22].id, fotos[0].id, fotos[7].id];
      expect(fotosDelPdf(fotos, { ...SELECCION_POR_DEFECTO, fotos: elegidas })).toEqual(elegidas);
      expect(fotosDelPdf(fotos, { ...SELECCION_POR_DEFECTO, fotos: [] })).toEqual([]);
    });

    it('construye la selección, vuelve al orden de captura con null y conserva lo guardado si no se envía', () => {
      const elegidas = [fotos[3].id, fotos[1].id];
      const conFotos = construirSeleccion(SELECCION_POR_DEFECTO, { version: 0, fotosSeleccionadas: elegidas }, anexos, fotos);
      expect(conFotos.fotos).toEqual(elegidas);
      expect(construirSeleccion(conFotos, { version: 1 }, anexos, fotos).fotos).toEqual(elegidas);
      expect(construirSeleccion(conFotos, { version: 1, fotosSeleccionadas: null }, anexos, fotos).fotos).toBeNull();
    });

    it('rechaza una fotografía que no es de la inspección del informe (400)', () => {
      expect(() => construirSeleccion(SELECCION_POR_DEFECTO, { version: 0, fotosSeleccionadas: ['11111111-1111-4111-8111-111111111111'] }, anexos, fotos))
        .toThrow(SeleccionInvalidaError);
    });
  });

  describe('diferencias para la auditoría', () => {
    it('un evento por insumo cuyo conjunto de anexos cambia, con lo original (todos)', () => {
      const despues: SeleccionPdf = { ...SELECCION_POR_DEFECTO, anexosExcluidos: { [INSUMO_B]: ['RESOLUCION'] } };
      expect(diferenciasSeleccion(SELECCION_POR_DEFECTO, despues, anexos, fotos)).toEqual([{
        campo: 'anexos',
        anterior: { insumoId: INSUMO_B, producto: 'Deltametrina 5', incluidos: ['FICHA_TECNICA', 'HOJA_MSDS', 'RESOLUCION'] },
        nuevo: { insumoId: INSUMO_B, producto: 'Deltametrina 5', incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'] },
        original: { insumoId: INSUMO_B, producto: 'Deltametrina 5', incluidos: ['FICHA_TECNICA', 'HOJA_MSDS', 'RESOLUCION'] },
      }]);
    });

    it('las fotografías se registran con su etiqueta, en el orden del PDF', () => {
      const despues: SeleccionPdf = { ...SELECCION_POR_DEFECTO, fotos: [fotos[4].id, fotos[0].id] };
      const [cambio] = diferenciasSeleccion(SELECCION_POR_DEFECTO, despues, anexos, fotos);
      expect(cambio.campo).toBe('fotosSeleccionadas');
      expect(cambio.anterior).toEqual(fotos.slice(0, 20).map(({ id, etiqueta }) => ({ id, etiqueta })));
      expect(cambio.nuevo).toEqual([{ id: fotos[4].id, etiqueta: 'Foto 5' }, { id: fotos[0].id, etiqueta: 'Foto 1' }]);
      expect(cambio.original).toEqual(cambio.anterior);
    });

    it('sin cambios efectivos no hay nada que registrar', () => {
      const igualQuePorDefecto: SeleccionPdf = { ...SELECCION_POR_DEFECTO, fotos: fotos.slice(0, 20).map((f) => f.id) };
      expect(diferenciasSeleccion(SELECCION_POR_DEFECTO, igualQuePorDefecto, anexos, fotos)).toEqual([]);
    });
  });
});
