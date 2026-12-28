import { rutasRechazadas, validarDto } from '../../../shared/infrastructure/dto/validar-dto.spec-helper';
import { CumplimientoRecomendacionDto } from './panel-estadisticas.dto';

describe('CumplimientoRecomendacionDto', () => {
  it('recorta el texto, conserva un booleano falso e ignora el usuario enviado en el cuerpo', () => {
    expect(validarDto(CumplimientoRecomendacionDto, {
      texto: '  Sellar almacén ', cumplida: false, marcadoPor: 'OTRO',
    })).toEqual({ texto: 'Sellar almacén', cumplida: false });
  });

  it('rechaza texto vacío, booleanos en texto y campos ausentes', () => {
    expect(rutasRechazadas(CumplimientoRecomendacionDto, { texto: '  ', cumplida: 'true' })).toEqual(['texto', 'cumplida']);
    expect(rutasRechazadas(CumplimientoRecomendacionDto, {})).toEqual(['texto', 'cumplida']);
  });
});
