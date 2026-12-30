import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { NumeracionDocumento } from './numeracion-documento';
import { CertificadoSaneamientoSchema } from '@gafer/contracts';
import { ConfiguracionSistema } from '../../mantenimiento/domain/configuracion-sistema';
import type { ConfiguracionRepository } from '../../mantenimiento/domain/ports/configuracion.repository';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { EmitirCertificadoUseCase } from './emitir-certificado.usecase';
import { EmitirInformeInspeccionUseCase } from './emitir-informe-inspeccion.usecase';
import { ObtenerDocumentoUseCase } from './obtener-documento.usecase';
import { ReabrirDocumentoUseCase } from './reabrir-documento.usecase';
import { SolicitarPdfDocumentoUseCase } from './solicitar-pdf-documento.usecase';
import { TransicionarDocumentoUseCase } from './transicionar-documento.usecase';
import { CertificadoOrigenMemory, CertificadoRepositoryMemory } from '../infrastructure/certificado.memory';
import { ClienteCodigoMemory } from '../infrastructure/cliente-codigo.memory';
import { DocumentoRepositoryMemory } from '../infrastructure/documento.repository.memory';
import { InspeccionOrigenMemory } from '../infrastructure/inspeccion-origen.memory';
import { NumeradorCorrelativoMemory } from '../infrastructure/numerador-correlativo.memory';
import { ColaPdfMemory } from '../infrastructure/pdf.memory';
import { TransaccionMemory } from '../infrastructure/transaccion.memory';
import type { ServicioCertificable } from '../domain/ports/certificado.port';

const TECNICO = { id: '22222222-2222-4222-8222-222222222222', usuario: 'TEC.UNO', rol: 'TECNICO_OPERADOR' };
const SUPERVISOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
// 2026-11-22 10:00 en Lima.
const AHORA = new Date('2026-11-22T15:00:00Z');
/** Spec §4, §7.3: las fechas las ingresa quien emite el certificado. */
const FECHAS = { fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' };

function servicio(inspeccionId: string, extra: Partial<ServicioCertificable['servicio']> = {}): ServicioCertificable {
  return {
    inspeccion: { id: inspeccionId, codigo: `INSP-${inspeccionId}`, fechaEjecucion: '2026-11-20' },
    servicio: { id: `serv-${inspeccionId}`, tipo: 'DRT', requiereCertificado: true, vigenciaDias: 90, areaTratarM2: 3500, ...extra },
    productos: [
      { nombre: 'Cebo demo', registroDigesa: 'RD-DEMO-0001' },
      { nombre: 'Cebo demo', registroDigesa: 'RD-DEMO-0001' },
    ],
  };
}

function montar(configuracion?: ConfiguracionRepository) {
  const repo = new DocumentoRepositoryMemory();
  const tx = new TransaccionMemory();
  const inspecciones = new InspeccionOrigenMemory();
  for (const id of ['insp-1', 'insp-2', 'insp-3']) {
    inspecciones.agregar({ id, codigo: `INSP-${id}`, clienteId: 'cli-1', proyectoId: 'proy-1', estado: 'CERRADO' });
  }
  const origen = new CertificadoOrigenMemory();
  origen.agregar(servicio('insp-1'));
  origen.agregar(servicio('insp-2'));
  origen.agregar(servicio('insp-3', { requiereCertificado: false }));
  const certificados = new CertificadoRepositoryMemory(repo);
  const cola = new ColaPdfMemory();
  const crear = new CrearDocumentoUseCase(repo, new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' }), tx, inspecciones);
  const solicitarPdf = new SolicitarPdfDocumentoUseCase(repo, tx, cola);
  return {
    repo,
    cola,
    origen,
    certificados,
    emitirInforme: new EmitirInformeInspeccionUseCase(repo, crear, inspecciones, tx),
    transicionar: new TransicionarDocumentoUseCase(repo, tx, new NumeracionDocumento(new NumeradorCorrelativoMemory(), new ClienteCodigoMemory({ 'cli-1': 'KAPPA', 'cli-2': 'SIGMA' }))),
    reabrir: new ReabrirDocumentoUseCase(repo, tx),
    uc: new EmitirCertificadoUseCase(repo, crear, origen, certificados, tx, solicitarPdf, configuracion),
    obtener: new ObtenerDocumentoUseCase(repo, undefined, certificados, origen, undefined, () => AHORA),
  };
}

/** Informe de la inspección, aprobado por el Supervisor. */
async function informeAprobado(m: ReturnType<typeof montar>, inspeccionId = 'insp-1') {
  const informe = await m.emitirInforme.ejecutar(inspeccionId, TECNICO);
  await m.transicionar.ejecutar(informe.id, 'APROBADO', SUPERVISOR);
  return informe;
}

describe('EmitirCertificadoUseCase', () => {
  it('bloquea la emisión en producción con configuración incompleta y conserva el primer número', async () => {
    const env = jest.replaceProperty(process, 'env', { ...process.env, GAFER_MODO_OPERACION: 'produccion' });
    try {
      const obtener = jest.fn().mockResolvedValue(new ConfiguracionSistema());
      const m = montar({ obtener, guardar: jest.fn() });
      const informe = await informeAprobado(m);

      await expect(m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS)).rejects.toThrow(ConflictException);
      expect(await m.certificados.buscarPorInforme(informe.id)).toBeNull();
      expect(m.cola.trabajos).toEqual([]);

      obtener.mockResolvedValue(new ConfiguracionSistema('global', 'Ing. Ana Torres Vega', '72431', null, '0045-2026-DESA/MINSA', { empresa: { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456786' } }));
      const { documento } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);
      expect(documento.numeroCorrelativo).toBe(1);
    } finally {
      env.restore();
    }
  });

  it('emite un CERTIFICADO ya aprobado con numeración global, del cliente y sede del informe, y encola su PDF', async () => {
    const m = montar();
    const informe = await informeAprobado(m);

    const { documento, datos } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);

    expect(documento.tipo).toBe('CERTIFICADO');
    expect(documento.codigo).toMatch(/^CERTIFICADO-001-\d{4}$/);
    expect(documento.clienteId).toBe('cli-1');
    expect(documento.proyectoId).toBe('proy-1');
    expect(documento.inspeccionId).toBeNull();
    expect(documento.getEstado()).toBe('APROBADO');
    expect(m.cola.trabajos).toEqual([documento.id]);
    expect((await m.repo.buscarPorId(documento.id))?.getPdf().estado).toBe('PENDIENTE');

    expect(CertificadoSaneamientoSchema.parse(datos)).toEqual(datos);
    expect(datos).toMatchObject({
      informeId: informe.id,
      informeCodigo: informe.codigo,
      inspeccionId: 'insp-1',
      fechaServicio: '2026-11-20',
      fechaEmision: '2026-11-22',
      vigenciaDias: 90,
      vigenteHasta: '2027-02-18',
      productos: [{ nombre: 'Cebo demo', registroDigesa: 'RD-DEMO-0001' }],
    });
    expect(await m.certificados.buscar(documento.id)).toEqual(datos);
  });

  it('Spec §4, §7.3: guarda las fechas de emisión y vencimiento que ingresó quien lo emite', async () => {
    const m = montar();
    const informe = await informeAprobado(m);
    const { datos } = await m.uc.ejecutar(informe.id, SUPERVISOR, { fechaEmision: '2026-11-25', vigenteHasta: '2027-11-25' });
    expect(datos).toMatchObject({ version: 2, fechaEmision: '2026-11-25', vigenteHasta: '2027-11-25', vigenciaDias: 90 });
  });

  it('rechaza fechas incoherentes (400) sin consumir número', async () => {
    const m = montar();
    const informe = await informeAprobado(m);
    await expect(m.uc.ejecutar(informe.id, SUPERVISOR, { fechaEmision: '2026-11-19', vigenteHasta: '2027-01-01' })).rejects.toBeInstanceOf(BadRequestException);
    const { documento } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);
    expect(documento.codigo).toMatch(/^CERTIFICADO-001-/);
  });

  it('deja en el historial que se emitió aprobado a partir del informe, a nombre de quien lo emitió', async () => {
    const m = montar();
    const informe = await informeAprobado(m);
    const { documento } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);

    const detalle = await m.obtener.ejecutar(documento.id);
    expect(detalle.transiciones.map((t) => [t.estadoNuevo, t.actorUsuario])).toEqual([
      ['BORRADOR', 'SUP.UNO'],
      ['CERRADO', 'SUP.UNO'],
      ['ENVIADO_A_REVISION', 'SUP.UNO'],
      ['APROBADO', 'SUP.UNO'],
    ]);
    expect(detalle.transiciones.at(-1)?.motivo).toBe(`Emitido aprobado: el informe ${informe.codigo} ya pasó la revisión`);
  });

  it('los certificados comparten una única secuencia, aunque sean de informes distintos', async () => {
    const m = montar();
    const a = await m.uc.ejecutar((await informeAprobado(m, 'insp-1')).id, SUPERVISOR, FECHAS);
    const b = await m.uc.ejecutar((await informeAprobado(m, 'insp-2')).id, SUPERVISOR, FECHAS);
    expect([a.documento.numeroCorrelativo, b.documento.numeroCorrelativo]).toEqual([1, 2]);
  });

  it('un informe tiene un solo certificado: el segundo intento responde 409 sin consumir número', async () => {
    const m = montar();
    const informe = await informeAprobado(m);
    const { documento } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);

    await expect(m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS)).rejects.toThrow(
      new ConflictException(`El informe ${informe.codigo} ya tiene el certificado ${documento.codigo}`),
    );
    const otro = await m.uc.ejecutar((await informeAprobado(m, 'insp-2')).id, SUPERVISOR, FECHAS);
    expect(otro.documento.numeroCorrelativo).toBe(2);
  });

  it('409 si el informe no está aprobado o si su servicio no requiere certificado', async () => {
    const m = montar();
    const enRevision = await m.emitirInforme.ejecutar('insp-1', TECNICO);
    await expect(m.uc.ejecutar(enRevision.id, SUPERVISOR, FECHAS)).rejects.toThrow(ConflictException);

    const sinCertificado = await informeAprobado(m, 'insp-3');
    await expect(m.uc.ejecutar(sinCertificado.id, SUPERVISOR, FECHAS)).rejects.toThrow('no requiere certificado');
    expect(m.cola.trabajos).toEqual([]);
  });

  it('emite otro certificado del mismo informe tras reabrir y anular el anterior', async () => {
    const m = montar();
    const informe = await informeAprobado(m);
    const anterior = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);
    const guardado = (await m.repo.buscarPorId(anterior.documento.id))!;
    guardado.marcarPdfFallido('Fallo de generación');
    await m.repo.guardar(guardado);
    await m.reabrir.ejecutar(guardado.id, { ...SUPERVISOR, rol: 'ADMINISTRADOR' }, 'Datos del servicio incorrectos');
    await m.transicionar.ejecutar(guardado.id, 'ANULADO', SUPERVISOR, 'Datos incorrectos');

    expect((await m.obtener.ejecutar(informe.id)).certificado?.emitible).toBe(true);
    const reemplazo = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);
    expect(reemplazo.documento.numeroCorrelativo).toBe(2);
    expect(reemplazo.documento.id).not.toBe(guardado.id);
    expect(await m.certificados.buscar(guardado.id)).toEqual(anterior.datos);
    expect((await m.certificados.buscarPorInforme(informe.id))?.documentoId).toBe(reemplazo.documento.id);
  });

  it('404 si el informe no existe', async () => {
    const m = montar();
    await expect(m.uc.ejecutar('no-existe', SUPERVISOR, FECHAS)).rejects.toThrow(NotFoundException);
  });

  it('si no se puede encolar el PDF, el certificado queda emitido con el error visible para reintentar', async () => {
    const m = montar();
    const informe = await informeAprobado(m);
    m.cola.fallar = new Error('Redis caído');

    const { documento } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);

    const guardado = await m.repo.buscarPorId(documento.id);
    expect(guardado?.getEstado()).toBe('APROBADO');
    expect(guardado?.getPdf()).toMatchObject({ estado: 'ERROR' });
  });
});

describe('Detalle del documento con su certificado', () => {
  it.each(['APROBADO', 'ENVIADO'] as const)('en %s el informe certificable permite emitir y luego enlaza al certificado', async (estado) => {
    const m = montar();
    const informe = await informeAprobado(m);
    if (estado === 'ENVIADO') await m.transicionar.ejecutar(informe.id, estado, SUPERVISOR);

    // Sugerencia para el formulario: hoy y hoy + 90 días de vigencia del servicio.
    expect((await m.obtener.ejecutar(informe.id)).certificado).toEqual({
      requerido: true, emitible: true, motivoNoEmitible: null, emitido: null, sugerencia: { fechaEmision: '2026-11-22', vigenteHasta: '2027-02-20' },
    });

    const { documento } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);
    expect((await m.obtener.ejecutar(informe.id)).certificado).toEqual({
      requerido: true,
      emitible: false,
      motivoNoEmitible: `El informe ${informe.codigo} ya tiene el certificado ${documento.codigo}`,
      emitido: { id: documento.id, codigo: documento.codigo, estado: 'APROBADO', fechaEmision: '2026-11-22', vigenteHasta: '2027-02-18' },
      sugerencia: null,
    });
  });

  it('un informe aprobado con servicio sin vigencia explica el requisito pendiente', async () => {
    const m = montar();
    m.origen.agregar(servicio('insp-1', { vigenciaDias: null }));
    const informe = await informeAprobado(m);

    expect((await m.obtener.ejecutar(informe.id)).certificado).toMatchObject({
      requerido: true,
      emitible: false,
      motivoNoEmitible: expect.stringContaining('no tiene configurada la vigencia en días'),
      emitido: null,
      sugerencia: null,
    });
  });

  it('un informe en revisión lo requiere pero aún no se puede emitir; uno sin certificado no lo requiere', async () => {
    const m = montar();
    const enRevision = await m.emitirInforme.ejecutar('insp-1', TECNICO);
    expect((await m.obtener.ejecutar(enRevision.id)).certificado).toMatchObject({ requerido: true, emitible: false, emitido: null });

    const sinCertificado = await informeAprobado(m, 'insp-3');
    expect((await m.obtener.ejecutar(sinCertificado.id)).certificado).toMatchObject({ requerido: false, emitible: false });
  });

  it('el certificado trae sus datos congelados; otros tipos no llevan campos de certificado', async () => {
    const m = montar();
    const informe = await informeAprobado(m);
    const { documento, datos } = await m.uc.ejecutar(informe.id, SUPERVISOR, FECHAS);

    const detalle = await m.obtener.ejecutar(documento.id);
    expect(detalle.datosCertificado).toEqual(datos);
    expect(detalle.certificado).toBeNull();
    expect((await m.obtener.ejecutar(informe.id)).datosCertificado).toBeNull();
  });
});
