import { ConflictException, ForbiddenException } from '@nestjs/common';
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
  // GAF-39: evidencias que la sincronización registró en la inspección cerrada (una pendiente, otra ya recibida).
  const PENDIENTE = `inspections/INS_${CERRADA}/photos/PH_pendiente.jpg`;
  const RECIBIDA = `inspections/INS_${CERRADA}/photos/PH_recibida.jpg`;
  const evidencias: Record<string, { recibida: boolean }> = { [PENDIENTE]: { recibida: false }, [RECIBIDA]: { recibida: true } };
  const puerto: InspeccionEvidenciaPort = {
    buscar: async (id) => inspecciones[id] ?? null,
    buscarEvidencia: async (clave) => evidencias[clave] ?? null,
    marcarRecibida: async (clave) => clave in evidencias,
  };
  const usecase = new AutorizarEvidenciaUseCase(puerto);
  const tecnico = usuario('TECNICO_OPERADOR');

  it('reserva al Administrador la subida y descarga de la licencia sanitaria', async () => {
    const clave = `empresa/resolucion-sanitaria/${ABIERTA}.pdf`;
    const admin = usuario('ADMINISTRADOR');
    await expect(usecase.paraSubir(clave, tecnico)).rejects.toThrow(ForbiddenException);
    await expect(usecase.paraDescargar(clave, tecnico)).rejects.toThrow(ForbiddenException);
    await expect(usecase.paraSubir(clave, admin)).resolves.toBeUndefined();
    await expect(usecase.paraDescargar(clave, admin)).resolves.toBeUndefined();
  });

  describe('subida reanudable de una evidencia pendiente (GAF-39)', () => {
    it('con la inspección cerrada, el técnico puede volver a pedir la URL de una evidencia aún pendiente', async () => {
      await expect(usecase.paraSubir(PENDIENTE, tecnico)).resolves.toBeUndefined();
      await expect(usecase.paraSubir(PENDIENTE, tecnico)).resolves.toBeUndefined();
    });

    it('una evidencia ya recibida no se vuelve a subir a una inspección cerrada (409)', async () => {
      await expect(usecase.paraSubir(RECIBIDA, tecnico)).rejects.toThrow(ConflictException);
      await expect(usecase.paraSubir(RECIBIDA, tecnico)).rejects.toThrow('ya llegó al servidor');
    });

    it('un técnico ajeno no sube la evidencia pendiente de otra inspección', async () => {
      await expect(usecase.paraSubir(PENDIENTE, usuario('TECNICO_OPERADOR', 't-2'))).rejects.toThrow(ForbiddenException);
    });
  });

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
