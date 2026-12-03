import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfirmarEvidenciaUseCase } from './confirmar-evidencia.usecase';
import { AutorizarEvidenciaUseCase } from './autorizar-evidencia.usecase';
import { InspeccionEvidenciaPort } from '../domain/ports/inspeccion-evidencia.port';
import { ArchivoAlmacenadoPort } from '../../shared/ports/archivo-almacenado.port';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';

const CERRADA = '11111111-2222-4333-8444-555555555552';
const TECNICO = 't-1';
const CLAVE = `inspections/INS_${CERRADA}/photos/PH_a1.jpg`;
const SIN_REGISTRO = `inspections/INS_${CERRADA}/photos/PH_nueva.jpg`;

const usuario = (cargo: TokenPayload['cargo'], id = TECNICO): TokenPayload =>
  ({ id, dni: '1', usuario: 'U', cargo, nombreCompleto: 'U', exp: 0 }) as TokenPayload;

function montar() {
  const marcadas: string[] = [];
  const registradas = new Set([CLAVE]);
  const puerto: InspeccionEvidenciaPort = {
    buscar: async (id) => (id === CERRADA ? { estado: 'CERRADO', participantes: [TECNICO] } : null),
    buscarEvidencia: async (clave) => (registradas.has(clave) ? { recibida: marcadas.includes(clave) } : null),
    marcarRecibida: async (clave) => {
      if (!registradas.has(clave)) return false;
      if (!marcadas.includes(clave)) marcadas.push(clave);
      return true;
    },
  };
  const almacenados = new Set<string>();
  const archivos: ArchivoAlmacenadoPort = { existe: async (clave) => almacenados.has(clave) };
  const usecase = new ConfirmarEvidenciaUseCase(new AutorizarEvidenciaUseCase(puerto), puerto, archivos);
  return { usecase, almacenados, marcadas };
}

describe('ConfirmarEvidenciaUseCase (GAF-39): el teléfono confirma que subió una foto o firma', () => {
  it('si el archivo no está en el almacenamiento responde 409 y no marca nada', async () => {
    const { usecase, marcadas } = montar();
    await expect(usecase.ejecutar(CLAVE, usuario('TECNICO_OPERADOR'))).rejects.toThrow(ConflictException);
    expect(marcadas).toEqual([]);
  });

  it('con el archivo en el almacenamiento la marca RECIBIDA; confirmar otra vez da lo mismo', async () => {
    const { usecase, almacenados, marcadas } = montar();
    almacenados.add(CLAVE);

    const primera = await usecase.ejecutar(CLAVE, usuario('TECNICO_OPERADOR'));
    const segunda = await usecase.ejecutar(CLAVE, usuario('TECNICO_OPERADOR'));

    expect(primera).toEqual({ key: CLAVE, estado: 'RECIBIDA', registrada: true });
    expect(segunda).toEqual(primera);
    expect(marcadas).toEqual([CLAVE]);
  });

  it('un archivo que la sincronización todavía no referencia: llegó, pero no hay evidencia que marcar', async () => {
    const { usecase, almacenados } = montar();
    almacenados.add(SIN_REGISTRO);
    expect(await usecase.ejecutar(SIN_REGISTRO, usuario('TECNICO_OPERADOR'))).toEqual({
      key: SIN_REGISTRO,
      estado: 'RECIBIDA',
      registrada: false,
    });
  });

  it('un técnico que no participa en la inspección no confirma (403)', async () => {
    const { usecase, almacenados } = montar();
    almacenados.add(CLAVE);
    await expect(usecase.ejecutar(CLAVE, usuario('TECNICO_OPERADOR', 't-9'))).rejects.toThrow(ForbiddenException);
  });
});
