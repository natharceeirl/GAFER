import { clavePdfDocumento, Documento, MotivoObligatorioError, PdfEnCursoError, ReaperturaNoPermitidaError } from './documento';

const HUELLA = 'b'.repeat(64);
const ADMIN = { id: 'a1', usuario: 'ADM.UNO', rol: 'ADMINISTRADOR' };
const MOTIVO = 'El cliente reporta un error en el lote del cebo';
const GENERADO_AT = new Date('2026-11-24T15:00:00Z');

function aprobadoConPdf(): Documento {
  const doc = new Documento('d1', 'c1', 1, { codigo: 'INFORME-KALLPA-001-2026' });
  doc.transicionarA('CERRADO');
  doc.transicionarA('ENVIADO_A_REVISION');
  doc.transicionarA('APROBADO');
  doc.solicitarPdf();
  doc.iniciarGeneracionPdf();
  doc.marcarPdfGenerado(clavePdfDocumento('d1', 'INFORME-KALLPA-001-2026'), GENERADO_AT, HUELLA);
  doc.vaciarTransicionesPendientes();
  return doc;
}

describe('Documento - reapertura para modificar un documento aprobado (GAF-51)', () => {
  it('la clave del PDF de la versión 1 no cambia; las siguientes llevan el número de versión', () => {
    expect(clavePdfDocumento('d1', 'INFORME-X-001-2026')).toBe('documentos/d1/INFORME-X-001-2026.pdf');
    expect(clavePdfDocumento('d1', 'INFORME-X-001-2026', 1)).toBe('documentos/d1/INFORME-X-001-2026.pdf');
    expect(clavePdfDocumento('d1', 'INFORME-X-001-2026', 2)).toBe('documentos/d1/INFORME-X-001-2026-v2.pdf');
  });

  it('un documento nuevo está en la versión 1 del PDF', () => {
    expect(new Documento('d1', 'c1', 1).getVersionPdf()).toBe(1);
    expect(new Documento('d1', 'c1', 1, { versionPdf: 3 }).getVersionPdf()).toBe(3);
  });

  it('reabrir un aprobado con PDF: queda OBSERVADO, archiva el PDF anterior y libera el PDF vigente para una nueva versión', () => {
    const doc = aprobadoConPdf();

    doc.reabrirParaModificar(ADMIN, `  ${MOTIVO}  `);

    expect(doc.getEstado()).toBe('OBSERVADO');
    expect(doc.getPdf()).toEqual({ estado: null, storageKey: null, generadoAt: null, error: null, intentos: 0, sha256: null });
    expect(doc.getVersionPdf()).toBe(2);
    expect(doc.vaciarVersionesPdfPendientes()).toEqual([
      {
        version: 1,
        storageKey: 'documentos/d1/INFORME-KALLPA-001-2026.pdf',
        sha256: HUELLA,
        generadoAt: GENERADO_AT,
        reemplazadoPor: ADMIN,
        motivo: MOTIVO,
        fecha: expect.any(Date),
      },
    ]);
    expect(doc.vaciarVersionesPdfPendientes()).toEqual([]);
    expect(doc.vaciarTransicionesPendientes()).toEqual([
      { estadoAnterior: 'APROBADO', estadoNuevo: 'OBSERVADO', actor: ADMIN, motivo: MOTIVO, fecha: expect.any(Date) },
    ]);
  });

  it('también se reabre un documento ya ENVIADO al cliente', () => {
    const doc = aprobadoConPdf();
    doc.transicionarA('ENVIADO');
    doc.reabrirParaModificar(ADMIN, MOTIVO);
    expect(doc.getEstado()).toBe('OBSERVADO');
    expect(doc.vaciarTransicionesPendientes().at(-1)).toMatchObject({ estadoAnterior: 'ENVIADO', estadoNuevo: 'OBSERVADO' });
  });

  it('sin motivo no se reabre y nada cambia', () => {
    const doc = aprobadoConPdf();
    for (const motivo of [undefined, null, '', '   ']) {
      expect(() => doc.reabrirParaModificar(ADMIN, motivo)).toThrow(MotivoObligatorioError);
    }
    expect(doc.getEstado()).toBe('APROBADO');
    expect(doc.getPdf().sha256).toBe(HUELLA);
    expect(doc.vaciarVersionesPdfPendientes()).toEqual([]);
  });

  it('solo un documento APROBADO o ENVIADO se reabre', () => {
    const doc = new Documento('d1', 'c1', 1);
    expect(() => doc.reabrirParaModificar(ADMIN, MOTIVO)).toThrow(ReaperturaNoPermitidaError);
    doc.transicionarA('CERRADO');
    doc.transicionarA('ENVIADO_A_REVISION');
    expect(() => doc.reabrirParaModificar(ADMIN, MOTIVO)).toThrow(ReaperturaNoPermitidaError);
    expect(doc.getEstado()).toBe('ENVIADO_A_REVISION');
  });

  it('mientras el PDF se está generando no se reabre (se pide esperar)', () => {
    const doc = new Documento('d1', 'c1', 1, { estado: 'APROBADO', codigo: 'X' });
    doc.solicitarPdf();
    expect(() => doc.reabrirParaModificar(ADMIN, MOTIVO)).toThrow(PdfEnCursoError);
    doc.iniciarGeneracionPdf();
    expect(() => doc.reabrirParaModificar(ADMIN, MOTIVO)).toThrow(PdfEnCursoError);
    expect(doc.getEstado()).toBe('APROBADO');
  });

  it('sin PDF emitido (nunca pedido o con error) se reabre sin archivar versión ni cambiar de versión', () => {
    const doc = new Documento('d1', 'c1', 1, { estado: 'APROBADO', codigo: 'X' });
    doc.solicitarPdf();
    doc.iniciarGeneracionPdf();
    doc.marcarPdfFallido('MinIO no responde');

    doc.reabrirParaModificar(ADMIN, MOTIVO);

    expect(doc.getEstado()).toBe('OBSERVADO');
    expect(doc.getPdf()).toMatchObject({ estado: null, error: null, intentos: 0 });
    expect(doc.getVersionPdf()).toBe(1);
    expect(doc.vaciarVersionesPdfPendientes()).toEqual([]);
  });

  it('un trabajo de PDF que llega tarde a un documento reabierto no lo genera', () => {
    const doc = aprobadoConPdf();
    doc.reabrirParaModificar(ADMIN, MOTIVO);
    expect(doc.debeGenerarPdf()).toBe(false);
    const pedido = new Documento('d2', 'c1', 1, { estado: 'APROBADO', codigo: 'X' });
    expect(pedido.debeGenerarPdf()).toBe(false);
    pedido.solicitarPdf();
    expect(pedido.debeGenerarPdf()).toBe(true);
  });
});
