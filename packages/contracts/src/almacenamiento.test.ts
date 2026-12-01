import { describe, expect, it } from 'vitest';
import {
  claveEvidenciaDeInspeccion,
  GenerarDownloadUrlSchema,
  GenerarUploadUrlSchema,
  inspeccionDeClaveEvidencia,
} from './almacenamiento';
import { esperarFallaEn } from './pruebas';

const key = 'insumos/fichas/ficha-cipermetrina.pdf';

describe('GenerarUploadUrlSchema', () => {
  it('acepta la clave de destino, con o sin tipo de contenido', () => {
    expect(GenerarUploadUrlSchema.safeParse({ key }).success).toBe(true);
    expect(GenerarUploadUrlSchema.safeParse({ key, contentType: 'application/pdf' }).success).toBe(true);
  });
  it('rechaza una clave ausente o vacía', () => {
    esperarFallaEn(GenerarUploadUrlSchema, {}, 'key');
    esperarFallaEn(GenerarUploadUrlSchema, { key: '' }, 'key');
  });
});

describe('claves de evidencia de campo', () => {
  const inspeccion = '11111111-2222-4333-8444-555555555555';
  const servicio = '99999999-8888-4777-8666-555555555555';

  it('reconoce la inspección de una foto o firma válida', () => {
    expect(inspeccionDeClaveEvidencia(`inspections/INS_${inspeccion}/photos/PH_abc-1.jpg`)).toBe(inspeccion);
    expect(inspeccionDeClaveEvidencia(`inspections/INS_${inspeccion}/signatures/SIG_x.png`)).toBe(inspeccion);
  });

  it.each([
    'documentos/x/INF-001.pdf',
    `inspections/INS_${inspeccion}/../../fichas/x.jpg`,
    `inspections/INS_${inspeccion}/photos/x.pdf`,
    'inspections/INS_no-es-uuid/photos/PH_1.jpg',
  ])('no reconoce como evidencia la clave %s', (clave) => {
    expect(inspeccionDeClaveEvidencia(clave)).toBeNull();
  });

  it('lleva la ruta local del teléfono (con el id del servicio) a la clave de la inspección del servidor', () => {
    expect(claveEvidenciaDeInspeccion(`inspections/INS_${servicio}/photos/PH_abc.jpg`, inspeccion)).toBe(
      `inspections/INS_${inspeccion}/photos/PH_abc.jpg`,
    );
    expect(claveEvidenciaDeInspeccion(`inspections/INS_${inspeccion}/signatures/SIG_x.png`, inspeccion)).toBe(
      `inspections/INS_${inspeccion}/signatures/SIG_x.png`,
    );
  });

  it('no inventa una clave para una ruta que no es de evidencia', () => {
    expect(claveEvidenciaDeInspeccion('otra/ruta.jpg', inspeccion)).toBeNull();
  });
});

describe('GenerarDownloadUrlSchema', () => {
  it('acepta la clave del archivo', () => expect(GenerarDownloadUrlSchema.safeParse({ key }).success).toBe(true));
  it('rechaza una clave vacía', () => esperarFallaEn(GenerarDownloadUrlSchema, { key: '' }, 'key'));
});
