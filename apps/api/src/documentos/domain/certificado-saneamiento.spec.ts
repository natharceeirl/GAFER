import { CertificadoSaneamientoSchema } from '@gafer/contracts';
import { armarCertificado, FechasCertificadoInvalidasError, motivoNoEmitible, productosSinRepetir, type InformeCertificable } from './certificado-saneamiento';
import type { CertificadoEmitidoLectura, ServicioCertificable } from './ports/certificado.port';

const informe = (extra: Partial<InformeCertificable> = {}): InformeCertificable => ({
  id: 'informe-1',
  codigo: 'INFORME-DEMO-004-2026',
  tipo: 'INFORME',
  estado: 'APROBADO',
  inspeccionId: 'inspeccion-1',
  ...extra,
});

const origen = (servicio: Partial<ServicioCertificable['servicio']> = {}, fechaEjecucion: string | null = '2026-11-20'): ServicioCertificable => ({
  inspeccion: { id: 'inspeccion-1', codigo: 'INSP-0042', fechaEjecucion },
  servicio: { id: 'servicio-1', tipo: 'DRT', requiereCertificado: true, vigenciaDias: 90, areaTratarM2: 3500, ...servicio },
  productos: [{ nombre: 'Cebo demo', registroDigesa: 'RD-DEMO-0001' }],
});

const emitido: CertificadoEmitidoLectura = {
  documentoId: 'cert-1',
  codigo: 'CERTIFICADO-001-2026',
  estado: 'APROBADO',
  fechaEmision: '2026-11-22',
  vigenteHasta: '2027-02-18',
};

describe('motivoNoEmitible', () => {
  it('un informe aprobado (o ya enviado) de un servicio que requiere certificado se puede certificar', () => {
    expect(motivoNoEmitible(informe(), origen(), null)).toBeNull();
    expect(motivoNoEmitible(informe({ estado: 'ENVIADO' }), origen(), null)).toBeNull();
  });

  it('solo los informes, no los reportes ni otros certificados', () => {
    expect(motivoNoEmitible(informe({ tipo: 'REPORTE', codigo: 'REPORTE-DEMO-001-2026' }), origen(), null)).toBe(
      'Solo se emite un certificado sobre un informe: REPORTE-DEMO-001-2026 es un REPORTE',
    );
  });

  it('el informe debe estar aprobado: su contenido ya no cambia', () => {
    const etiquetas = { BORRADOR: 'Borrador', CERRADO: 'Cerrado', ENVIADO_A_REVISION: 'En revisión', OBSERVADO: 'Observado' } as const;
    for (const [estado, etiqueta] of Object.entries(etiquetas) as Array<[keyof typeof etiquetas, string]>) {
      // El mensaje llega tal cual a la web: muestra el nombre legible del estado, nunca el código interno.
      expect(motivoNoEmitible(informe({ estado }), origen(), null)).toBe(
        `El informe INFORME-DEMO-004-2026 aún no está aprobado (estado actual: ${etiqueta})`,
      );
    }
  });

  it('un informe en revisión aún no tiene número: el mensaje no muestra «null» (spec §2)', () => {
    expect(motivoNoEmitible(informe({ estado: 'ENVIADO_A_REVISION', codigo: null }), origen(), null)).toBe(
      'El informe sin número aún no está aprobado (estado actual: En revisión)',
    );
  });

  it('el informe debe salir de una inspección: es la que da el servicio, la fecha y los productos', () => {
    expect(motivoNoEmitible(informe({ inspeccionId: null }), null, null)).toBe(
      'El informe INFORME-DEMO-004-2026 no sale de una inspección: no hay servicio que certificar',
    );
    expect(motivoNoEmitible(informe(), null, null)).toBe('El informe INFORME-DEMO-004-2026 no sale de una inspección: no hay servicio que certificar');
  });

  it('el servicio debe requerir certificado y tener la vigencia configurada', () => {
    expect(motivoNoEmitible(informe(), origen({ requiereCertificado: false }), null)).toBe(
      'El servicio de Desratización del informe INFORME-DEMO-004-2026 no requiere certificado',
    );
    expect(motivoNoEmitible(informe(), origen({ vigenciaDias: null }), null)).toBe(
      'El servicio de Desratización requiere certificado pero no tiene configurada la vigencia en días',
    );
  });

  it('la inspección debe tener fecha de ejecución (de ella sale la vigencia)', () => {
    expect(motivoNoEmitible(informe(), origen({}, null), null)).toBe('La inspección INSP-0042 no tiene fecha de ejecución registrada');
  });

  it('un informe tiene a lo sumo un certificado', () => {
    expect(motivoNoEmitible(informe(), origen(), emitido)).toBe('El informe INFORME-DEMO-004-2026 ya tiene el certificado CERTIFICADO-001-2026');
  });
});

describe('armarCertificado', () => {
  it('congela informe, inspección, servicio, productos y las fechas que ingresó quien lo emite (Spec §4, §7.3)', () => {
    const datos = armarCertificado(informe(), origen(), { fechaEmision: '2026-11-22', vigenteHasta: '2027-06-30' });
    expect(datos).toEqual({
      version: 2,
      informeId: 'informe-1',
      informeCodigo: 'INFORME-DEMO-004-2026',
      inspeccionId: 'inspeccion-1',
      inspeccionCodigo: 'INSP-0042',
      servicioId: 'servicio-1',
      tiposServicio: ['DRT'],
      fechaServicio: '2026-11-20',
      fechaEmision: '2026-11-22',
      vigenciaDias: 90,
      vigenteHasta: '2027-06-30',
      areaTratadaM2: 3500,
      productos: [{ nombre: 'Cebo demo', registroDigesa: 'RD-DEMO-0001' }],
    });
    expect(CertificadoSaneamientoSchema.parse(datos)).toEqual(datos);
  });

  it('rechaza un vencimiento que no es posterior a la emisión o una emisión anterior al servicio', () => {
    expect(() => armarCertificado(informe(), origen(), { fechaEmision: '2026-11-22', vigenteHasta: '2026-11-22' })).toThrow(FechasCertificadoInvalidasError);
    expect(() => armarCertificado(informe(), origen(), { fechaEmision: '2026-11-19', vigenteHasta: '2027-01-01' }))
      .toThrow('La fecha de emisión no puede ser anterior a la del servicio (20/11/2026)');
  });

  it('conserva el área tratada en null cuando el contrato no la indica', () => {
    const datos = armarCertificado(informe(), origen({ areaTratarM2: null }), {
      fechaEmision: '2026-11-22',
      vigenteHasta: '2027-06-30',
    });
    expect(CertificadoSaneamientoSchema.parse(datos).areaTratadaM2).toBeNull();
  });

  it('no arma un certificado que no se puede emitir', () => {
    expect(() => armarCertificado(informe({ estado: 'OBSERVADO' }), origen(), { fechaEmision: '2026-11-22', vigenteHasta: '2027-01-01' })).toThrow('aún no está aprobado');
  });
});

describe('productosSinRepetir', () => {
  it('un producto aplicado en varias zonas aparece una vez; se descartan los consumos sin nombre', () => {
    expect(
      productosSinRepetir([
        { nombre: 'Cebo demo', registroDigesa: 'RD-1' },
        { nombre: ' Cebo demo ', registroDigesa: 'RD-1' },
        { nombre: '', registroDigesa: 'RD-9' },
        { nombre: 'Gel demo', registroDigesa: '' },
      ]),
    ).toEqual([
      { nombre: 'Cebo demo', registroDigesa: 'RD-1' },
      { nombre: 'Gel demo', registroDigesa: '' },
    ]);
  });
});
