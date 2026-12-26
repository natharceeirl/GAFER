import { AlmacenVistaPreviaS3 } from './almacen-vista-previa-s3';
import type { S3StorageService } from '../../../shared/infrastructure/storage/s3-storage.service';

function s3Falso(objetos: Array<{ clave: string; modificado: Date }>) {
  return {
    subirBuffer: jest.fn(async () => undefined),
    obtenerBuffer: jest.fn(async () => null),
    listarObjetos: jest.fn(async (prefijo: string) => objetos.filter((o) => o.clave.startsWith(prefijo))),
    eliminarObjetos: jest.fn(async () => undefined),
  };
}

describe('AlmacenVistaPreviaS3', () => {
  const objetos = [
    { clave: 'vistas-previas/doc-1/a.pdf', modificado: new Date('2026-12-20T10:00:00Z') },
    { clave: 'vistas-previas/doc-1/b.pdf', modificado: new Date('2026-12-24T10:00:00Z') },
    { clave: 'vistas-previas/doc-2/c.pdf', modificado: new Date('2026-12-20T10:00:00Z') },
  ];

  it('guarda los borradores como PDF', async () => {
    const s3 = s3Falso([]);
    await new AlmacenVistaPreviaS3(s3 as unknown as S3StorageService).guardar('vistas-previas/doc-1/a.pdf', Buffer.from('%PDF'));
    expect(s3.subirBuffer).toHaveBeenCalledWith('vistas-previas/doc-1/a.pdf', Buffer.from('%PDF'), 'application/pdf');
  });

  it('borra solo los borradores del documento', async () => {
    const s3 = s3Falso(objetos);
    expect(await new AlmacenVistaPreviaS3(s3 as unknown as S3StorageService).eliminarDeDocumento('doc-1')).toBe(2);
    expect(s3.listarObjetos).toHaveBeenCalledWith('vistas-previas/doc-1/');
    expect(s3.eliminarObjetos).toHaveBeenCalledWith(['vistas-previas/doc-1/a.pdf', 'vistas-previas/doc-1/b.pdf']);
  });

  it('borra solo los borradores anteriores al límite, nunca fuera de su prefijo', async () => {
    const s3 = s3Falso(objetos);
    expect(await new AlmacenVistaPreviaS3(s3 as unknown as S3StorageService).eliminarAnterioresA(new Date('2026-12-23T00:00:00Z'))).toBe(2);
    expect(s3.listarObjetos).toHaveBeenCalledWith('vistas-previas/');
    expect(s3.eliminarObjetos).toHaveBeenCalledWith(['vistas-previas/doc-1/a.pdf', 'vistas-previas/doc-2/c.pdf']);
  });
});
