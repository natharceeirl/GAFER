import { OperacionSync } from '@gafer/contracts';
import { evidenciaDesdeOperacion } from './evidencia';

const INSPECCION = '11111111-2222-4333-8444-555555555555';
const SERVICIO = '99999999-8888-4777-8666-555555555555';
const FILE = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const ACTOR = '33333333-3333-4333-8333-333333333333';
const SHA = 'a'.repeat(64);

const operacion = (payload: Record<string, unknown>, tipo: OperacionSync['tipo'] = 'REGISTRO_ARCHIVO'): OperacionSync => ({
  operationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  tipo,
  agregadoId: INSPECCION,
  actorId: ACTOR,
  clienteTimestamp: '2026-11-30T10:00:00.000Z',
  payload,
});

const foto = {
  fileId: FILE,
  fileType: 'PHOTO',
  localPathRelative: `inspections/INS_${SERVICIO}/photos/PH_${FILE}.jpg`,
  sha256: SHA,
  sizeBytes: 1234,
  mimeType: 'image/jpeg',
  pinned: false,
  capturedAt: '2026-11-30T09:59:00.000Z',
};

describe('evidenciaDesdeOperacion', () => {
  it('lleva una foto registrada en el teléfono a evidencia con la clave de la inspección del servidor', () => {
    expect(evidenciaDesdeOperacion(operacion(foto), INSPECCION, ACTOR)).toEqual({
      id: FILE,
      inspeccionId: INSPECCION,
      tipo: 'PHOTO',
      storageKey: `inspections/INS_${INSPECCION}/photos/PH_${FILE}.jpg`,
      sha256: SHA,
      sizeBytes: 1234,
      mimeType: 'image/jpeg',
      capturadaEn: '2026-11-30T09:59:00.000Z',
      actorId: ACTOR,
      operationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    });
  });

  it('lleva la firma del cliente con su extensión', () => {
    const firma = {
      ...foto,
      fileType: 'SIGNATURE',
      localPathRelative: `inspections/INS_${SERVICIO}/signatures/SIG_${FILE}.png`,
      mimeType: 'image/png',
    };
    expect(evidenciaDesdeOperacion(operacion(firma), INSPECCION, ACTOR)).toMatchObject({
      tipo: 'SIGNATURE',
      storageKey: `inspections/INS_${INSPECCION}/signatures/SIG_${FILE}.png`,
    });
  });

  it('ignora operaciones que no son de archivo', () => {
    expect(evidenciaDesdeOperacion(operacion({ numeroEstacion: 1 }, 'REGISTRO_ESTACION'), INSPECCION, ACTOR)).toBeNull();
  });

  it.each([
    ['payload incompleto', { fileId: FILE }],
    ['sha256 inválido', { ...foto, sha256: 'xyz' }],
    ['ruta que no es de evidencia', { ...foto, localPathRelative: 'documentos/x.pdf' }],
    ['firma SVG (el PDF solo dibuja PNG/JPEG)', { ...foto, fileType: 'SIGNATURE', localPathRelative: `inspections/INS_${SERVICIO}/signatures/SIG_${FILE}.svg` }],
  ])('devuelve null con %s', (_caso, payload) => {
    expect(evidenciaDesdeOperacion(operacion(payload), INSPECCION, ACTOR)).toBeNull();
  });
});
