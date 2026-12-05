import {
  contenidoDeRegistros,
  firmantesInternosDesdeRegistro,
  observacionesDesdeRegistro,
  personalDesdeInspeccion,
  registroDesdeServicio,
} from './contenido-pdf-inspeccion';

const FIRMA = 'data:image/png;base64,iVBORw0KGgo=';

describe('Requisitos del cliente en el contenido del PDF', () => {
  describe('observaciones del cliente (requisito 15)', () => {
    it('formulario de campo: las observaciones del cliente van aparte y no reemplazan las del catálogo', () => {
      expect(
        observacionesDesdeRegistro('REGISTRO_SERVICIO_CAMPO', {
          observaciones: ['Del catálogo'],
          observacionesLibre: 'Libre',
          recomendaciones: [],
          observacionesCliente: '  Conforme con el servicio ',
        }),
      ).toEqual({ observaciones: ['Del catálogo', 'Libre'], recomendaciones: [], observacionesCliente: 'Conforme con el servicio' });
    });

    it('sin observaciones del cliente no agrega el campo', () => {
      expect(observacionesDesdeRegistro('REGISTRO_SERVICIO_CAMPO', { observacionesCliente: ' ' })).toEqual({ observaciones: [], recomendaciones: [] });
    });
  });

  describe('firmas internas y fecha-hora de la firma del cliente (requisito 18)', () => {
    it('lee la firma del técnico y del supervisor de campo con su nombre desde el registro de campo', () => {
      const firmantes = firmantesInternosDesdeRegistro('REGISTRO_SERVICIO_CAMPO', {
        firmaTecnico: FIRMA,
        firmaSupervisor: FIRMA,
        personalDetalle: [
          { nombre: 'Persona Técnica', cargo: 'Técnico', dni: '12345678' },
          { nombre: 'Persona Supervisora', cargo: 'Supervisor de campo', dni: '87654321' },
        ],
      });
      expect(firmantes).toEqual({
        tecnico: { firma: FIRMA, nombre: 'Persona Técnica', cargo: 'Técnico' },
        supervisor: { firma: FIRMA, nombre: 'Persona Supervisora', cargo: 'Supervisor de campo' },
      });
    });

    it('sin firma del supervisor ni integrante supervisor no hay caja de supervisor; otras acciones no tienen firmas', () => {
      expect(
        firmantesInternosDesdeRegistro('REGISTRO_SERVICIO_CAMPO', { firmaTecnico: FIRMA, personal: ['Nombre Solo'] }),
      ).toEqual({ tecnico: { firma: FIRMA, nombre: 'Nombre Solo', cargo: null }, supervisor: null });
      expect(firmantesInternosDesdeRegistro('REGISTRO_SERVICIO_DRT', { firmaTecnico: FIRMA })).toEqual({ tecnico: null, supervisor: null });
      expect(firmantesInternosDesdeRegistro(null, null)).toEqual({ tecnico: null, supervisor: null });
    });

    it('campo: fecha-hora de la firma del cliente, motivo de no disponible y áreas', () => {
      const r = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', {
        firmanteNombre: 'Contacto',
        firmanteCargo: 'Jefe',
        responsableNoDisponible: false,
        firmaClienteEn: '2026-11-03T15:20:00.000Z',
        areas: ' Almacén y cocina ',
      });
      expect(r?.conformidad).toEqual({ nombre: 'Contacto', cargo: 'Jefe', responsableNoDisponible: false, motivo: null, firmadoEn: '2026-11-03T15:20:00.000Z' });
      expect(r?.areas).toBe('Almacén y cocina');

      const noDisponible = registroDesdeServicio('REGISTRO_SERVICIO_CAMPO', { responsableNoDisponible: true, motivoNoDisponible: 'Responsable no disponible' });
      expect(noDisponible?.conformidad.motivo).toBe('Responsable no disponible');
    });
  });

  describe('acta DRT: lotes, componente activo, cebo "otro" y capturas por especie (requisito 10)', () => {
    it('lee los dos lotes, el componente activo y las capturas por especie', () => {
      const r = registroDesdeServicio('REGISTRO_SERVICIO_DRT', {
        tipoCebo: 'OTRO',
        tipoCeboOtro: 'Gel demo',
        componenteActivo: 'Principio demo',
        lotes: [{ lote: 'L-1', vencimiento: '2027-05-01' }, { lote: 'L-2' }, 'basura'],
        roedoresDetectados: ['MUS_MUSCULUS'],
        capturasPorEspecie: [{ especie: 'MUS_MUSCULUS', cantidad: 3 }, { especie: 'R_RATTUS', cantidad: -1 }],
        firmas: { responsableNoDisponible: false, firmadoEn: '2026-11-03T15:20:00.000Z' },
      });
      expect(r?.controlRoedores).toMatchObject({
        tipoCebo: 'OTRO',
        tipoCeboOtro: 'Gel demo',
        componenteActivo: 'Principio demo',
        lotes: [{ lote: 'L-1', vencimiento: '2027-05-01' }, { lote: 'L-2', vencimiento: null }],
        capturas: [{ especie: 'MUS_MUSCULUS', cantidad: 3 }],
      });
      expect(r?.conformidad.firmadoEn).toBe('2026-11-03T15:20:00.000Z');
    });
  });

  describe('personal con DNI y rol (requisitos 17 y 21)', () => {
    it('incluye DNI y rol cuando se congelaron desde campo', () => {
      const snapshot = {
        personal: [
          { nombreCompleto: 'Persona Uno', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' },
          { nombreCompleto: 'Persona Dos', cargo: 'Supervisor de campo', dni: null, rol: 'SUPERVISOR_CAMPO' },
        ],
      };
      expect(personalDesdeInspeccion(snapshot, [])).toEqual([
        { nombre: 'Persona Uno', cargo: 'Técnico', dni: '12345678', rol: 'OPERADOR_TECNICO' },
        { nombre: 'Persona Dos', cargo: 'Supervisor de campo', rol: 'SUPERVISOR_CAMPO' },
      ]);
    });
  });

  describe('servicio DRT con acta y formulario de campo (contenidoDeRegistros)', () => {
    const campo = {
      accion: 'REGISTRO_SERVICIO_CAMPO',
      payload: {
        observaciones: ['Del catálogo'],
        recomendaciones: ['Recomendación'],
        metodos: ['Cebado'],
        firmanteNombre: 'Contacto',
        firmanteCargo: 'Jefe',
        responsableNoDisponible: false,
      },
    };
    const drt = {
      accion: 'REGISTRO_SERVICIO_DRT',
      payload: {
        observacionesCliente: 'Texto del cliente',
        resultadosRecomendaciones: 'Resultados',
        areaTratadaM2: 500,
        actividad: 'MONITOREO',
        firmas: { firmadoEn: '2026-11-03T15:20:00.000Z' },
      },
    };

    it('combina: lo general del formulario de campo y el control de roedores del acta, sin perder observaciones', () => {
      const { observaciones, registro } = contenidoDeRegistros(campo, drt);
      expect(observaciones).toEqual({ observaciones: ['Del catálogo'], recomendaciones: ['Recomendación'], observacionesCliente: 'Texto del cliente' });
      expect(registro).toMatchObject({
        origen: 'CAMPO',
        metodos: ['Cebado'],
        areaTratadaM2: 500,
        controlRoedores: { actividad: 'MONITOREO' },
        conformidad: { nombre: 'Contacto', firmadoEn: '2026-11-03T15:20:00.000Z' },
      });
    });

    it('con un solo registro se comporta como antes', () => {
      expect(contenidoDeRegistros(null, drt).registro?.origen).toBe('DRT');
      expect(contenidoDeRegistros(null, drt).observaciones).toEqual({ observaciones: ['Texto del cliente'], recomendaciones: ['Resultados'] });
      expect(contenidoDeRegistros(campo, null).registro?.origen).toBe('CAMPO');
      expect(contenidoDeRegistros(null, null)).toEqual({ observaciones: { observaciones: [], recomendaciones: [] }, registro: null });
    });
  });
});
