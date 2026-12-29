import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ActaServicioDrtSchema, VisitaProgramadaSchema } from '@gafer/contracts';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { BorradorRepository } from '../../operaciones/model/borrador-repository';
import { EnviosServicioRepository } from '../../operaciones/model/envios-servicio.repository';
import {
  clasificarPrioridadVisita,
  ordenarAgendaPorHora,
  filtrarAgendaPorTecnico,
  filtrarSedesActivas,
  filtrarYOrdenarCerrados,
  agruparSedesPorCliente,
  extraerTiposServicioSedes,
  construirListaAgendaHoy,
  normalizarTextoBusqueda,
  useAgendaStore,
  ItemAgenda,
  SedeActiva,
} from './agenda';
import { useBorradorStore } from '../../operaciones/model/use-borrador-store';
import { crearFuenteDePrueba, crearFuenteSedesDePrueba, crearVisitasDePrueba } from './agenda.fixtures';
import { fechaLocalHoy } from './agenda';

describe('Agenda de Campo (Decisión C12 / Spec §8.1)', () => {
  const tecnicoId = 'tec-1234-uuid';

  const visitaTitular: ItemAgenda = {
    id: 'visita-1',
    fecha: '2026-10-11',
    hora: '09:00',
    clienteId: 'cli-1',
    clienteRazonSocial: 'ALICORP',
    proyectoId: 'proy-1',
    sedeNombre: 'PLANTA_CALLAO',
    sedeDireccion: 'Av. Argentina 4793',
    servicioId: 'srv-1',
    servicioTipo: 'DESINSECTACION',
    tecnicoTitularId: tecnicoId,
    observaciones: 'Revisión periódica',
    estadoCampo: 'PENDIENTE',
  };

  const visitaAbierta: ItemAgenda = {
    id: 'visita-2',
    fecha: '2026-10-11',
    hora: '14:00',
    clienteId: 'cli-2',
    clienteRazonSocial: 'GLORIA',
    proyectoId: 'proy-2',
    sedeNombre: 'PLANTA_HUACHIPA',
    sedeDireccion: 'Km 8.5',
    servicioId: 'srv-2',
    servicioTipo: 'DESINFECCION',
    tecnicoTitularId: null, // Sin titular asignado (Decisión C12)
    observaciones: 'Disponible para cualquier técnico',
    estadoCampo: 'PENDIENTE',
  };

  const visitaOtroTecnico: ItemAgenda = {
    id: 'visita-3',
    fecha: '2026-10-11',
    hora: '08:00',
    clienteId: 'cli-3',
    clienteRazonSocial: 'NESTLE',
    proyectoId: 'proy-3',
    sedeNombre: 'SEDE_CENTRAL',
    sedeDireccion: 'Av. Libertadores',
    servicioId: 'srv-3',
    servicioTipo: 'DESRATIZACION',
    tecnicoTitularId: 'otro-tec-uuid',
    observaciones: 'Asignada a otro técnico',
    estadoCampo: 'PENDIENTE',
  };

  const listaVisitas: ItemAgenda[] = [visitaTitular, visitaAbierta, visitaOtroTecnico];

  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useAgendaStore.getState().reiniciarEstado();
    useBorradorStore.setState({ borrador: null, colaEnvioPendiente: false, errorPersistencia: null });
  });

  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  describe('clasificarPrioridadVisita', () => {
    it('clasifica como ASIGNADA si el técnico actual es el titular', () => {
      expect(clasificarPrioridadVisita(visitaTitular, tecnicoId)).toBe('ASIGNADA');
    });

    it('clasifica como ABIERTA si no tiene técnico titular asignado (C12)', () => {
      expect(clasificarPrioridadVisita(visitaAbierta, tecnicoId)).toBe('ABIERTA');
    });

    it('clasifica como OTRO_TECNICO si tiene a otro colega asignado', () => {
      expect(clasificarPrioridadVisita(visitaOtroTecnico, tecnicoId)).toBe('OTRO_TECNICO');
    });
  });

  describe('ordenarAgendaPorHora', () => {
    it('ordena las visitas de forma ascendente según la hora', () => {
      const ordenadas = ordenarAgendaPorHora(listaVisitas);
      expect(ordenadas[0].hora).toBe('08:00');
      expect(ordenadas[1].hora).toBe('09:00');
      expect(ordenadas[2].hora).toBe('14:00');
    });
  });

  describe('filtrarAgendaPorTecnico', () => {
    it('filtra sólo mis visitas cuando el modo es MIS_VISITAS', () => {
      const resultado = filtrarAgendaPorTecnico(listaVisitas, tecnicoId, 'MIS_VISITAS');
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe('visita-1');
    });

    it('filtra sólo visitas abiertas disponibles cuando el modo es DISPONIBLES', () => {
      const resultado = filtrarAgendaPorTecnico(listaVisitas, tecnicoId, 'DISPONIBLES');
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe('visita-2');
    });

    it('devuelve todas las visitas cuando el modo es TODAS', () => {
      const resultado = filtrarAgendaPorTecnico(listaVisitas, tecnicoId, 'TODAS');
      expect(resultado).toHaveLength(3);
    });
  });

  describe('filtrarSedesActivas', () => {
    const sedes: SedeActiva[] = [
      {
        id: 's-1',
        clienteId: 'c-1',
        clienteRazonSocial: 'ALICORP S.A.A.',
        nombre: 'PLANTA_CALLAO',
        direccionSede: 'Av. Argentina',
        distrito: 'Callao',
        servicios: [],
      },
      {
        id: 's-2',
        clienteId: 'c-2',
        clienteRazonSocial: 'GRUPO GLORIA S.A.',
        nombre: 'PLANTA_HUACHIPA',
        direccionSede: 'Prialé',
        distrito: 'Lurigancho',
        servicios: [],
      },
    ];

    it('sin búsqueda devuelve todas las sedes recibidas', () => {
      expect(filtrarSedesActivas(sedes, '')).toHaveLength(2);
      expect(filtrarSedesActivas(sedes, '   ')).toHaveLength(2);
    });

    it('filtra sedes por coincidencia en razón social del cliente', () => {
      const resultado = filtrarSedesActivas(sedes, 'gloria');
      expect(resultado).toHaveLength(1);
      expect(resultado[0].nombre).toBe('PLANTA_HUACHIPA');
    });

    it('filtra sedes por nombre de la sede física', () => {
      const resultado = filtrarSedesActivas(sedes, 'callao');
      expect(resultado).toHaveLength(1);
      expect(resultado[0].clienteRazonSocial).toBe('ALICORP S.A.A.');
    });

    it('ignora tildes al buscar y permite filtrar por tipo de servicio', () => {
      const sedesConTilde: SedeActiva[] = [
        {
          id: 's-3',
          clienteId: 'c-3',
          clienteRazonSocial: 'Clínica San Martín S.A.C.',
          nombre: 'CD_LURÍN',
          direccionSede: 'Av. Los Ángeles',
          distrito: 'Lurín',
          servicios: [
            { servicioId: 'srv-drt', tipoServicio: 'DRT', requiereCertificado: false, insumosAutorizados: [], equiposAutorizados: [], dosisReferencial: {} },
            { servicioId: 'srv-dsf', tipoServicio: 'DSF', requiereCertificado: true, insumosAutorizados: [], equiposAutorizados: [], dosisReferencial: {} },
          ],
        },
        {
          id: 's-4',
          clienteId: 'c-3',
          clienteRazonSocial: 'Clínica San Martín S.A.C.',
          nombre: 'SEDE_SURCO',
          direccionSede: 'Av. Primavera',
          distrito: 'Surco',
          servicios: [
            { servicioId: 'srv-dss', tipoServicio: 'DSS', requiereCertificado: false, insumosAutorizados: [], equiposAutorizados: [], dosisReferencial: {} },
          ],
        },
      ];

      expect(normalizarTextoBusqueda('Clínica Lurín')).toBe('clinica lurin');
      expect(filtrarSedesActivas(sedesConTilde, 'lurin')).toHaveLength(1);
      expect(filtrarSedesActivas(sedesConTilde, 'clinica')).toHaveLength(2);
      expect(filtrarSedesActivas(sedesConTilde, 'desratizacion')).toHaveLength(1);

      const soloDrt = filtrarSedesActivas(sedesConTilde, '', 'DRT');
      expect(soloDrt).toHaveLength(1);
      expect(soloDrt[0].servicios.map((s) => s.tipoServicio)).toEqual(['DRT']);

      expect(extraerTiposServicioSedes(sedesConTilde)).toEqual(['DRT', 'DSF', 'DSS']);

      const grupos = agruparSedesPorCliente(sedesConTilde);
      expect(grupos).toHaveLength(1);
      expect(grupos[0].sedes).toHaveLength(2);
    });
  });

  describe('construirListaAgendaHoy', () => {
    it('muestra primero las visitas asignadas al técnico y debajo las disponibles sin asignar', () => {
      const lista = construirListaAgendaHoy(listaVisitas, tecnicoId);
      expect(lista.map((e) => e.id)).toEqual([
        'seccion-asignadas',
        'visita-1',
        'seccion-disponibles',
        'visita-2',
      ]);
    });

    it('si no hay asignadas, muestra solo la sección de disponibles sin encabezado vacío', () => {
      const lista = construirListaAgendaHoy([visitaAbierta], tecnicoId);
      expect(lista.map((e) => e.id)).toEqual(['seccion-disponibles', 'visita-2']);
    });
  });

  describe('useAgendaStore', () => {
    it('carga la agenda y la ordena cronológicamente', async () => {
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));

      const items = useAgendaStore.getState().items;
      expect(items.length).toBeGreaterThan(0);
      expect(items[0].hora <= items[1].hora).toBe(true);
    });

    it('guarda la agenda recibida y, sin conexión, muestra la última guardada avisando que está desactualizada (GAF-112)', async () => {
      const fuente = crearFuenteDePrueba(tecnicoId);
      await useAgendaStore.getState().cargarAgenda(tecnicoId, fuente);
      expect(useAgendaStore.getState().agendaDesactualizada).toBe(false);
      const cantidad = useAgendaStore.getState().items.length;
      expect(fuente.copias.size).toBe(1);

      useAgendaStore.getState().reiniciarEstado();
      await useAgendaStore.getState().cargarAgenda(tecnicoId, { ...fuente, obtener: async () => { throw new Error('sin conexión'); } });
      expect(useAgendaStore.getState().items).toHaveLength(cantidad);
      expect(useAgendaStore.getState().agendaDesactualizada).toBe(true);
      expect(useAgendaStore.getState().error).toBeNull();
    });

    it('sin conexión y sin agenda guardada informa el error y no inventa visitas (GAF-112)', async () => {
      await useAgendaStore.getState().cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId, { servidorCaido: true }));
      const estado = useAgendaStore.getState();
      expect(estado.items).toEqual([]);
      expect(estado.cargando).toBe(false);
      expect(estado.error).toMatch(/agenda/i);
    });

    it('fechaLocalHoy usa la fecha del celular, no la UTC', () => {
      expect(fechaLocalHoy(new Date(2026, 10, 30, 21, 30))).toBe('2026-11-30');
    });

    it('iniciarAtencionVisita cambia estado a EN_CURSO y vincula con useBorradorStore', async () => {
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));

      const primeraVisita = useAgendaStore.getState().items[0];
      const exito = await store.iniciarAtencionVisita(primeraVisita.id);

      expect(exito).toBe(true);
      expect(useAgendaStore.getState().visitaSeleccionada?.estadoCampo).toBe('EN_CURSO');

      const borrador = useBorradorStore.getState().borrador;
      expect(borrador).not.toBeNull();
      expect(borrador?.servicioId).toBe(primeraVisita.servicioId);
      expect(borrador?.usuarioId).toBe(tecnicoId);
      expect(borrador?.observaciones).toBe(primeraVisita.observaciones);
    });

    it.each([
      { caso: 'con stock', lotesDisponibles: [{ lote: 'LOTE-A', cantidadDisponible: 12, unidadMedida: 'L' }] },
      { caso: 'sin lotes con stock (lista vacía)', lotesDisponibles: [] },
    ])('conserva la última visita y los lotes al iniciar una atención desde la agenda guardada: $caso', async ({ lotesDisponibles }) => {
      const ultimaVisita = { fecha: '2026-10-03', areas: 'Almacén', metodos: ['Aspersión'], equipos: [] };
      const insumosAutorizados = [{
        insumoId: '22222222-2222-4000-8000-000000000001',
        nombreComercial: 'Insecticida',
        principioActivo: 'Cipermetrina',
        dosisReferencial: '10 ml/L',
        unidadMedida: 'L',
        lotesDisponibles,
      }];
      const [programada] = crearVisitasDePrueba(fechaLocalHoy(), tecnicoId);
      const visita = { ...programada, ultimaVisita, insumosAutorizados };
      const fuente = crearFuenteDePrueba(tecnicoId, { visitas: [visita] });
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, fuente);
      store.reiniciarEstado();
      await store.cargarAgenda(tecnicoId, { ...fuente, obtener: async () => { throw new Error('sin conexión'); } });

      expect(await store.iniciarAtencionVisita(visita.id)).toBe(true);
      expect(useBorradorStore.getState().borrador?.configServicio).toMatchObject({ ultimaVisita, insumosAutorizados });
    });

    it('al atender una visita recuerda su id para ligar la inspección del servidor; en sede sin visita no', async () => {
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      const visita = useAgendaStore.getState().items[0];
      await store.iniciarAtencionVisita(visita.id);
      expect(await new EnviosServicioRepository().obtener(visita.servicioId)).toMatchObject({
        visitaId: visita.id,
        usuarioId: tecnicoId,
        cierre: 'SIN_SOLICITAR',
      });

      await store.cargarSedes(crearFuenteSedesDePrueba());
      const sede = useAgendaStore.getState().sedesActivas[0];
      await useAgendaStore.getState().iniciarAtencionEnSede(sede, sede.servicios[0]);
      expect((await new EnviosServicioRepository().obtener(sede.servicios[0].servicioId))?.visitaId).toBeNull();
    });

    it('el borrador guarda el proyecto (sede) para reabrirse con su Mapa Murino, atendiendo una visita o una sede', async () => {
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      const visita = useAgendaStore.getState().items[0];
      await store.iniciarAtencionVisita(visita.id);
      expect(useBorradorStore.getState().borrador?.configServicio?.proyectoId).toBe(visita.proyectoId);

      await store.cargarSedes(crearFuenteSedesDePrueba());
      const sede = useAgendaStore.getState().sedesActivas[0];
      await useAgendaStore.getState().iniciarAtencionEnSede(sede, sede.servicios[0]);
      expect(useBorradorStore.getState().borrador?.configServicio?.proyectoId).toBe(sede.id);
    });

    it('al abrir un servicio en sede pide su última visita, la guarda y sin señal usa la copia (§8.2)', async () => {
      const store = useAgendaStore.getState();
      await store.cargarSedes(crearFuenteSedesDePrueba());
      const sede = useAgendaStore.getState().sedesActivas[0];
      const servicio = { ...sede.servicios[0], areaTratarM2: 320 };
      const ultimaVisita = { fecha: '2026-11-03', metodos: [], equipos: [], contacto: { nombre: 'Rosa', cargo: 'Jefa' } };
      const copia = new Map<string, unknown>();
      const cache = {
        guardar: async (id: string, u: unknown) => void copia.set(id, u),
        obtener: async (id: string) => (copia.get(id) as typeof ultimaVisita | undefined) ?? null,
      };

      await store.iniciarAtencionEnSede(sede, servicio, { obtener: async () => ({ ultimaVisita }), cache });
      expect(useBorradorStore.getState().borrador?.configServicio).toMatchObject({ ultimaVisita, areaTratarM2: 320 });
      expect(copia.get(servicio.servicioId)).toEqual(ultimaVisita);

      const sinSenal = { obtener: async () => { throw new Error('sin conexión'); }, cache };
      await obtenerBaseDeDatos().runAsync('DELETE FROM borradores_inspeccion;');
      await obtenerBaseDeDatos().runAsync('DELETE FROM envios_servicio;');
      useBorradorStore.setState({ borrador: null });
      await useAgendaStore.getState().iniciarAtencionEnSede(sede, servicio, sinSenal);
      expect(useBorradorStore.getState().borrador?.configServicio?.ultimaVisita).toEqual(ultimaVisita);
    });

    it('la visita de la agenda lleva el área a tratar del contrato al borrador', async () => {
      const fuente = crearFuenteDePrueba(tecnicoId);
      const original = fuente.obtener;
      fuente.obtener = async (fecha: string) => {
        const agenda = await original(fecha);
        return { ...agenda, visitas: agenda.visitas.map((v) => ({ ...v, areaTratarM2: 150 })) };
      };
      await useAgendaStore.getState().cargarAgenda(tecnicoId, fuente);
      const visita = useAgendaStore.getState().items[0];
      await useAgendaStore.getState().iniciarAtencionVisita(visita.id);
      expect(useBorradorStore.getState().borrador?.configServicio?.areaTratarM2).toBe(150);
    });

    it('el borrador guarda la dirección real de la sede para la cabecera del acta (requisitos 5-7)', async () => {
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      const visita = useAgendaStore.getState().items[0];
      await store.iniciarAtencionVisita(visita.id);
      expect(useBorradorStore.getState().borrador?.configServicio?.sedeDireccion).toBe(visita.sedeDireccion);

      await store.cargarSedes(crearFuenteSedesDePrueba());
      const sede = useAgendaStore.getState().sedesActivas[0];
      await useAgendaStore.getState().iniciarAtencionEnSede(sede, sede.servicios[0]);
      expect(useBorradorStore.getState().borrador?.configServicio?.sedeDireccion).toBe(sede.direccionSede);
    });

    it('sin técnico en la sesión no cuenta pendientes: conserva lo ya sabido en vez de informar cero', async () => {
      useAgendaStore.setState({ tecnicoId: null, serviciosCerrados: ['servicio-x'], atenciones: {} });

      await useAgendaStore.getState().refrescarServiciosCerrados();

      expect(useAgendaStore.getState().serviciosCerrados).toEqual(['servicio-x']);
    });

    it('un servicio con el cierre pendiente o ya cerrado en el servidor figura como cerrado en el celular', async () => {
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      const [a, b] = useAgendaStore.getState().items;
      const envios = new EnviosServicioRepository(undefined, tecnicoId);
      await envios.registrarSeccionFinalizada(a.servicioId, tecnicoId, { quedanSeccionesAbiertas: false });
      await envios.registrarSeccionFinalizada(b.servicioId, tecnicoId, { quedanSeccionesAbiertas: false });
      await envios.marcarCerrado(b.servicioId);

      await useAgendaStore.getState().refrescarServiciosCerrados();

      expect(useAgendaStore.getState().serviciosCerrados).toEqual(expect.arrayContaining([a.servicioId, b.servicioId]));
    });

    it('un servicio cerrado en una visita anterior vuelve a poder atenderse en sede (una inspección por visita)', async () => {
      const store = useAgendaStore.getState();
      await store.cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      await store.cargarSedes(crearFuenteSedesDePrueba());
      const sede = useAgendaStore.getState().sedesActivas[0];
      const servicio = sede.servicios[0];
      const envios = new EnviosServicioRepository(undefined, tecnicoId);
      await envios.registrarAtencion(servicio.servicioId, { usuarioId: tecnicoId, visitaId: null });
      await envios.guardarInspeccion(servicio.servicioId, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
      await envios.registrarSeccionFinalizada(servicio.servicioId, tecnicoId, { quedanSeccionesAbiertas: false });
      await envios.marcarCerrado(servicio.servicioId);

      // El mismo día: es la misma atención y no se duplica.
      await useAgendaStore.getState().refrescarServiciosCerrados();
      expect(useAgendaStore.getState().serviciosCerrados).toContain(servicio.servicioId);
      expect(await useAgendaStore.getState().iniciarAtencionEnSede(sede, servicio)).toBe(false);

      // Un día después: la visita anterior ya no bloquea y se abre una atención nueva, sin la inspección vieja.
      const ayer = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
      await obtenerBaseDeDatos().runAsync('UPDATE envios_servicio SET actualizado_en = ? WHERE servicio_id = ?;', [
        ayer,
        servicio.servicioId,
      ]);
      await useAgendaStore.getState().refrescarServiciosCerrados();
      expect(useAgendaStore.getState().serviciosCerrados).not.toContain(servicio.servicioId);
      expect(await useAgendaStore.getState().iniciarAtencionEnSede(sede, servicio)).toBe(true);
      expect(await envios.obtener(servicio.servicioId)).toMatchObject({
        cierre: 'SIN_SOLICITAR',
        inspeccionId: null,
        visitaId: null,
        datosCierre: null,
      });
    });

    it('reabrir una visita tras cerrar la app conserva las notas del técnico (hallazgos 1 y 2 del PR #29)', async () => {
      await useAgendaStore.getState().cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      const visita = useAgendaStore.getState().items[0];

      await useAgendaStore.getState().iniciarAtencionVisita(visita.id);
      await useBorradorStore.getState().actualizarObservaciones('Cebadero 4 con consumo total');

      // Cierre de la app: se pierde la memoria, queda SQLite.
      useBorradorStore.setState({ borrador: null });
      useAgendaStore.getState().reiniciarEstado();
      const restaurado = await new BorradorRepository().obtenerActivo(tecnicoId);
      useBorradorStore.getState().restaurarBorrador(restaurado);
      await useAgendaStore.getState().cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));

      // El técnico vuelve a tocar la visita para seguir.
      await useAgendaStore.getState().iniciarAtencionVisita(visita.id);

      expect(useBorradorStore.getState().borrador?.observaciones).toBe(
        'Cebadero 4 con consumo total',
      );
      const enDisco = await new BorradorRepository().obtenerPorServicioId(
        visita.servicioId,
        tecnicoId,
      );
      expect(enDisco?.observaciones).toBe('Cebadero 4 con consumo total');
    });

    it('al reabrir la app cargarAgenda restaura el borrador de SQLite y marca la visita EN_CURSO (F3)', async () => {
      await useAgendaStore.getState().cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      const visita = useAgendaStore.getState().items[0];
      await useAgendaStore.getState().iniciarAtencionVisita(visita.id);
      await useBorradorStore.getState().actualizarObservaciones('Notas previas al cierre');

      // Simular reapertura sin restaurar manualmente useBorradorStore antes de cargarAgenda.
      useBorradorStore.getState().descargarDeMemoria();
      useAgendaStore.getState().reiniciarEstado();

      await useAgendaStore.getState().cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));

      const visitaRecargada = useAgendaStore
        .getState()
        .items.find((v) => v.servicioId === visita.servicioId);
      expect(visitaRecargada?.estadoCampo).toBe('EN_CURSO');
      expect(useBorradorStore.getState().borrador?.servicioId).toBe(visita.servicioId);
      expect(useBorradorStore.getState().borrador?.observaciones).toBe('Notas previas al cierre');
    });

    it('en sede de contingencia compartida el técnico B no hereda el borrador del técnico A (F2)', async () => {
      await useAgendaStore.getState().cargarSedes(crearFuenteSedesDePrueba());
      const sede = useAgendaStore.getState().sedesActivas[0];

      await useAgendaStore.getState().cargarAgenda('tec-A', crearFuenteDePrueba('tec-A'));
      await useAgendaStore.getState().iniciarAtencionEnSede(sede, sede.servicios[0]);
      await useBorradorStore.getState().actualizarObservaciones('Hallazgo reservado de A');

      // Técnico A cierra sesión; técnico B abre la misma sede de contingencia.
      useBorradorStore.getState().descargarDeMemoria();
      useAgendaStore.getState().reiniciarEstado();

      await useAgendaStore.getState().cargarSedes(crearFuenteSedesDePrueba());
      await useAgendaStore.getState().cargarAgenda('tec-B', crearFuenteDePrueba('tec-B'));
      await useAgendaStore.getState().iniciarAtencionEnSede(sede, sede.servicios[0]);

      const borradorB = useBorradorStore.getState().borrador;
      expect(borradorB?.usuarioId).toBe('tec-B');
      expect(borradorB?.observaciones).toBe('');

      const borradorAEnDisco = await new BorradorRepository().obtenerActivo('tec-A');
      expect(borradorAEnDisco?.observaciones).toBe('Hallazgo reservado de A');
    });

    it('si el borrador no se guarda en disco la visita no pasa a EN_CURSO', async () => {
      await useAgendaStore.getState().cargarAgenda(tecnicoId, crearFuenteDePrueba(tecnicoId));
      const visita = useAgendaStore.getState().items[0];
      await cerrarBaseDeDatos();

      const exito = await useAgendaStore.getState().iniciarAtencionVisita(visita.id);

      expect(exito).toBe(false);
      expect(useAgendaStore.getState().visitaSeleccionada).toBeNull();
      expect(useBorradorStore.getState().errorPersistencia).not.toBeNull();
    });

    it('iniciarAtencionEnSede abre el borrador con el servicio REAL elegido de la sede, no uno inventado (GAF-113)', async () => {
      await useAgendaStore.getState().cargarSedes(crearFuenteSedesDePrueba());
      const sede = useAgendaStore.getState().sedesActivas[1];
      const ultimaVisita = { fecha: '2026-10-03', areas: 'Almacén', metodos: [], equipos: [] };
      const servicio = { ...sede.servicios[0], ultimaVisita };

      const exito = await useAgendaStore.getState().iniciarAtencionEnSede(sede, servicio);

      expect(exito).toBe(true);
      expect(useAgendaStore.getState().sedeSeleccionada?.id).toBe(sede.id);
      expect(useAgendaStore.getState().visitaSeleccionada).toBeNull();
      const borrador = useBorradorStore.getState().borrador;
      expect(borrador?.numeroOrden).toBe('CONTINGENCIA');
      expect(borrador?.servicioId).toBe(servicio.servicioId);
      expect(borrador?.sedeNombre).toBe('CD_LURIN');
      expect(borrador?.configServicio?.ultimaVisita).toEqual(ultimaVisita);
    });

    it('cargarSedes guarda la lista; sin conexión usa la última guardada; sin ninguna informa y no inventa sedes (GAF-113)', async () => {
      const fuente = crearFuenteSedesDePrueba();
      await useAgendaStore.getState().cargarSedes(fuente);
      expect(useAgendaStore.getState().sedesActivas).toHaveLength(3);
      expect(useAgendaStore.getState().sedesDesactualizadas).toBe(false);

      useAgendaStore.getState().reiniciarEstado();
      await useAgendaStore.getState().cargarSedes({ ...fuente, obtener: async () => { throw new Error('sin conexión'); } });
      expect(useAgendaStore.getState().sedesActivas).toHaveLength(3);
      expect(useAgendaStore.getState().sedesDesactualizadas).toBe(true);

      useAgendaStore.getState().reiniciarEstado();
      await useAgendaStore.getState().cargarSedes(crearFuenteSedesDePrueba({ servidorCaido: true }));
      expect(useAgendaStore.getState().sedesActivas).toEqual([]);
      expect(useAgendaStore.getState().errorSedes).toMatch(/sedes/i);
    });

    it('distingue ErrorDeConexion, error de servidor y SesionVencidaError al cargar agenda/sedes', async () => {
      const { ErrorDeConexion, SesionVencidaError } = await import('../../../shared/api/api-client');
      const tecnicoUuid = '33333333-3333-4000-8000-000000000001';
      const fuente = crearFuenteDePrueba(tecnicoUuid);

      // Primero llena la caché
      await useAgendaStore.getState().cargarAgenda(tecnicoUuid, fuente);
      expect(useAgendaStore.getState().motivoAgendaDesactualizada).toBeNull();

      // Error de red real -> SIN_CONEXION
      await useAgendaStore.getState().cargarAgenda(tecnicoUuid, {
        ...fuente,
        obtener: async () => { throw new ErrorDeConexion(); },
      });
      expect(useAgendaStore.getState().agendaDesactualizada).toBe(true);
      expect(useAgendaStore.getState().motivoAgendaDesactualizada).toBe('SIN_CONEXION');

      // Error HTTP/servidor -> SERVIDOR (no miente diciendo Sin conexión)
      await useAgendaStore.getState().cargarAgenda(tecnicoUuid, {
        ...fuente,
        obtener: async () => { throw new Error('HTTP 500'); },
      });
      expect(useAgendaStore.getState().agendaDesactualizada).toBe(true);
      expect(useAgendaStore.getState().motivoAgendaDesactualizada).toBe('SERVIDOR');

      // Sesión vencida -> error de sesión, sin marcar desactualizada
      await useAgendaStore.getState().cargarAgenda(tecnicoUuid, {
        ...fuente,
        obtener: async () => { throw new SesionVencidaError(); },
      });
      expect(useAgendaStore.getState().agendaDesactualizada).toBe(false);
      expect(useAgendaStore.getState().motivoAgendaDesactualizada).toBeNull();
      expect(useAgendaStore.getState().error).toMatch(/sesión/i);
    });

    it('todas las visitas semilla de cargarAgenda cumplen con UUID válido en servicioId y VisitaProgramadaSchema (F3)', async () => {
      const tecnicoUuid = '33333333-3333-4000-8000-000000000001';
      await useAgendaStore.getState().cargarAgenda(tecnicoUuid, crearFuenteDePrueba(tecnicoUuid));

      const items = useAgendaStore.getState().items;
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(VisitaProgramadaSchema.safeParse(item).success).toBe(true);
        expect(ActaServicioDrtSchema.innerType().shape.servicioId.safeParse(item.servicioId).success).toBe(true);
      }
    });
  });

  describe('filtrarYOrdenarCerrados', () => {
    const base = {
      servicioId: '22222222-2222-2222-2222-222222222222',
      versionSync: 1,
      tecnicosParticipantes: [],
      puedeSolicitarCorreccion: false,
    };
    const lista = [
      { ...base, id: '1', codigoInspeccion: 'INF-001', estado: 'APROBADO' as const, fechaEjecucion: '2026-12-20', clienteRazonSocial: 'Alicorp', sedeNombre: 'Callao', servicioTipo: 'DRT' },
      { ...base, id: '2', codigoInspeccion: 'INF-002', estado: 'ENVIADO_A_REVISION' as const, fechaEjecucion: '2026-12-21', clienteRazonSocial: 'Bimbo', sedeNombre: 'Ate', servicioTipo: 'DSF' },
      { ...base, id: '3', codigoInspeccion: 'INF-003', estado: 'OBSERVADO' as const, fechaEjecucion: '2026-12-19', clienteRazonSocial: 'Frigosur', sedeNombre: 'Lurín', servicioTipo: 'DSS', observacion: { motivo: 'Falta foto de trampa', fecha: '2026-12-22T10:00:00Z', autor: { usuario: 'SUP', rol: 'SUPERVISOR' as const }, documentoId: '33333333-3333-3333-3333-333333333333', documentoCodigo: null } },
      { ...base, id: '4', codigoInspeccion: 'INF-004', estado: 'CERRADO' as const, fechaEjecucion: '2026-12-22', clienteRazonSocial: 'Gloria', sedeNombre: 'Huachipa', servicioTipo: 'LRA' },
    ];

    it('pone siempre los observados primero conservando el orden relativo del resto', () => {
      expect(filtrarYOrdenarCerrados(lista, 'TODOS', '').map((x) => x.id)).toEqual(['3', '1', '2', '4']);
    });

    it('filtra por estado agrupando CERRADO junto a ENVIADO_A_REVISION', () => {
      expect(filtrarYOrdenarCerrados(lista, 'OBSERVADO', '').map((x) => x.id)).toEqual(['3']);
      expect(filtrarYOrdenarCerrados(lista, 'ENVIADO_A_REVISION', '').map((x) => x.id)).toEqual(['2', '4']);
      expect(filtrarYOrdenarCerrados(lista, 'APROBADO', '').map((x) => x.id)).toEqual(['1']);
    });

    it('busca sin distinguir mayúsculas ni tildes en sede, cliente, código, fecha u observación', () => {
      expect(filtrarYOrdenarCerrados(lista, 'TODOS', 'lurin').map((x) => x.id)).toEqual(['3']);
      expect(filtrarYOrdenarCerrados(lista, 'TODOS', 'inf-002').map((x) => x.id)).toEqual(['2']);
      expect(filtrarYOrdenarCerrados(lista, 'TODOS', 'foto de trampa').map((x) => x.id)).toEqual(['3']);
      expect(filtrarYOrdenarCerrados(lista, 'TODOS', '2026-12-22').map((x) => x.id)).toEqual(['4']);
    });
  });
});
