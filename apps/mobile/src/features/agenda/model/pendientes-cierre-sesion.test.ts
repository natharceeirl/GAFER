import { describe, expect, it } from 'vitest';
import { ejecutarMigraciones, MemorySqliteAdapter } from '../../../shared/db/sqlite';
import { avisoPendientesCierreSesion, contarPendientesCierreSesion } from './pendientes-cierre-sesion';

const NADA = { borradores: 0, cierres: 0, operaciones: 0, archivos: 0, planos: 0 };

describe('avisoPendientesCierreSesion', () => {
  it('no avisa si no queda nada en el teléfono', () => {
    expect(avisoPendientesCierreSesion(NADA)).toBe('');
  });

  it('dice cuántos servicios finalizados faltan enviar y qué pasa al salir', () => {
    const uno = avisoPendientesCierreSesion({ ...NADA, cierres: 1, operaciones: 4, archivos: 3 });
    expect(uno).toContain('Tiene 1 servicio finalizado que aún no se envió a la oficina.');
    expect(uno).toContain('no se enviarán hasta que usted vuelva a ingresar aquí con su usuario');
    expect(uno).toContain('«Todo enviado»');
    expect(avisoPendientesCierreSesion({ ...NADA, cierres: 3 })).toContain('Tiene 3 servicios finalizados que aún no se enviaron a la oficina.');
  });

  it('avisa también de datos sueltos por enviar', () => {
    expect(avisoPendientesCierreSesion({ ...NADA, operaciones: 1, archivos: 1 })).toContain('Tiene 2 datos que aún no se enviaron a la oficina.');
  });

  it('un servicio en curso no se confunde con uno finalizado', () => {
    const aviso = avisoPendientesCierreSesion({ ...NADA, borradores: 1 });
    expect(aviso).toBe('Tiene 1 servicio sin finalizar: queda guardado en este teléfono.');
    expect(avisoPendientesCierreSesion({ ...NADA, cierres: 1, borradores: 2 })).toContain('Además, tiene 2 servicios sin finalizar: quedan guardados');
  });
});

describe('contarPendientesCierreSesion', () => {
  it('no cuenta las fotos de un servicio en curso: se envían al finalizarlo (H-031)', async () => {
    const db = new MemorySqliteAdapter();
    await ejecutarMigraciones(db);
    const foto = (id: string, estado: string) =>
      db.runAsync(
        `INSERT INTO files_local (file_id, inspection_id, file_type, local_path_relative, sha256, size_bytes, mime_type, upload_status, captured_at, usuario_id)
         VALUES (?, 'i1', 'PHOTO', 'x.jpg', 'h', 1, 'image/jpeg', ?, '2026-12-29T10:00:00.000Z', 'u1');`,
        [id, estado],
      );
    await foto('f1', 'DRAFT');
    await foto('f2', 'DRAFT');
    expect((await contarPendientesCierreSesion('u1', db))?.archivos).toBe(0);
    await foto('f3', 'PENDING');
    await foto('f4', 'FAILED');
    expect((await contarPendientesCierreSesion('u1', db))?.archivos).toBe(2);
  });
});
