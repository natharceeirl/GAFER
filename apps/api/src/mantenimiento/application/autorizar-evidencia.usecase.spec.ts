import { ForbiddenException } from '@nestjs/common';
import { AutorizarEvidenciaUseCase } from './autorizar-evidencia.usecase';
import { InspeccionDeEvidencia, InspeccionEvidenciaPort } from '../domain/ports/inspeccion-evidencia.port';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';

const ABIERTA = '11111111-2222-4333-8444-555555555551';
const CERRADA = '11111111-2222-4333-8444-555555555552';
const AJENA = '11111111-2222-4333-8444-555555555553';
const OBSERVADA = '11111111-2222-4333-8444-555555555554';
const TECNICO = 't-1';

const usuario = (cargo: TokenPayload['cargo'], id = TECNICO): TokenPayload =>
  ({ id, dni: '1', usuario: 'U', cargo, nombreCompleto: 'U', exp: 0 }) as TokenPayload;

const foto = (inspeccionId: string) => `inspections/INS_${inspeccionId}/photos/PH_a1.jpg`;

describe('AutorizarEvidenciaUseCase', () => {
  const inspecciones: Record<string, InspeccionDeEvidencia> = {
    [ABIERTA]: { estado: 'BORRADOR', participantes: [TECNICO] },
    [CERRADA]: { estado: 'CERRADO', participantes: [TECNICO] },
    [AJENA]: { estado: 'BORRADOR', participantes: ['t-2'] },
    [OBSERVADA]: { estado: 'OBSERVADO', participantes: [TECNICO] },
  };
  const puerto: InspeccionEvidenciaPort = { buscar: async (id) => inspecciones[id] ?? null };
  const usecase = new AutorizarEvidenciaUseCase(puerto);
  const tecnico = usuario('TECNICO_OPERADOR');

  describe('subida', () => {
    it('permite al técnico participante subir a su inspección abierta', async () => {
      await expect(usecase.paraSubir(foto(ABIERTA), tecnico)).resolves.toBeUndefined();
    });

    it.each([
      ['otra inspección', foto(AJENA)],
      ['una inspección cerrada', foto(CERRADA)],
      ['un id que no es inspección', foto('99999999-2222-4333-8444-555555555555')],
      ['una clave que no es evidencia', 'fichas/x.pdf'],
    ])('niega al técnico %s', async (_caso, clave) => {
      await expect(usecase.paraSubir(clave, tecnico)).rejects.toThrow(ForbiddenException);
    });

    it('permite subir a una inspección devuelta al técnico para corregir (OBSERVADO, GAF-48)', async () => {
      await expect(usecase.paraSubir(foto(OBSERVADA), tecnico)).resolves.toBeUndefined();
    });

    it('el Administrador sube con clave libre', async () => {
      await expect(usecase.paraSubir('fichas/x.pdf', usuario('ADMINISTRADOR'))).resolves.toBeUndefined();
    });
  });

  describe('descarga', () => {
    it('permite al técnico leer evidencias de sus inspecciones abiertas o cerradas', async () => {
      await expect(usecase.paraDescargar(foto(ABIERTA), tecnico)).resolves.toBeUndefined();
      await expect(usecase.paraDescargar(foto(CERRADA), tecnico)).resolves.toBeUndefined();
    });

    it.each([foto(AJENA), 'documentos/x/INF-001.pdf'])('niega al técnico la clave %s', async (clave) => {
      await expect(usecase.paraDescargar(clave, tecnico)).rejects.toThrow(ForbiddenException);
    });

    it('el Administrador lee cualquier clave', async () => {
      await expect(usecase.paraDescargar('documentos/x/INF-001.pdf', usuario('ADMINISTRADOR'))).resolves.toBeUndefined();
    });
  });
});
