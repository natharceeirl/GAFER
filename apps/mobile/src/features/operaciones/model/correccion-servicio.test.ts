import { describe, it, expect } from 'vitest';
import type { DatosCorreccion, ResumenServicioTecnico } from '@gafer/contracts';
import { construirCorreccion } from './correccion-servicio';
import { aCerrarInspeccionPayload, datosCierreConIdsDelServidor, validarCierre } from './formulario-campo';
import { verificarBloqueoInspeccion } from './trabajo-colaborativo';

const INSPECCION = '11111111-1111-4111-8111-111111111111';
const SERVICIO = '22222222-2222-4222-8222-222222222222';
const PROYECTO = '33333333-3333-4333-8333-333333333333';
const PLANO = '44444444-4444-4444-8444-444444444444';
const ESTACION = '55555555-5555-4555-8555-555555555555';
const INSUMO_A = '66666666-6666-4666-8666-666666666666';
const INSUMO_B = '77777777-7777-4777-8777-777777777777';
const EQUIPO_A = '88888888-8888-4888-8888-888888888888';
const EQUIPO_B = '99999999-9999-4999-8999-999999999999';

const servicio: ResumenServicioTecnico = {
  id: INSPECCION,
  servicioId: SERVICIO,
  codigoInspeccion: 'GAFER-2026-KAPPA-001',
  estado: 'OBSERVADO',
  versionSync: 3,
  fechaEjecucion: '2026-12-01',
  tecnicosParticipantes: [],
  puedeSolicitarCorreccion: false,
  clienteRazonSocial: 'KAPPA S.A.',
  sedeNombre: 'PLANTA_1',
  servicioTipo: 'LTG',
};

function datos(parcial: Partial<DatosCorreccion> = {}): DatosCorreccion {
  return {
    inspeccionId: INSPECCION,
    servicioId: SERVICIO,
    campo: null,
    acta: null,
    configServicio: {
      proyectoId: PROYECTO,
      sedeDireccion: 'Av. Lima 123',
      tipoServicio: 'LTG',
      requiereCertificado: true,
      insumosAutorizados: [
        { insumoId: INSUMO_A, nombreComercial: 'Cloro 5', principioActivo: 'Hipoclorito', dosisReferencial: '5 ml/L', unidadMedida: 'L' },
        { insumoId: INSUMO_B, nombreComercial: 'Quat 10', principioActivo: 'Quat', dosisReferencial: '3 ml/L', unidadMedida: 'L' },
      ],
      equiposAutorizados: [
        { id: EQUIPO_A, nombre: 'Aspersora', codigoInterno: 'EQ-1', tipo: 'ASPERSION' },
        { id: EQUIPO_B, nombre: 'Nebulizador', codigoInterno: 'EQ-2', tipo: 'NEBULIZACION' },
      ],
      dosisReferencial: { [INSUMO_A]: '5 ml/L' },
    },
    ...parcial,
  };
}

/** Lo que la app envió al finalizar: formulario de campo con un insumo aplicado y un equipo marcado. */
const campoEnviado = {
  id: 'f1',
  clienteRazon: 'KAPPA S.A.',
  proyectoId: PROYECTO,
  proyectoNombre: 'PLANTA_1',
  servicioId: SERVICIO,
  servicioEtiqueta: 'LTG',
  tipoServicio: 'LTG',
  requiereCertificado: true,
  fecha: '2026-12-01',
  horaInicio: '08:00',
  horaFin: '09:30',
  personal: ['Juan Perez'],
  personalDetalle: [{ nombre: 'Juan Perez', cargo: 'Operador', dni: '12345678' }],
  equipos: [EQUIPO_B],
  insumos: [
    { insumoId: INSUMO_B, nombreComercial: 'Quat 10', aplicado: true, lote: 'L-9', vencimiento: '2027-01-01', cantidad: '2', unidad: 'L', zonas: 'Cocina' },
  ],
  metodos: ['Aspersión'],
  temperatura: '20',
  humedad: '',
  viento: '',
  estadoGeneral: 'Bueno',
  nivelInfestacion: 'Bajo',
  hallazgos: [],
  hallazgosDetalle: '',
  acciones: [],
  observaciones: [],
  observacionesLibre: 'Todo en orden',
  recomendaciones: [],
  fotos: [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', nombre: 'f.jpg', rutaLocalRelativa: 'otro/telefono.jpg', tamanoBytes: 1000, sha256: 'x', mimeType: 'image/jpeg', capturadaEn: '2026-12-01T10:00:00.000Z' }],
  firma: null,
  firmanteNombre: 'Ana',
  firmanteCargo: 'Jefa',
  responsableNoDisponible: true,
  firmaTecnico: null,
  certificadoEntregado: true,
  estado: 'ENVIADO_A_REVISION',
  guardados: [{ usuario: 'u', fechaHora: '2026-12-01T10:00:00.000Z', accion: 'Cierre de inspección' }],
};

describe('construirCorreccion', () => {
  it('pasa el motivo del supervisor al borrador sin mezclarlo con las observaciones del técnico', () => {
    const { configServicio, formulario } = construirCorreccion(
      datos({ campo: campoEnviado }),
      {
        ...servicio,
        observacion: {
          documentoId: 'doc-1',
          documentoCodigo: null,
          fecha: '2026-12-01T12:00:00.000Z',
          motivo: ' Revisar lote y firma. ',
          autor: { usuario: 'sup1', rol: 'SUPERVISOR' },
        },
      },
    );
    expect(configServicio.observacionSupervisor).toBe('Revisar lote y firma.');
    expect(formulario?.observacionesLibre).toBe('Todo en orden');
  });

  it('con lo enviado: superpone el formulario sobre la configuración y vuelve a BORRADOR', () => {
    const { formulario, configServicio } = construirCorreccion(datos({ campo: campoEnviado }), servicio);
    expect(formulario).toBeDefined();
    expect(formulario!.estado).toBe('BORRADOR');
    expect(formulario!.observacionesLibre).toBe('Todo en orden');
    expect(formulario!.personalDetalle?.[0].dni).toBe('12345678');
    expect(formulario!.fotos).toHaveLength(1);
    expect(formulario!.equipos).toEqual([EQUIPO_B]);
    expect(configServicio).toMatchObject({ proyectoId: PROYECTO, sedeDireccion: 'Av. Lima 123', tipoServicio: 'LTG', requiereCertificado: true });
  });

  it('conserva el insumo marcado y ofrece también el autorizado no usado, sin duplicarlos', () => {
    const { formulario } = construirCorreccion(datos({ campo: campoEnviado }), servicio);
    expect(formulario!.insumos.map((i) => i.insumoId)).toEqual([INSUMO_A, INSUMO_B]);
    expect(formulario!.insumos[0]).toMatchObject({ aplicado: false, nombreComercial: 'Cloro 5' });
    expect(formulario!.insumos[1]).toMatchObject({ aplicado: true, lote: 'L-9', cantidad: '2' });
    // Los equipos autorizados quedan ofrecidos aunque solo uno estuviera marcado.
    expect(formulario!.equiposCatalogo?.map((e) => e.id)).toEqual([EQUIPO_A, EQUIPO_B]);
  });

  it('al refinalizar, datosCierre lleva insumos y equipos (no se descartan por falta de configuración)', () => {
    const { formulario, configServicio } = construirCorreccion(datos({ campo: campoEnviado }), servicio);
    const cierre = datosCierreConIdsDelServidor(aCerrarInspeccionPayload(formulario!), configServicio);
    expect(cierre.omitidos).toBe(0);
    expect(cierre.datos.consumos?.map((c) => c.insumoId)).toEqual([INSUMO_B]);
    expect(cierre.datos.equiposIds).toEqual([EQUIPO_B]);
  });

  it('los lotes con stock son los de la descarga actual, no los del envío (vacío = sin stock)', () => {
    const lotesDelEnvio = [{ lote: 'L-9', cantidadDisponible: 2, unidadMedida: 'L' }];
    const d = datos({ campo: { ...campoEnviado, insumos: [{ ...campoEnviado.insumos[0], lotesDisponibles: lotesDelEnvio }] } });
    d.configServicio.insumosAutorizados = d.configServicio.insumosAutorizados.map((i) => ({ ...i, lotesDisponibles: [] }));
    expect(construirCorreccion(d, servicio).formulario!.insumos[1]).toMatchObject({ lote: 'L-9', lotesDisponibles: [] });
  });

  it('un insumo cerrado que ya no está autorizado llega en la configuración y no se pierde', () => {
    const d = datos({ campo: campoEnviado });
    d.configServicio.insumosAutorizados = [
      ...d.configServicio.insumosAutorizados.filter((i) => i.insumoId !== INSUMO_B),
      { insumoId: INSUMO_B, nombreComercial: 'Quat 10 (del cierre)', principioActivo: 'Quat', dosisReferencial: '', unidadMedida: 'L' },
    ];
    const { formulario, configServicio } = construirCorreccion(d, servicio);
    expect(formulario!.insumos.filter((i) => i.insumoId === INSUMO_B)).toHaveLength(1);
    expect(datosCierreConIdsDelServidor(aCerrarInspeccionPayload(formulario!), configServicio).omitidos).toBe(0);
  });

  it('sin formulario enviado (datos de ejemplo) no inventa uno: deja que la pantalla lo cree con la configuración real', () => {
    const r = construirCorreccion(datos(), servicio);
    expect(r.formulario).toBeUndefined();
    expect(r.acta).toBeUndefined();
    expect(r.configServicio.insumosAutorizados).toEqual(datos().configServicio.insumosAutorizados);
    expect(r.configServicio.equiposAutorizados).toHaveLength(2);
  });

  it('tolera un formulario incompleto o con tipos erróneos: usa la base para lo que falta', () => {
    const { formulario } = construirCorreccion(
      datos({ campo: { insumos: 'roto', equipos: null, personal: 7, observacionesLibre: 'solo esto' } }),
      servicio,
    );
    expect(formulario!.observacionesLibre).toBe('solo esto');
    expect(formulario!.insumos.map((i) => i.insumoId)).toEqual([INSUMO_A, INSUMO_B]);
    expect(Array.isArray(formulario!.equipos)).toBe(true);
    expect(Array.isArray(formulario!.personal)).toBe(true);
    expect(formulario!.estado).toBe('BORRADOR');
  });

  describe('DRT con estaciones sobre un plano', () => {
    const actaEnviada = {
      servicioId: SERVICIO,
      clienteRazonSocial: 'KAPPA S.A.',
      sedeDireccion: 'Av. Lima 123',
      fecha: '2026-12-01',
      areaTratadaM2: 100,
      horaInicio: '08:00',
      horaTermino: '09:30',
      actividad: 'MONITOREO',
      tipoCebo: 'BLOQUE_10G',
      cebosInstalados: 1,
      cebosConsumidos: 0,
      cebosRepuestos: 0,
      tipoTrampa: 'NINGUNA',
      trampasInstaladas: 0,
      trampasActivadas: 0,
      roedoresDetectados: [],
      resultadosRecomendaciones: '',
      observacionesCliente: '',
      firmas: { personalResponsableNombre: 'Juan Perez', personalResponsableCargo: 'Operador', fecha: '2026-12-01', responsableNoDisponible: true },
      planillaEstaciones: [{ numero: 1, estado: 'SIN_CONSUMO', planoId: PLANO, estacionId: ESTACION, posicionEnImagen: { x: 0.2, y: 0.4 }, lote: 'L1', cantidadGramos: 20 }],
      fotos: [],
      cerradaEnRevision: true,
      cerradoPor: 'Juan Perez',
    };

    it('conserva las estaciones con su plano y posición, y quita lo que bloquearía el borrador', () => {
      const { formulario, acta } = construirCorreccion(
        datos({ campo: { ...campoEnviado, tipoServicio: 'DRT' }, acta: actaEnviada }),
        { ...servicio, servicioTipo: 'DRT' },
      );
      expect(acta!.planillaEstaciones?.[0]).toMatchObject({ numero: 1, planoId: PLANO, estacionId: ESTACION, posicionEnImagen: { x: 0.2, y: 0.4 } });
      expect(acta!.cerradaEnRevision).toBeUndefined();
      expect(acta!.cerradoPor).toBeUndefined();
      expect(verificarBloqueoInspeccion({ ...acta }).bloqueada).toBe(false);
      // drtLocal no viaja: se reconstruye desde el acta (cebo de la visita con el lote de las estaciones).
      expect(formulario!.drtLocal?.ceboVisita.lote).toBe('L1');
    });

    it('un acta incompleta (sin firmas ni planilla) no se usa: la pantalla crea una nueva', () => {
      const { acta } = construirCorreccion(datos({ acta: { servicioId: SERVICIO } }), servicio);
      expect(acta).toBeUndefined();
    });
  });

  it('el formulario de campo recuperado no queda bloqueado ni pide nada que ya no aplique', () => {
    const { formulario } = construirCorreccion(datos({ campo: campoEnviado }), servicio);
    // Sin firma de cliente válida ni del técnico todavía no se puede cerrar: el técnico completa lo que falte.
    expect(Object.keys(validarCierre(formulario!))).toContain('conformidad');
  });
});
