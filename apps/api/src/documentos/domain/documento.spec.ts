import { codigoAsignado, construirCodigoDocumento, Documento } from './documento';

describe('Documento - flujo de aprobación', () => {
  it('arranca en BORRADOR', () => {
    const doc = new Documento('d1', 'c1', 1);
    expect(doc.getEstado()).toBe('BORRADOR');
  });

  it('sigue el camino feliz completo hasta ENVIADO', () => {
    const doc = new Documento('d1', 'c1', 1);
    doc.transicionarA('CERRADO');
    doc.transicionarA('ENVIADO_A_REVISION');
    doc.transicionarA('APROBADO');
    doc.transicionarA('ENVIADO');
    expect(doc.getEstado()).toBe('ENVIADO');
  });

  it('permite el camino de observación y corrección', () => {
    const doc = new Documento('d2', 'c1', 2);
    doc.transicionarA('CERRADO');
    doc.transicionarA('ENVIADO_A_REVISION');
    doc.transicionarA('OBSERVADO', undefined, 'Falta la firma del cliente');
    doc.transicionarA('ENVIADO_A_REVISION');
    doc.transicionarA('APROBADO');
    expect(doc.getEstado()).toBe('APROBADO');
  });

  it('observar exige un motivo (GAF-48): sin él no cambia de estado', () => {
    const doc = new Documento('d5', 'c1', 5, { estado: 'ENVIADO_A_REVISION' });
    expect(() => doc.transicionarA('OBSERVADO')).toThrow('El motivo es obligatorio para observar el documento');
    expect(() => doc.transicionarA('OBSERVADO', undefined, '   ')).toThrow('El motivo es obligatorio para observar el documento');
    expect(doc.getEstado()).toBe('ENVIADO_A_REVISION');
    expect(doc.vaciarTransicionesPendientes()).toEqual([]);
  });

  it('la observación queda en el historial con su motivo', () => {
    const doc = new Documento('d6', 'c1', 6, { estado: 'ENVIADO_A_REVISION' });
    const actor = { id: 'u1', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };
    doc.transicionarA('OBSERVADO', actor, 'Falta la foto de la estación 12');
    expect(doc.vaciarTransicionesPendientes()).toEqual([
      expect.objectContaining({ estadoAnterior: 'ENVIADO_A_REVISION', estadoNuevo: 'OBSERVADO', actor, motivo: 'Falta la foto de la estación 12' }),
    ]);
  });

  it('rechaza transiciones que se saltan pasos', () => {
    const doc = new Documento('d3', 'c1', 3);
    expect(() => doc.transicionarA('APROBADO')).toThrow(
      'No se puede pasar de «Borrador» a «Aprobado»',
    );
  });

  it('no permite modificar un documento ya ENVIADO', () => {
    const doc = new Documento('d4', 'c1', 4);
    doc.transicionarA('CERRADO');
    doc.transicionarA('ENVIADO_A_REVISION');
    doc.transicionarA('APROBADO');
    doc.transicionarA('ENVIADO');
    expect(() => doc.transicionarA('CERRADO')).toThrow();
  });
});

const ACTOR = { id: '11111111-1111-4111-8111-111111111111', usuario: 'SUP.UNO', rol: 'SUPERVISOR' };

describe('Documento - historial de transiciones', () => {
  it('registra la creación como transición inicial sin estado anterior', () => {
    const doc = new Documento('d1', 'c1', 1, { tipo: 'INFORME', codigo: 'INFORME-KAL-001-2026' });
    doc.registrarCreacion(ACTOR);
    const pendientes = doc.vaciarTransicionesPendientes();
    expect(pendientes).toHaveLength(1);
    expect(pendientes[0]).toMatchObject({ estadoAnterior: null, estadoNuevo: 'BORRADOR', actor: ACTOR, motivo: null });
  });

  it('cada transición queda pendiente con estado anterior, nuevo, actor y motivo', () => {
    const doc = new Documento('d1', 'c1', 1);
    doc.transicionarA('CERRADO', ACTOR);
    doc.transicionarA('ENVIADO_A_REVISION', ACTOR, 'Listo para revisión');
    const pendientes = doc.vaciarTransicionesPendientes();
    expect(pendientes.map((t) => [t.estadoAnterior, t.estadoNuevo, t.motivo])).toEqual([
      ['BORRADOR', 'CERRADO', null],
      ['CERRADO', 'ENVIADO_A_REVISION', 'Listo para revisión'],
    ]);
    expect(doc.vaciarTransicionesPendientes()).toEqual([]);
  });

  it('una transición inválida no deja rastro pendiente', () => {
    const doc = new Documento('d1', 'c1', 1);
    expect(() => doc.transicionarA('APROBADO', ACTOR)).toThrow();
    expect(doc.vaciarTransicionesPendientes()).toEqual([]);
  });

  it('se puede reconstruir en cualquier estado persistido', () => {
    const doc = new Documento('d1', 'c1', 5, { tipo: 'REPORTE', estado: 'APROBADO' });
    expect(doc.getEstado()).toBe('APROBADO');
    expect(doc.tipo).toBe('REPORTE');
    doc.transicionarA('ENVIADO', ACTOR);
    expect(doc.getEstado()).toBe('ENVIADO');
  });
});

describe('construirCodigoDocumento', () => {
  it('informes y reportes usan TIPO-CLIENTE-NNN-AÑO, con el año solo como etiqueta', () => {
    expect(construirCodigoDocumento({ tipo: 'INFORME', codigoCliente: 'KAPPA', numero: 14, anio: 2026 })).toBe('INFORME-KAPPA-014-2026');
    expect(construirCodigoDocumento({ tipo: 'REPORTE', codigoCliente: 'KAPPA', numero: 5, anio: 2027 })).toBe('REPORTE-KAPPA-005-2027');
    expect(construirCodigoDocumento({ tipo: 'INFORME', codigoCliente: 'KAPPA', numero: 1234, anio: 2026 })).toBe('INFORME-KAPPA-1234-2026');
  });

  it('el certificado lleva la secuencia global y no el código del cliente', () => {
    expect(construirCodigoDocumento({ tipo: 'CERTIFICADO', codigoCliente: 'KAPPA', numero: 7, anio: 2026 })).toBe('CERTIFICADO-007-2026');
  });
});

describe('Documento - historial en el mismo instante', () => {
  it('varias transiciones seguidas quedan con fechas estrictamente crecientes (el historial se ordena por fecha)', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T15:00:00.000Z'));
    try {
      const doc = new Documento('d1', 'c1', 1, { inspeccionId: 'i1' });
      doc.registrarCreacion({ id: null, usuario: 'TEC', rol: 'TECNICO_OPERADOR' });
      doc.transicionarA('CERRADO');
      doc.transicionarA('ENVIADO_A_REVISION');
      const fechas = doc.vaciarTransicionesPendientes().map((t) => t.fecha.getTime());
      expect(fechas[1]).toBeGreaterThan(fechas[0]);
      expect(fechas[2]).toBeGreaterThan(fechas[1]);
      expect(doc.inspeccionId).toBe('i1');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Documento - número correlativo asignado al aprobar (spec §2 y §9)', () => {
  it('un documento sin aprobar no tiene número ni código', () => {
    const doc = new Documento('d1', 'c1', null, { tipo: 'INFORME' });
    expect(doc.numeroCorrelativo).toBeNull();
    expect(doc.codigo).toBeNull();
    expect(doc.tieneNumero()).toBe(false);
  });

  it('asigna número y código una sola vez', () => {
    const doc = new Documento('d1', 'c1', null, { tipo: 'INFORME', estado: 'ENVIADO_A_REVISION' });
    doc.asignarNumero(7, 'INFORME-KAPPA-007-2026');
    expect(doc.numeroCorrelativo).toBe(7);
    expect(doc.codigo).toBe('INFORME-KAPPA-007-2026');
    expect(() => doc.asignarNumero(8, 'INFORME-KAPPA-008-2026')).toThrow('ya tiene el número INFORME-KAPPA-007-2026');
    expect(doc.codigo).toBe('INFORME-KAPPA-007-2026');
  });

  it('rechaza un número que no sea un entero positivo', () => {
    const doc = new Documento('d1', 'c1', null, { estado: 'ENVIADO_A_REVISION' });
    expect(() => doc.asignarNumero(0, 'INFORME-KAPPA-000-2026')).toThrow('entero positivo');
    expect(doc.tieneNumero()).toBe(false);
  });

  it('no se aprueba un documento sin número: el número se asigna justo antes de aprobar', () => {
    const doc = new Documento('d1', 'c1', null, { estado: 'ENVIADO_A_REVISION' });
    expect(() => doc.transicionarA('APROBADO')).toThrow('sin número correlativo');
    expect(doc.getEstado()).toBe('ENVIADO_A_REVISION');
    doc.asignarNumero(1, 'INFORME-KAPPA-001-2026');
    doc.transicionarA('APROBADO');
    expect(doc.getEstado()).toBe('APROBADO');
  });

  it('observar o volver a revisión no exige número', () => {
    const doc = new Documento('d1', 'c1', null, { estado: 'ENVIADO_A_REVISION' });
    doc.transicionarA('OBSERVADO', undefined, 'Falta la firma del cliente');
    doc.transicionarA('ENVIADO_A_REVISION');
    expect(doc.getEstado()).toBe('ENVIADO_A_REVISION');
  });
});

describe('codigoAsignado / numeracion (documentos que por regla ya están numerados)', () => {
  it('devuelve el código, o falla si el documento aún no tiene número', () => {
    expect(codigoAsignado('INFORME-KAPPA-001-2026', 'd1')).toBe('INFORME-KAPPA-001-2026');
    expect(() => codigoAsignado(null, 'd1')).toThrow('El documento d1 no tiene número correlativo asignado');
  });

  it('numeracion() entrega número y código de un documento numerado', () => {
    expect(new Documento('d1', 'c1', 3, { codigo: 'CERTIFICADO-003-2026' }).numeracion()).toEqual({ numero: 3, codigo: 'CERTIFICADO-003-2026' });
    expect(() => new Documento('d1', 'c1', null).numeracion()).toThrow('no tiene número correlativo asignado');
  });
});
